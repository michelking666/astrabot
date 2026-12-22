import { renderMarkdownHtml } from '../client/markdown.ts'

const escapeTitle = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const date = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Asia/Shanghai',
})

export function renderReport(report) {
  const title = escapeTitle((report.question ?? '对话报告').replace(/\s+/g, ' ').trim() || '对话报告')
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title>
<style>
:root{color-scheme:light dark;font:16px/1.7 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;--ink:#17202e;--paper:#fff;--accent:#114a79;--quiet:#526171;--border:#d6dfe8;--tint:#f1f6fa}
@media(prefers-color-scheme:dark){:root{--ink:#e6edf4;--paper:#151a20;--accent:#a3ccf4;--quiet:#a8b5c1;--border:#3c4855;--tint:#202b35}}
body{margin:0;background:var(--paper);color:var(--ink);overflow-wrap:anywhere} main{max-width:990px;margin:auto;padding:clamp(18px,5vw,58px)} header{border-top:5px solid var(--accent);border-bottom:1px solid var(--border);padding:20px 0 14px;margin-bottom:28px} h1{font-size:clamp(23px,3.6vw,37px);line-height:1.3;margin:0 0 8px} header p{color:var(--quiet);margin:0} article h2,article h3{line-height:1.4;margin-top:1.5em} a{color:var(--accent)} article{overflow:auto} table{border-collapse:collapse;min-width:100%;font-size:14px} th,td{border:1px solid var(--border);padding:7px 10px;text-align:left} th,blockquote,pre{background:var(--tint)} blockquote,pre{padding:10px 16px;margin-inline:0} pre{overflow:auto} hr{border:0;border-top:1px solid var(--border)} @media print{main{padding:0} tr{break-inside:avoid}}
</style>
</head>
<body><main><header><h1>${title}</h1><p>${escapeTitle(report.author)} · ${date.format(report.created_at)}</p></header>
<article>${renderMarkdownHtml(report.body)}</article></main></body></html>`
}
