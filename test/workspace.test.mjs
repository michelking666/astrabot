import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createApplication, configuration } from '../server/server.mjs'
import { openStore } from '../server/store.mjs'
import { contextFor } from '../server/bot.mjs'

async function workspace(t, respond = async () => '## Notes\n\n<script>example</script>') {
  const dir = mkdtempSync(join(tmpdir(), 'astrabot-'))
  const database = join(dir, 'workspace.sqlite')
  const app = createApplication({ database, config: configuration({}), respond })
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => app.close(resolve))
    rmSync(dir, { force: true, recursive: true })
  })
  const base = 'http://127.0.0.1:' + app.address().port + '/api'
  const request =
    (cookie = '') =>
    async (path, body, expected = 200, method = body === undefined ? 'GET' : 'POST') => {
      const res = await fetch(base + path, {
        method,
        headers: { cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      assert.equal(res.status, expected, method + ' ' + path + ' returned ' + res.status)
      return res.headers.get('content-type')?.includes('application/json') ? res.json() : res.text()
    }
  async function create(username, ...flags) {
    const out = execFileSync(process.execPath, ['server/user.mjs', username, ...flags], {
      encoding: 'utf8',
      env: { ASTRABOT_STATE_DIR: dir },
    })
    const password = out.match(/Password (\S+)/)[1]
    const res = await fetch(base + '/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    assert.equal(res.status, 200)
    const cookie = res.headers.getSetCookie()[0]
    assert.match(cookie, /HttpOnly/i)
    const api = request(cookie.split(';')[0])
    const state = await api('/workspace')
    assert.equal(state.ownBots.length, 1)
    assert.deepEqual(Object.keys(state.user).sort(), ['role', 'username'])
    return { api, bot: state.ownBots[0].id, room: '/chats/' + state.defaultChatId }
  }
  return { create, guest: request() }
}

test('a fresh installation has no accounts or model connection', async (t) => {
  const store = openStore(':memory:')
  try {
    assert.deepEqual(store.listAccounts(), [])
  } finally {
    store.close()
  }
  assert.equal(configuration({}).modelUrl, undefined)
  assert.equal(configuration({}).modelKey, undefined)
  const { guest, create } = await workspace(t)
  await guest('/workspace', undefined, 401)
  const { api } = await create('reader')
  await api('/logout', {})
  await api('/workspace', undefined, 401)
})

test('only administrators can provision, disable or delete bots', async (t) => {
  const { create } = await workspace(t)
  const owner = await create('owner', '--admin')
  const member = await create('member')
  const body = { owner: 'member', name: 'Editor' }
  await member.api('/admin/bots', body, 403)
  const bot = await owner.api('/admin/bots', body, 201)
  const route = '/admin/bots/' + bot.id
  await member.api(route, { enabled: false }, 403, 'PATCH')
  await owner.api(route, { enabled: false }, 200, 'PATCH')
  const state = await member.api('/workspace')
  assert.equal(state.ownBots.find((b) => b.id === bot.id).enabled, false)
  await owner.api(route, undefined, 200, 'DELETE')
  assert.equal((await member.api('/workspace')).ownBots.length, 1)
})

test('messages, text files and safe HTML reports belong to the room owner', async (t) => {
  const { create } = await workspace(t)
  const { api, room } = await create('reader')
  const other = await create('editor', '--admin')
  const body = {
    id: randomUUID(),
    content: 'Notes',
    attachments: [{ name: 'memo.txt', content: 'A sample note' }],
  }
  const chat = await api(room + '/messages', body)
  assert.equal(chat.messages.length, 2)
  assert.equal((await api(room + '/messages', body)).messages.length, 2)
  const file = room + '/messages/' + chat.messages[0].id + '/attachments/0'
  assert.equal(await api(file), 'A sample note')
  const report = room + '/reports/' + chat.messages[1].id + '.html'
  const html = await api(report)
  assert.match(html, /<h2>Notes<\/h2>/)
  assert.doesNotMatch(html, /<script>/)
  for (const path of [room, file, report]) await other.api(path, undefined, 404)
})

test('a personal skill requires explicit publication and installation', async (t) => {
  const { create } = await workspace(t)
  const a = await create('writer')
  const b = await create('reader')
  const path = '/library/skills'
  const item = await a.api(path, { name: 'Style', content: 'Use short sentences.' }, 201)
  assert.deepEqual(await b.api(path + '?scope=personal'), [])
  await b.api('/bots/' + a.bot + '/capabilities', undefined, 403)
  const installed = await a.api(path + '/' + item.id + '/install', { botId: a.bot })
  assert.equal(installed.skills[0].shared, false)
  assert.deepEqual(await b.api(path + '?scope=team'), [])
  const shared = await a.api(path + '/' + item.id + '/publish', {}, 201)
  const copy = await b.api(path + '/' + shared.id + '/install', { botId: b.bot })
  assert.equal(copy.skills[0].content, 'Use short sentences.')
})

test('direct questions default to review and automatic answers use only approved skills', async (t) => {
  const calls = []
  const { create } = await workspace(t, async ({ bot, room }) => {
    calls.push(contextFor(bot, room)[0].content)
    return 'Reviewed'
  })
  const a = await create('writer')
  const b = await create('reader')
  const path = '/bots/' + b.bot
  const skills = [
    { name: 'Private', content: 'Personal style.' },
    { name: 'Public', content: 'Approved style.' },
  ]
  await b.api(path + '/capabilities', { skills, revision: 0, persona: 'Personal persona.' }, 200, 'PUT')
  const ask = async () => {
    const chat = await a.api('/chats', { botIds: [b.bot], fresh: true }, 201)
    return a.api('/chats/' + chat.id + '/messages', {
      fromBot: a.bot,
      id: randomUUID(),
      content: 'Suggestions?',
    })
  }
  await ask()
  assert.equal(calls.length, 0)
  assert.ok((await b.api('/workspace')).chats.some((c) => c.kind === 'inbox'))
  const policy = await b.api(path + '/reception')
  assert.equal(policy.mode, 'manual')
  await b.api(
    path + '/reception',
    { ...policy, mode: 'auto', options: [{ name: 'Public', type: 'skill' }] },
    200,
    'PUT',
  )
  const result = await ask()
  assert.equal(result.messages.at(-1).body, 'Reviewed')
  assert.equal(calls.length, 1)
  assert.match(calls[0], /Approved style/)
  assert.doesNotMatch(calls[0], /Personal/)
})

test('group context excludes private instructions and disabled skills', () => {
  const bot = {
    name: 'Editor',
    persona: 'Private persona',
    skills: [
      { name: 'Shared', enabled: true, shared: true, content: 'Approved' },
      { name: 'Disabled', enabled: false, shared: true, content: 'Disabled' },
      { name: 'Private', enabled: true, shared: false, content: 'Private' },
    ],
  }
  const prompt = contextFor(bot, { kind: 'group', messages: [] })[0].content
  assert.match(prompt, /Approved/)
  assert.doesNotMatch(prompt, /Private|Disabled/)
})
