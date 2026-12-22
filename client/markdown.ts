import MarkdownIt from 'markdown-it'
const md = new MarkdownIt({ html: false, linkify: true, breaks: true })
md.disable('image')
const link = md.renderer.rules.link_open
md.renderer.rules.link_open = (tokens, i, opts, env, self) => {
  tokens[i].attrSet('target', '_blank')
  tokens[i].attrSet('rel', 'noreferrer noopener')
  return link ? link(tokens, i, opts, env, self) : self.renderToken(tokens, i, opts)
}
const fence = md.renderer.rules.fence!
md.renderer.rules.fence = (tokens, i, opts, env, self) => {
  const language = tokens[i].info.split(/\s/)[0]!.toLowerCase()
  const block = fence(tokens, i, opts, env, self)
  if (!['html', 'csv', 'md', 'tsv'].includes(language)) return block
  return '<div class="snippet"><button data-preview-code="' + language + '">预览</button>' + block + '</div>'
}
export function renderMarkdownHtml(text: string) {
  return md.render(text)
}
export const renderChatMarkdown = renderMarkdownHtml
export function renderLinkedText(text: string) {
  return md.renderInline(text)
}
export function parseCsvRows(text: string, separator: string, limit: number) {
  const rows: string[][] = []
  let row: string[] = [],
    cell = '',
    quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && c === separator) {
      row.push(cell)
      cell = ''
    } else if (!quoted && (c === '\n' || c === '\r')) {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      if (rows.length >= limit) return rows
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows
}
