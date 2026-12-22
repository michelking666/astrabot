import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { previewBytes, readOffice } from './preview.mjs'
import { scrypt, timingSafeEqual } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { createResponder } from './bot.mjs'
import { renderReport } from './report.mjs'
import { changeSkills } from './skill-tools.mjs'
import { maximumDriveFileBytes, openStore, RequestError, sessionSeconds } from './store.mjs'
import {
  botMetadata,
  capabilities,
  chatInput,
  loginPassword,
  messageAttachments,
  object,
  text,
  validateSkills,
  viewCapabilities,
} from './validation.mjs'

const derive = promisify(scrypt)
const safeId = '[a-z0-9-]{1,64}'
const chatRoute = new RegExp(`^/api/chats/(${safeId})(/messages)?$`)
const cancelRoute = new RegExp(`^/api/chats/(${safeId})/turns/(${safeId})/cancel$`)
const reportRoute = new RegExp(`^/api/chats/(${safeId})/reports/([1-9][0-9]*)\\.html$`)
const attachmentRoute = new RegExp(`^/api/chats/(${safeId})/messages/([1-9][0-9]*)/attachments/([0-9]{1,3})$`)
const driveFileRoute = new RegExp(`^/api/drive/files/(${safeId})$`)
const settingsRoute = new RegExp(`^/api/bots/(${safeId})/capabilities$`)
const librarySkillRoute = new RegExp(`^/api/library/skills/(${safeId})(?:/(publish|install))?$`)
const adminRoute = new RegExp(`^/api/admin/bots/(${safeId})$`)
const receptionRoute = new RegExp(`^/api/bots/(${safeId})/reception$`)
const inquiryRoute = new RegExp(`^/api/chats/(${safeId})/(reception|read)$`)
const cookieName = 'astrabot_session'
const assets = {
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
}

function parseOrigin(value) {
  const url = new URL(value)
  if (!['https:', 'http:'].includes(url.protocol) || url.origin !== value.replace(/\/$/, '')) {
    throw new Error('请使用完整的 HTTP(S) origin，例如 https://bot.example.com')
  }
  return url.origin
}

export function configuration(env = process.env) {
  const modelUrl = env.ASTRABOT_MODEL_URL?.trim()
  if (modelUrl) {
    const url = new URL(modelUrl)
    if (
      !(
        url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
      ) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error(
        'Use an HTTPS model endpoint or a local loopback URL without credentials or query parameters',
      )
  }
  if (env.ASTRABOT_MODEL_KEY && !modelUrl)
    throw new Error('Set ASTRABOT_MODEL_URL before configuring credentials')
  return {
    origin: env.ASTRABOT_PUBLIC_ORIGIN ? parseOrigin(env.ASTRABOT_PUBLIC_ORIGIN) : undefined,
    modelUrl,
    model: env.ASTRABOT_MODEL?.trim(),
    modelKey: env.ASTRABOT_MODEL_KEY,
  }
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(body))
}

async function readBytes(request, maxBytes) {
  const chunks = []
  let length = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBytes) throw new RequestError(413, '请求体过大')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function readBody(request, maxBytes = 128_000) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new RequestError(415, '请使用 JSON 请求')
  const bytes = await readBytes(request, maxBytes)
  try {
    return object(JSON.parse(bytes.toString('utf8')))
  } catch {
    throw new RequestError(400, 'JSON 请求无效')
  }
}

function tokenFrom(request) {
  const cookies = (request.headers.cookie ?? '').split(';').map((cookie) => cookie.trim())
  const token = cookies.find((cookie) => cookie.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined
}

function sessionCookie(response, token, secure) {
  response.setHeader(
    'Set-Cookie',
    `${cookieName}=${token ?? ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? sessionSeconds : 0}${secure ? '; Secure' : ''}`,
  )
}

function allowWrite(request, origin) {
  const sameOrigin = origin ?? `http://${request.headers.host}`
  if (
    request.headers['sec-fetch-site'] === 'cross-site' ||
    (request.headers.origin && request.headers.origin !== sameOrigin)
  ) {
    throw new RequestError(403, '跨站请求已拒绝')
  }
}

function previewFile(response, data, name, type = '') {
  response.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': data.length,
    'Content-Disposition': `attachment; filename*=UTF-8''${attachmentName(name)}`,
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'X-Preview-Type': type.replace(/[^\x20-\x7E]/g, ''),
  })
  response.end(data)
}

