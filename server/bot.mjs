import { readCompletionStream } from './completion.mjs'

export function contextFor(bot, room) {
  const own = room.kind === 'personal'
  const skills = bot.skills.filter((s) => s.enabled && (own || s.shared))
  const instructions = [
    '你是 ' +
      bot.name +
      '。根据用户提供的文本和附件回答。资料不足时说明缺口，不能假称已查询外部系统。默认使用用户的语言。',
    own ? bot.persona : '',
    room.kind === 'inbox'
      ? '这是来自其他用户的提问。如果需要本人决定或缺少必要信息，请仅返回 [[NEEDS_REVIEW]]。'
      : '',
    ...skills.map((s) => 'Skill ' + s.name + '\n' + s.content),
  ]
    .filter(Boolean)
    .join('\n\n')
  const history = room.messages
    .filter((m) => !m.is_error)
    .map((m) => {
      const content = [
        m.body,
        m.quote?.body && '引用\n' + m.quote.body,
        ...(m.attachments ?? []).map((a) => '附件 ' + a.name + '\n' + a.content),
      ]
        .filter(Boolean)
        .join('\n\n')
      return m.bot_id === bot.id
        ? { role: 'assistant', content }
        : { role: 'user', content: m.bot_id ? m.author + '\n' + content : content }
    })
  return [{ role: 'system', content: instructions }, ...history]
}

export function createResponder(config) {
  return async ({ bot, room, signal, progress, checkpoint, restored }) => {
    if (!config.modelUrl || !config.model) throw new Error('请先配置模型服务')
    let answer = restored?.answer || ''
    const messages = contextFor(bot, room)
    for (;;) {
      signal.throwIfAborted()
      const finish = progress(answer ? '继续生成' : '生成答复', bot.name)
      try {
        const headers = { 'Content-Type': 'application/json' }
        if (config.modelKey) headers.Authorization = 'Bearer ' + config.modelKey
        const resumed = answer
          ? [
              { role: 'assistant', content: answer },
              { role: 'user', content: '从中断位置继续，避免重复已经写过的内容。' },
            ]
          : []
        const result = await fetch(config.modelUrl, {
          method: 'POST',
          headers,
          signal,
          redirect: 'error',
          body: JSON.stringify({ model: config.model, messages: [...messages, ...resumed], stream: true }),
        })
        if (!result.ok) {
          await result.body?.cancel()
          throw new Error('Model request failed')
        }
        const { message, reason } = await readCompletionStream(result)
        if (!message.content.trim() || message.content === answer) throw new Error('Bot 没有返回文本')
        answer += message.content
        if (reason === 'length') {
          checkpoint({ answer })
          finish()
          continue
        }
        if (reason !== 'stop') throw new Error('Incomplete answer')
        finish()
        return answer
      } catch (err) {
        finish(signal.aborted ? 'interrupted' : 'failed')
        throw err
      }
    }
  }
}
