import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { json } from 'node:stream/consumers'
import { createRequire } from 'node:module'
import { createResponder } from '../server/bot.mjs'
import { configuration } from '../server/server.mjs'
import { readOffice } from '../server/preview.mjs'
import { readCompletionStream } from '../server/completion.mjs'

test('a blank configuration makes no model request', async () => {
  await assert.rejects(createResponder(configuration({}))({}), /请先配置模型服务/)
  assert.throws(() => configuration({ ASTRABOT_MODEL_URL: 'http://model.example.com/chat' }))
  assert.throws(() => configuration({ ASTRABOT_MODEL_URL: 'https://model.example.com/chat?query=value' }))
})

test('a length stop is checkpointed and resumed as one answer', async (t) => {
  const requests = []
  const model = createServer(async (req, res) => {
    requests.push(await json(req))
    const first = requests.length === 1
    const frame = {
      choices: [{ delta: { content: first ? '第一段' : '第二段' }, finish_reason: first ? 'length' : 'stop' }],
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: ' + JSON.stringify(frame) + '\r\n\r\ndata: [DONE]\r\n\r\n')
  })
  await new Promise((resolve) => model.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => model.close(resolve)))
  const respond = createResponder(
    configuration({
      ASTRABOT_MODEL_URL: 'http://127.0.0.1:' + model.address().port + '/chat',
      ASTRABOT_MODEL: 'local',
    }),
  )
  const checkpoints = []
  const result = await respond({
    bot: { id: 'assistant', name: 'Editor', skills: [] },
    room: {
      kind: 'personal',
      messages: [{ body: 'Review', attachments: [{ name: 'note.txt', content: 'Text to review' }] }],
    },
    progress: () => () => {},
    checkpoint: (state) => checkpoints.push(state),
    signal: AbortSignal.timeout(5000),
  })
  assert.equal(result, '第一段第二段')
  assert.deepEqual(checkpoints, [{ answer: '第一段' }])
  assert.equal(requests.length, 2)
  assert.match(requests[0].messages.at(-1).content, /Text to review/)
  assert.equal(requests[1].messages.at(-2).content, '第一段')
})

test('JSON responses and split UTF-8 stream frames are both readable', async () => {
  const reply = { message: { role: 'assistant', content: '你好' }, finish_reason: 'stop' }
  const expected = { message: reply.message, reason: 'stop' }
  assert.deepEqual(await readCompletionStream(Response.json({ choices: [reply] })), expected)
  const data =
    'data: ' + JSON.stringify({ choices: [{ delta: reply.message, finish_reason: 'stop' }] }) + '\n\n'
  const stream = new ReadableStream({
    start(controller) {
      for (const byte of Buffer.from(data)) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })
  assert.deepEqual(await readCompletionStream(new Response(stream)), expected)
})

test('the office reader converts an in-memory spreadsheet and rejects plain text', async () => {
  const xlsx = createRequire(import.meta.url)('@e965/xlsx')
  const book = xlsx.utils.book_new()
  const rows = [
    ['Label', 'Count'],
    ['Notes', '3'],
  ]
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(rows), 'Summary')
  const bytes = xlsx.write(book, { type: 'buffer', bookType: 'xlsx' })
  const result = await readOffice(bytes)
  assert.equal(result.kind, 'xlsx')
  assert.deepEqual(result.sheets[0].rows, rows)
  await assert.rejects(readOffice(Buffer.from('not a workbook')), { status: 422 })
})
