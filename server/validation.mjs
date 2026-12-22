import { RequestError } from './store.mjs'

export function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, '请求必须是对象')
  return value
}

export function text(value, label, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new RequestError(400, `${label}无效，最多 ${max} 字符`)
  }
  return value.trim()
}

// Preserve whitespace in credentials, unlike ordinary text fields.
export function loginPassword(value) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 512)
    throw new RequestError(400, '请填写账号和密码')
  return value
}

export function flag(value, fallback) {
  if (value === undefined) return fallback
  if (typeof value !== 'boolean') throw new RequestError(400, '状态无效')
  return value
}

function list(value, label, max) {
  if (!Array.isArray(value) || value.length > max) throw new RequestError(400, `${label}最多 ${max} 项`)
  return value
}

export function botMetadata(body, before = {}) {
  return {
    name: text(body.name ?? before.name, 'Bot 名称', 48),
    description: text(body.description ?? before.description ?? '', '简介', 300, false),
    persona: text(body.persona ?? before.persona ?? '', 'Bot 指令', 6000, false),
    enabled: flag(body.enabled, before.enabled ?? true),
  }
}

export function chatInput(body) {
  const ids = list(body.botIds, '群聊成员', 8).map((value) => text(value, 'Bot ID', 64))
  const group = flag(body.group, false)
  if (new Set(ids).size !== ids.length || (group ? ids.length < 2 : ids.length !== 1)) {
    throw new RequestError(400, group ? '请选择 2 至 8 个不同的 Bot' : '请选择一个 Bot')
  }
  return {
    ids,
    group,
    fresh: !group && flag(body.fresh, false),
    title: group ? text(body.title, '群名', 48) : '',
  }
}

export function validateSkills(items) {
  const skills = list(items, '技能', 12).map((item) => {
    const input = object(item)
    return {
      name: text(input.name, '技能名称', 60),
      content: text(input.content, '技能正文', 8000),
      enabled: flag(input.enabled, true),
      shared: flag(input.shared, false),
    }
  })
  if (skills.reduce((size, item) => size + item.content.length, 0) > 28_000)
    throw new RequestError(400, '技能正文合计最多 28000 字符')
  if (new Set(skills.map((item) => item.name)).size !== skills.length)
    throw new RequestError(400, '技能名称不能重复')
  return skills
}

export function messageAttachments(items) {
  const attachments = list(items ?? [], '文本附件', 6).map((item) => {
    const input = object(item)
    const name = text(input.name, '文件名', 240)
    if (typeof input.content !== 'string' || !input.content.trim() || input.content.includes('\0'))
      throw new RequestError(400, '请上传可读取的文本文件')
    const size = Buffer.byteLength(input.content)
    if (size > 512_000) throw new RequestError(413, '单个文本附件最多 512 KB')
    return { name, content: input.content, size }
  })
  if (attachments.reduce((sum, file) => sum + file.size, 0) > 1_500_000)
    throw new RequestError(413, '单条消息的文本附件总计最多 1.5 MB')
  return attachments
}

export function capabilities(body, before) {
  if (body.revision !== before.revision) throw new RequestError(409, '配置已更新，请刷新后再保存')
  const skills = validateSkills(body.skills)
  return { skills }
}

export function viewCapabilities(bot) {
  return {
    id: bot.id,
    name: bot.name,
    description: bot.description,
    persona: bot.persona,
    revision: bot.revision,
    skills: bot.skills,
  }
}