function headers(response) {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  )
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
}

function driveScope(url) {
  const scope = url.searchParams.get('scope')
  if (scope !== 'personal' && scope !== 'team') throw new RequestError(400, '请选择个人或团队')
  return scope
}

function attachmentName(name) {
  return encodeURIComponent(name.toWellFormed()).replace(
    /[!'()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16),
  )
}

function loginLimit() {
  const attempts = new Map()
  const period = 60_000
  return (address, fail = true) => {
    const now = Date.now()
    if (attempts.size > 1024) {
      for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key)
    }
    const existing = attempts.get(address)
    if (!fail) {
      attempts.delete(address)
      return
    }
    if (attempts.size > 4096 && !existing) throw new RequestError(429, '登录尝试过多，请稍后再试')
    const entry = existing && existing.until > now ? existing : { until: now + period, attempts: 0 }
    if (entry.attempts >= 12) throw new RequestError(429, '登录尝试过多，请稍后再试')
    entry.attempts++
    attempts.set(address, entry)
  }
}

export function createApplication({ database, config = configuration(), respond }) {
  const store = openStore(database)
  const countLogin = loginLimit()
  const running = new Map()
  const jobs = new Map()
  const defaultResponder = respond ?? createResponder(config)
  store.reception.onInvalidate(() => {
    for (const job of jobs.values())
      if (job.inquiry && !store.reception.current(job.inquiry)) job.controller.abort()
  })

  function stopBot(id) {
    for (const controller of running.get(id) ?? []) controller.abort()
  }

  async function replyTo(bot, room, user, turnSignal) {
    let generationFailed = false
    const controller = new AbortController()
    const controllers = running.get(bot.id) ?? new Set()
    running.set(bot.id, controllers)
    controllers.add(controller)
    const signal = AbortSignal.any([controller.signal, turnSignal])
    const progress = (label, detail = '') => {
      const id = store.startActivity(room.id, room.turn.id, bot.name, label, detail)
      return (status = 'done') => {
        if (status === 'failed') generationFailed = true
        store.finishActivity(id, status)
      }
    }
    try {
      const body = await defaultResponder({
        bot,
        room,
        user,
        signal,
        progress,
        restored: room.kind === 'personal' ? store.restore(room.id, room.turn.id, bot) : undefined,
        checkpoint: (data) => {
          signal.throwIfAborted()
          store.checkpoint(room.id, room.turn.id, bot, data)
        },
      })
      return { id: bot.id, name: bot.name, body, error: room.kind === 'inbox' && generationFailed }
    } catch (error) {
      const details = error instanceof Error ? error.message : ''
      const expected = /^(请先配置模型服务|Bot 没有返回文本)$/.test(details)
      const body = expected ? details : signal.aborted ? '本次回复已取消' : 'Bot 暂时无法回复，请稍后重试'
      return { id: bot.id, name: bot.name, body, error: true }
    } finally {
      controllers.delete(controller)
      if (!controllers.size) running.delete(bot.id)
    }
  }

  // Replacing a batch cancels its old job. Version checks at publication are
  // authoritative, even when an upstream model ignores cancellation.
  function processInquiry(t) {
    const key = 'inbox:' + t.inbox
    jobs.get(key)?.controller.abort()
    if (!store.reception.busy(t.state)) return
    const controller = new AbortController()
    const promise = (async () => {
      let work, reply
      try {
        work = store.reception.job(t)
        reply = await replyTo(work.bot, work.room, work.user, controller.signal)
      } catch (err) {
        console.warn('astrabot inbox task unavailable', err?.code ?? err?.name)
      } finally {
        store.reception.finish(t, work, controller.signal.aborted ? undefined : reply)
      }
    })().finally(() => {
      if (jobs.get(key)?.controller === controller) jobs.delete(key)
    })
    jobs.set(key, { controller, promise, inquiry: t })
    void promise.catch((error) => console.error('astrabot inbox failed', error?.code ?? error?.name))
    return promise
  }

  function startTurn(room, user, recipients) {
    const controller = new AbortController()
    const key = `${room.id}:${room.turn.id}`
    const promise = Promise.all(recipients.map((bot) => replyTo(bot, room, user, controller.signal)))
      .then((replies) => store.finishTurn(room.id, room.turn.id, replies))
      .finally(() => {
        store.interruptTurn(room.id, room.turn.id)
        jobs.delete(key)
      })
    jobs.set(key, { controller, promise })
    return promise
  }

  let previews = 0
  async function dispatch(request, response) {
    const url = new URL(request.url, 'http://astrabot.invalid')
    const path = url.pathname
    const method = request.method
    headers(response)
    if (method === 'GET' && Object.hasOwn(assets, path)) {
      const [file, type] = assets[path]
      const data = await readFile(new URL('../dist/' + file, import.meta.url))
      response.setHeader('Content-Type', type)
      return response.end(data)
    }
    const token = tokenFrom(request)
    const user = store.userFor(token)
    if (method === 'GET' && (path === '/' || path === '/auth/login')) {
      const target = user ? '/' : '/auth/login'
      if (path !== target) {
        response.writeHead(303, { Location: target })
        return response.end()
      }
      const html = await readFile(new URL('../client/index.html', import.meta.url))
      response.setHeader('Content-Type', 'text/html; charset=utf-8')
      return response.end(html)
    }
    if (!path.startsWith('/api/')) throw new RequestError(404, '页面不存在')
    if (method !== 'GET') allowWrite(request, config.origin)
    const secure = config.origin?.startsWith('https:') || Boolean(request.socket.encrypted)

    if (method === 'POST' && path === '/api/login') {
      const body = await readBody(request)
      const username = text(body.username, '账号', 48).toLowerCase()
      const password = loginPassword(body.password)
      const address = request.socket.remoteAddress ?? ''
      countLogin(address)
      const row = store.account(username)
      const hash = row?.hash ?? '00'.repeat(64)
      const actual = await derive(password, row?.salt ?? 'invalid-account', 64)
      if (!timingSafeEqual(actual, Buffer.from(hash, 'hex')) || !row)
        throw new RequestError(401, '账号或密码错误')
      countLogin(address, false)
      store.endSession(token)
      sessionCookie(response, store.createSession(username, hash), secure)
      return json(response, 200, { username, role: row.role })
    }

    if (!user) throw new RequestError(401, '请先登录')
    if (method === 'POST' && path === '/api/logout') {
      store.endSession(token)
      sessionCookie(response, undefined, secure)
      return json(response, 200, {})
    }
    if (method === 'GET' && path === '/api/workspace') return json(response, 200, store.workspace(user))
    if (path === '/api/projects' && method === 'POST')
      return json(response, 200, store.projects.update(user, await readBody(request, 4096)))
    const attachment = path.match(attachmentRoute)
    if (method === 'GET' && attachment) {
      const file = store.attachment(user, attachment[1], attachment[2], Number(attachment[3]))
      return previewFile(response, Buffer.from(file.content), file.name, 'text/plain; charset=utf-8')
    }
    if (method === 'GET' && path.startsWith('/api/preview/pdf/')) {
      const asset = path.slice('/api/preview/pdf/'.length)
      if (
        !/^(?:legacy\/build\/pdf(?:\.worker)?\.min\.mjs|cmaps\/[\w.-]+\.bcmap|standard_fonts\/[\w.-]+\.(?:pfb|ttf))$/.test(
          asset,
        )
      ) {
        throw new RequestError(404, '预览组件不存在')
      }
      const data = await readFile(new URL('../node_modules/pdfjs-dist/' + asset, import.meta.url)).catch(
        () => null,
      )
      if (!data) throw new RequestError(404, '预览组件不存在')
      response.writeHead(200, {
        'Content-Type': asset.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream',
        'Cache-Control': 'private, max-age=86400',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'",
      })
      return response.end(data)
    }
    if (method === 'POST' && path === '/api/preview/office') {
      if (previews >= 3) throw new RequestError(429, '正在处理多个预览，请稍后重试')
      const controller = new AbortController()
      response.once('close', () => controller.abort())
      previews++
      try {
        if (request.headers['content-type'] !== 'application/octet-stream')
          throw new RequestError(415, '请上传 Office 文件')
        return json(response, 200, await readOffice(await readBytes(request, previewBytes), controller.signal))
      } finally {
        previews--
      }
    }
    const policyMatch = path.match(receptionRoute)
    if (policyMatch) {
      const id = policyMatch[1]
      if (method === 'GET') return json(response, 200, store.reception.settings(user, id))
      if (method === 'PUT') {
        const settings = store.reception.configure(user, id, await readBody(request))
        return json(response, 200, settings)
      }
    }
    const inquiryMatch = path.match(inquiryRoute)
    if (inquiryMatch && method === 'POST') {
      const [, id, kind] = inquiryMatch
      const input = await readBody(request, 10_000_000)
      if (!Number.isSafeInteger(input.version)) throw new RequestError(400, '版本无效')
      if (kind === 'read') {
        store.reception.read(user, id, input.version)
        return json(response, 200, {})
      }
      const thread = store.reception.action(user, id, input)
      processInquiry(thread)
      return json(response, 200, store.chat(user, id))
    }

    if (path === '/api/library/skills') {
      if (method === 'GET') return json(response, 200, store.library(user, driveScope(url)))
      if (method === 'POST') {
        const [skill] = validateSkills([await readBody(request)])
        return json(response, 201, store.addLibrarySkill(user, 'personal', skill))
      }
    }
    const libraryMatch = path.match(librarySkillRoute)
    if (libraryMatch) {
      const [, id, action] = libraryMatch
      if (!action && method === 'PATCH') {
        const input = await readBody(request)
        const [skill] = validateSkills([input])
        return json(response, 200, store.updateLibrarySkill(user, id, input.revision, skill))
      }
      if (!action && method === 'DELETE') {
        store.removeLibrarySkill(user, id)
        return json(response, 200, {})
      }
      if (action === 'publish' && method === 'POST') {
        const skill = store.librarySkill(user, id, true)
        if (skill.scope !== 'personal') throw new RequestError(409, '请从个人 Skill 发布')
        return json(response, 201, store.addLibrarySkill(user, 'team', skill))
      }
      if (action === 'install' && method === 'POST') {
        const { botId, replace } = await readBody(request)
        const skill = store.librarySkill(user, id)
        const bot = store.ownedBot(user, text(botId, 'Bot ID', 64))
        const action =
          replace === true && bot.skills.some((entry) => entry.name === skill.name) ? 'update' : 'create'
        const skills = changeSkills(bot.skills, action, skill)
        store.saveCapabilities(bot.id, bot.revision, skills)
        return json(response, 200, viewCapabilities(store.ownedBot(user, bot.id), config))
      }
    }
    if (path === '/api/drive' && method === 'GET') {
      const scope = driveScope(url)
      const botId = scope === 'personal' ? text(url.searchParams.get('botId'), 'Bot ID', 64) : null
      const raw = url.searchParams.get('before')
      const before = raw === null ? null : Number(raw)
      if (before !== null && (!Number.isSafeInteger(before) || before <= 0))
        throw new RequestError(400, '分页参数无效')
      return json(response, 200, store.drive(user, scope, botId, before))
    }
    if (path === '/api/drive/files' && method === 'POST') {
      const scope = driveScope(url)
      const botId = text(url.searchParams.get('botId'), 'Bot ID', 64)
      const name = text(url.searchParams.get('name'), '文件名', 180)
      if (/[\\/\u0000-\u001f\u007f]/.test(name) || name === '.' || name === '..')
        throw new RequestError(400, '文件名无效')
      if (request.headers['content-type'] !== 'application/octet-stream')
        throw new RequestError(415, '请上传文件')
      const data = await readBytes(request, maximumDriveFileBytes)
      if (!data.length) throw new RequestError(400, '请选择非空文件')
      return json(response, 201, store.saveDriveFile(user, scope, botId, name, data))
    }
    if (path === '/api/drive/reports' && method === 'POST') {
      const { chatId, messageId } = await readBody(request)
      if (!Number.isSafeInteger(messageId) || messageId <= 0) throw new RequestError(400, '报告无效')
      const report = store.report(user, text(chatId, '会话 ID', 64), messageId)
      const title = (report.question ?? '')
        .replace(/[\\/\u0000-\u0020\u007f]+/g, ' ')
        .trim()
        .slice(0, 100)
      const name = (title || '对话报告') + '.html'
      return json(
        response,
        201,
        store.saveDriveFile(user, 'team', report.bot_id, name, Buffer.from(renderReport(report)), messageId),
      )
    }
    const driveMatch = path.match(driveFileRoute)
    if (driveMatch && (method === 'GET' || method === 'DELETE')) {
      const file = store.driveFile(user, driveMatch[1], method === 'DELETE')
      if (method === 'DELETE') return json(response, 200, {})
      const preview = file.report_id !== null && url.searchParams.get('preview') === '1'
      response.writeHead(200, {
        'Content-Type': preview ? 'text/html; charset=utf-8' : 'application/octet-stream',
        'Content-Length': file.size,
        'Content-Disposition': `${preview ? 'inline' : 'attachment'}; filename*=UTF-8''${attachmentName(file.name)}`,
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox allow-popups allow-popups-to-escape-sandbox",
      })
      response.end(file.data)
      return
    }

    if (method === 'GET' && path === '/api/chats/search') {
      const query = text(url.searchParams.get('q'), '搜索词', 300)
      return json(response, 200, store.searchRooms(user, query))
    }
    if (method === 'POST' && path === '/api/chats') {
      const { ids, title, group, fresh } = chatInput(await readBody(request))
      return json(response, 201, store.createChat(user, ids, title, group, fresh))
    }

    const reportMatch = path.match(reportRoute)
    if (reportMatch && method === 'GET') {
      const [, id, messageId] = reportMatch
      const document = renderReport(store.report(user, id, messageId))
      const disposition = url.searchParams.get('download') === '1' ? 'attachment' : 'inline'
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `${disposition}; filename="astrabot-report-${messageId}.html"`,
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox allow-popups allow-popups-to-escape-sandbox",
      })
      response.end(document)
      return
    }

    const control = path.match(/^\/api\/chats\/([a-z0-9-]+)\/turns\/([a-z0-9-]+)\/(pause|resume)$/)
    if (control && method === 'POST') {
      const [, id, turn, action] = control
      const room = store.chat(user, id)
      const key = id + ':' + turn
      if (room.kind !== 'personal' || room.turn?.id !== turn)
        throw new RequestError(409, '请操作当前个人会话中的最新任务')
      if (action === 'pause') {
        const job = jobs.get(key)
        if (!job || room.turn.state !== 'running') throw new RequestError(409, '该任务已结束')
        store.pause(id, turn)
        job.controller.abort()
        await job.promise
      } else {
        if (jobs.has(key)) throw new RequestError(409, '请稍后重试')
        const next = store.resume(user, id, turn)
        void startTurn(next.room, user, next.recipients).catch(() => console.error('resume failed'))
      }
      return json(response, 200, store.chat(user, id))
    }
    const cancelMatch = path.match(cancelRoute)
    if (cancelMatch && method === 'POST') {
      const [, id, turnId] = cancelMatch
      const room = store.chat(user, id)
      if (room.turn?.id === turnId) jobs.get(`${id}:${turnId}`)?.controller.abort()
      return json(response, 200, room)
    }

    const chatMatch = path.match(chatRoute)
    if (chatMatch) {
      const [, id, messages] = chatMatch
      if (!messages && method === 'PATCH') {
        const title = text((await readBody(request)).title, '会话标题', 100).replace(/\s+/gu, ' ')
        return json(response, 200, store.renameChat(user, id, title))
      }
      if (!messages && method === 'GET') {
        const before = Number(url.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER)
        if (!Number.isSafeInteger(before) || before < 1) throw new RequestError(400, '消息位置无效')
        return json(response, 200, store.chat(user, id, false, before))
      }
      if (messages && method === 'POST') {
        const body = await readBody(request, 10_000_000)
        const turnId = text(body.id, '消息 ID', 64)
        const content = text(body.content ?? '', '消息', 6000, false)
        const attachments = messageAttachments(body.attachments)
        const quote = body.quoteId ?? null
        if (quote !== null && (!Number.isSafeInteger(quote) || quote <= 0))
          throw new RequestError(400, '引用无效')
        if (!content && !attachments.length && quote === null)
          throw new RequestError(400, '请输入消息或添加附件')
        const target = body.botId == null ? null : text(body.botId, 'Bot ID', 64)
        const { room, recipients, inquiry } = store.beginTurn(
          user,
          id,
          turnId,
          content,
          target,
          attachments,
          quote,
          body.fromBot,
        )
        if (inquiry) {
          const task = processInquiry(inquiry)
          if (task && !body.background) await task
          return json(response, task && body.background ? 202 : 200, store.chat(user, id))
        }
        if (!recipients) return json(response, 200, room)
        const job = startTurn(room, user, recipients)
        if (body.background === true) {
          void job.catch((error) =>
            console.error('astrabot background turn failed:', error?.code ?? error?.name),
          )
          return json(response, 202, store.chat(user, id))
        }
        await job
        return json(response, 200, store.chat(user, id))
      }
    }

    const settingsMatch = path.match(settingsRoute)
    if (settingsMatch) {
      const [, id] = settingsMatch
      if (method === 'GET') return json(response, 200, viewCapabilities(store.ownedBot(user, id), config))
      if (method === 'PUT') {
        const input = await readBody(request)
        const before = store.ownedBot(user, id)
        const { skills } = capabilities(input, before)
        const persona = input.persona === undefined ? null : text(input.persona, 'Bot 指令', 6000, false)
        store.saveCapabilities(id, before.revision, skills, persona)
        return json(response, 200, viewCapabilities(store.ownedBot(user, id), config))
      }
    }

    if (path.startsWith('/api/admin/')) {
      if (user.role !== 'admin') throw new RequestError(403, '只有管理员可以管理 Bot')
      if (path === '/api/admin/bots' && method === 'GET') {
        return json(response, 200, { accounts: store.listAccounts(), bots: store.listBots() })
      }
      if (path === '/api/admin/bots' && method === 'POST') {
        const data = await readBody(request)
        return json(response, 201, store.createBot(text(data.owner, '所属账号', 48), botMetadata(data)))
      }
      const adminMatch = path.match(adminRoute)
      if (adminMatch && method === 'PATCH') {
        const [, id] = adminMatch
        const input = await readBody(request)
        const before = store.botMetadata(id)
        const next = botMetadata(input, before)
        store.updateBot(id, next)
        if (!next.enabled) stopBot(id)
        return json(response, 200, {})
      }
      if (adminMatch && method === 'DELETE') {
        store.deleteBot(adminMatch[1])
        stopBot(adminMatch[1])
        return json(response, 200, {})
      }
    }
    throw new RequestError(404, '接口不存在')
  }

  const server = createServer((request, response) => {
    void dispatch(request, response).catch((error) => {
      if (!(error instanceof RequestError))
        console.error('astrabot request failed:', error?.code ?? error?.name)
      if (!response.headersSent)
        json(response, error instanceof RequestError ? error.status : 500, {
          error: error instanceof RequestError ? error.message : '服务暂时不可用',
        })
    })
  })
  server.requestTimeout = 20_000
  server.headersTimeout = 10_000
  server.once('close', () => {
    const pending = [...jobs.values()]
    for (const job of pending) job.controller.abort()
    void Promise.allSettled(pending.map((job) => job.promise)).then(() => store.close())
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const database = resolve(process.env.ASTRABOT_STATE_DIR ?? 'data', 'workspace.sqlite')
  const port = Number(process.env.ASTRABOT_PORT ?? 3080)
  const host = process.env.ASTRABOT_HOST ?? '127.0.0.1'
  const app = createApplication({ database })
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
      app.close()
    })
  app.listen(port, host, () => console.log(`astrabot http://${host}:${app.address().port}`))
}
