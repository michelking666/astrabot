import { parseCsvRows, renderMarkdownHtml } from './markdown.ts'

export type Source = { name: string; url?: string; code?: string }
export type Sheet = { name: string; rows: string[][]; partial?: boolean }
export type Preview = {
  name: string
  kind: string
  html?: string
  text?: string
  sheets?: Sheet[]
  partial?: boolean
  data?: Blob
  image?: string
  notice?: string
}

export function linkedSource(anchor: HTMLAnchorElement): Source | null {
  if (
    !/^https?:$/.test(anchor.protocol) ||
    anchor.hasAttribute('download') ||
    anchor.getAttribute('href')?.startsWith('#')
  )
    return null
  const local = anchor.origin === location.origin
  if (
    !local ||
    !/^\/api\/(?:drive\/files\/[\w-]+|chats\/[\w-]+\/(?:reports\/\d+\.html|messages\/\d+\/attachments\/\d+))$/.test(
      anchor.pathname,
    )
  )
    return null
  const name = anchor.textContent?.trim()
  return { url: anchor.href, name: name && !/^https?:/i.test(name) ? name : anchor.hostname }
}

async function check(response: Response) {
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new Error(result?.error || '无法加载内容，请稍后重试')
  }
  return response
}

function filename(response: Response) {
  const header = response.headers.get('Content-Disposition') || ''
  const value =
    header.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || header.match(/filename="([^"]+)"/i)?.[1] || ''
  try {
    return decodeURIComponent(value).replace(/[/\\\p{Cc}]/gu, '_')
  } catch {
    return ''
  }
}

// Keep document layout inside an opaque sandbox. Never put document HTML in the app's DOM.
function documentView(markup: string, reader = false): { html: string; title: string } {
  const template = document.createElement('template')
  template.innerHTML = markup
  const doc = template.content
  const title = doc.querySelector('title')?.textContent?.trim().slice(0, 180) || ''
  const styled = !reader && !!doc.querySelector('style')
  doc
    .querySelectorAll(
      'title,script,noscript,link,meta,base,iframe,frame,object,embed,portal,form,input,button,textarea,select,audio,video,template,svg,math',
    )
    .forEach((el) => el.remove())
  if (reader) doc.querySelectorAll('nav,style').forEach((el) => el.remove())
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of Array.from(el.attributes)) {
      if (/^(class|id|lang|dir|colspan|rowspan|alt|title|width|height)$/i.test(attr.name)) continue
      if (attr.name === 'style' && !reader) continue
      if (
        attr.name === 'src' &&
        el.tagName === 'IMG' &&
        /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(attr.value)
      )
        continue
      el.removeAttribute(attr.name)
    }
    if (el.tagName === 'IMG' && !el.hasAttribute('src')) el.remove()
  }
  if (!doc.textContent?.trim() && !doc.querySelector('img'))
    throw new Error('此页面需要登录或运行脚本，请打开原链接查看')
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <style>
    :root{color-scheme:light dark;font:15px/1.8 system-ui,"PingFang SC",sans-serif}
    body{padding:${styled ? 0 : 'clamp(16px,5vw,48px)'};max-width:900px;margin:auto;overflow-wrap:anywhere}
    h1,h2,h3{line-height:1.4;margin:1.4em 0 .5em}h1{font-size:1.65em}h2{font-size:1.3em}body>:first-child{margin-top:0}
    table{border-collapse:collapse;font-size:.94em;max-width:100%}th,td{padding:6px 10px;border:1px solid #8885}th{background:#8881}
    td>p,th>p{margin:0}pre{white-space:pre-wrap}img{max-width:100%;height:auto}blockquote{margin-left:0;padding-left:1em;border-left:3px solid #8885}
    </style></head><body>${template.innerHTML}</body></html>`
  return { html, title }
}

function decode(data: ArrayBuffer, mime: string) {
  const charset = /charset=['"]?([\w-]+)/i.exec(mime)?.[1]
  try {
    return new TextDecoder(charset || 'utf-8', { fatal: true }).decode(data)
  } catch {
    return new TextDecoder('gb18030').decode(data)
  }
}

export async function loadPreview(source: Source, signal: AbortSignal): Promise<Preview> {
  const url = source.url ? new URL(source.url, location.origin) : null
  let data: Blob,
    mime = '',
    name = source.name
  if (url) {
    if (url.origin !== location.origin) throw new Error('仅预览工作区内的文件')
    const response = await check(await fetch(url.href, { signal, mode: 'same-origin', redirect: 'error' }))
    data = await response.blob()
    name = filename(response) || name
    mime = response.headers.get('X-Preview-Type') || response.headers.get('Content-Type') || ''
  } else data = new Blob([source.code ?? ''])
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  const head = new Uint8Array(await data.slice(0, 16).arrayBuffer())
  if (!data.size) throw new Error('文件没有可预览的内容')
  if (String.fromCharCode(...head).startsWith('%PDF-')) return { kind: 'PDF', name, data }
  const image =
    head[0] === 137 && head[1] === 80
      ? 'png'
      : head[0] === 255 && head[1] === 216
        ? 'jpeg'
        : String.fromCharCode(...head).startsWith('GIF8')
          ? 'gif'
          : String.fromCharCode(...head.slice(8)).startsWith('WEBP')
            ? 'webp'
            : ''
  if (image) return { kind: image.toUpperCase(), name, data, image: 'image/' + image }
  if ((head[0] === 0xd0 && head[1] === 0xcf) || (head[0] === 0x50 && head[1] === 0x4b)) {
    const result = await check(
      await fetch('/api/preview/office', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: data,
        signal,
      }),
    )
    const office = await result.json()
    if (office.sheets)
      return { name, data, kind: office.kind.toUpperCase(), sheets: office.sheets, partial: office.partial }
    if (office.kind === 'doc') return { name, data, kind: 'DOC', text: office.text, notice: 'Word 正文预览' }
    return { name, data, kind: 'DOCX', html: documentView(office.html).html }
  }
  if (head.includes(0) || data.size > 5 * 1024 * 1024) throw new Error('此文件暂不支持在线阅读，请查看原文件')
  const text = decode(await data.arrayBuffer(), mime)
  if (/text\/html/i.test(mime) || /^html?$/.test(ext) || /^\s*(?:<!doctype html|<html[\s>])/i.test(text)) {
    const page = documentView(text)
    return { kind: 'HTML', data, name: page.title || name, html: page.html }
  }
  if (/^(csv|tsv)$/.test(ext) || /text\/csv/.test(mime)) {
    const rows = parseCsvRows(text, ext === 'tsv' ? '\t' : ',', 1001)
    const partial = rows.length > 1000 || rows.some((row) => row.length > 64)
    return {
      kind: ext === 'tsv' ? 'TSV' : 'CSV',
      name,
      data,
      sheets: [{ name, rows: rows.slice(0, 1000).map((row) => row.slice(0, 64)), partial }],
    }
  }
  if (/^(md|markdown)$/.test(ext))
    return { kind: 'MD', name, data, html: documentView(renderMarkdownHtml(text)).html }
  if (
    (!mime.startsWith('text/') && !/^(txt|jsonl?|log|xml|ya?ml|toml|ini|sql|py|js|ts|css|sh|rtf)$/.test(ext)) ||
    text.slice(0, 1000).includes('\0')
  ) {
    throw new Error('此格式暂不支持在线阅读，请查看原文件')
  }
  return { kind: '文本', name, data, text }
}
