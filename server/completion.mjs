export async function readCompletionStream(response) {
  if (response.headers.get('content-type')?.includes('application/json')) {
    const choice = (await response.json()).choices?.[0]
    return { message: choice?.message, reason: choice?.finish_reason }
  }
  let content = '',
    reason,
    buffer = ''
  function consume(event) {
    const raw = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
    if (!raw || raw === '[DONE]') return
    const payload = JSON.parse(raw)
    if (payload.error) throw new Error('Model stream failed')
    const choice = payload.choices?.[0]
    if (choice?.finish_reason) reason = choice.finish_reason
    if (typeof choice?.delta?.content === 'string') content += choice.delta.content
  }
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk
    let separator
    while ((separator = /\r?\n\r?\n/.exec(buffer))) {
      consume(buffer.slice(0, separator.index))
      buffer = buffer.slice(separator.index + separator[0].length)
    }
  }
  if (buffer.trim()) consume(buffer)
  return { message: { role: 'assistant', content }, reason }
}
