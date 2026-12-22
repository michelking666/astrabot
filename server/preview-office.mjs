import { createRequire } from 'node:module'
import { buffer } from 'node:stream/consumers'

const require = createRequire(import.meta.url)
const data = await buffer(process.stdin)

// Inspect the ZIP directory before inflating any Office XML or images.
function inspectArchive() {
  return new Promise((resolve, reject) => {
    require('yauzl').fromBuffer(data, { lazyEntries: true }, (error, file) => {
      if (error) return reject(error)
      if (file.entryCount > 4000) return reject(new Error('Too many entries'))
      let expanded = 0,
        type
      file.on('error', reject)
      file.on('entry', (entry) => {
        expanded += entry.uncompressedSize
        if (expanded > 64 * 1024 * 1024 || entry.isEncrypted()) return reject(new Error('Unsupported archive'))
        if (entry.fileName === 'xl/workbook.xml') type = 'xlsx'
        if (entry.fileName === 'word/document.xml') type = 'docx'
        file.readEntry()
      })
      file.on('end', () => resolve(type))
      file.readEntry()
    })
  })
}

async function parse() {
  let kind
  if (data.readUInt32BE(0) === 0x504b0304) kind = await inspectArchive()
  else if (data.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1') {
    kind = data.includes(Buffer.from('WordDocument\0', 'utf16le')) ? 'doc' : 'xls'
  }
  if (kind === 'doc') {
    const Extractor = require('word-extractor')
    const doc = await new Extractor().extract(data)
    return { kind, text: doc.getBody() }
  }
  if (kind === 'docx') {
    const mammoth = require('mammoth')
    const result = await mammoth.convertToHtml(
      { buffer: data },
      {
        externalFileAccess: false,
        includeEmbeddedStyleMap: false,
        convertImage: mammoth.images.imgElement(async (image) => {
          if (!/^image\/(png|gif|jpeg|webp)$/.test(image.contentType)) return { alt: '图片' }
          return { src: 'data:' + image.contentType + ';base64,' + (await image.readAsBase64String()) }
        }),
      },
    )
    return { kind, html: result.value }
  }
  if (kind !== 'xls' && kind !== 'xlsx') throw new Error('Not an Office document')
  const xlsx = require('@e965/xlsx')
  const book = xlsx.read(data, {
    type: 'buffer',
    cellFormula: false,
    cellHTML: false,
    sheetRows: 1001,
    sheets: Array.from({ length: 20 }, (_, i) => i),
  })
  const sheets = []
  for (const [index, name] of book.SheetNames.slice(0, 20).entries()) {
    if (book.Workbook?.Sheets?.[index]?.Hidden) continue
    const sheet = book.Sheets[name]
    const range = xlsx.utils.decode_range(sheet?.['!fullref'] || sheet?.['!ref'] || 'A1')
    const partial = range.e.r >= 1000 || range.e.c >= 64
    range.e.r = Math.min(range.e.r, 999)
    range.e.c = Math.min(range.e.c, 63)
    range.s = { r: 0, c: 0 }
    const rows = sheet ? xlsx.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', range }) : []
    sheets.push({ name, rows, partial })
  }
  if (!sheets.length) throw new Error('No visible worksheets')
  return { kind, sheets, partial: book.SheetNames.length > 20 }
}

process.stdout.write(JSON.stringify(await parse()))
