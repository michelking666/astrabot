import { useEffect, useRef, useState } from 'react'
import { Icon } from './icons.tsx'

// Loaded only when opening a PDF. Worker, fonts and character maps come from this deployment.
const assets = '/api/preview/pdf/'
const library = assets + 'legacy/build/pdf.min.mjs'
interface Page {
  getViewport(options: { scale: number }): { width: number; height: number }
  render(options: object): { promise: Promise<void>; cancel(): void }
  getTextContent(): Promise<{ items: { str?: string; hasEOL?: boolean }[] }>
  cleanup(): void
}
interface Pdf {
  numPages: number
  getPage(n: number): Promise<Page>
}

export function PdfReader({ file }: { file: Blob }) {
  const [pdf, setPdf] = useState<Pdf>()
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [error, setError] = useState('')
  const [reading, showText] = useState(false)
  const [text, setText] = useState('')
  useEffect(() => {
    if (!reading || !pdf) return
    let cancelled = false
    setText('')
    void pdf
      .getPage(page)
      .then((p) => p.getTextContent())
      .then((t) => {
        if (!cancelled)
          setText(
            t.items
              .map((row) => (row.str || '') + (row.hasEOL ? '\n' : ''))
              .join('')
              .trim() || '此页没有文字层',
          )
      })
      .catch(() => {
        if (!cancelled) setText('无法提取此页文字')
      })
    return () => {
      cancelled = true
    }
  }, [reading, pdf, page])
  const [painting, setPainting] = useState(true)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let stopped = false,
      task: { promise: Promise<Pdf>; destroy(): Promise<void> } | undefined
    async function load() {
      const api = await import(library)
      const data = await file.arrayBuffer()
      if (stopped) return
      api.GlobalWorkerOptions.workerSrc = assets + 'legacy/build/pdf.worker.min.mjs'
      const pending = api.getDocument({
        data,
        isEvalSupported: false,
        useWasm: false,
        cMapUrl: assets + 'cmaps/',
        cMapPacked: true,
        standardFontDataUrl: assets + 'standard_fonts/',
        maxImageSize: 24_000_000,
      })
      task = pending
      const doc = await pending.promise
      if (!stopped) setPdf(doc)
    }
    void load().catch(() => {
      if (!stopped) setError('PDF 加载失败，文件可能已加密或损坏。')
    })
    return () => {
      stopped = true
      void task?.destroy().catch(() => {})
    }
  }, [file])

  useEffect(() => {
    const node = canvas.current,
      box = scroll.current
    if (!pdf || !node || !box) return
    let stopped = false,
      job: ReturnType<Page['render']> | undefined,
      current: Page | undefined
    let timer = 0
    setPainting(true)
    setError('')
    box.scrollTo(0, 0)
    async function paint(doc: Pdf, output: HTMLCanvasElement, view: HTMLDivElement) {
      const p = await doc.getPage(page)
      if (stopped) return
      current = p
      const natural = p.getViewport({ scale: 1 })
      const width = Math.max(180, view.clientWidth - 32) * zoom
      const scale = Math.min(
        (width * Math.min(devicePixelRatio, 2)) / natural.width,
        Math.sqrt(12_000_000 / (natural.height * natural.width)),
      )
      const viewport = p.getViewport({ scale })
      output.width = Math.floor(viewport.width)
      output.height = Math.floor(viewport.height)
      output.style.width = width + 'px'
      job = p.render({ canvas: output, canvasContext: output.getContext('2d'), viewport })
      await job.promise
      if (!stopped) setPainting(false)
    }
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        job?.cancel()
        void paint(pdf, node, box).catch((e) => {
          if (!stopped && e.name !== 'RenderingCancelledException')
            setError('无法显示此页，请尝试其他页或打开原文件。')
        })
      }, 90)
    })
    observer.observe(box)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      observer.disconnect()
      job?.cancel()
      current?.cleanup()
    }
  }, [pdf, page, zoom])

  return (
    <>
      {pdf && (
        <div className="ap-tools">
          <button aria-label="上一页" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <Icon name="back" size={15} />
          </button>
          <input
            type="number"
            aria-label="页码"
            key={page}
            defaultValue={page}
            min={1}
            max={pdf.numPages}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
              const n = Math.min(pdf.numPages, Math.max(1, Math.round(Number(e.currentTarget.value)) || page))
              e.currentTarget.value = String(n)
              setPage(n)
            }}
          />{' '}
          / {pdf.numPages}
          <button aria-label="下一页" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}>
            <Icon name="arrow" size={15} />
          </button>
          <button aria-pressed={reading} onClick={() => showText(!reading)}>
            {reading ? '原页' : '文字'}
          </button>
          <span className="ap-space" />
          <button aria-label="缩小" disabled={zoom <= 0.5} onClick={() => setZoom(zoom - 0.25)}>
            −
          </button>
          <button aria-label="适合宽度" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button aria-label="放大" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.25)}>
            ＋
          </button>
        </div>
      )}
      {reading && <pre data-page={page}>{text}</pre>}
      <div className="ap-paper" ref={scroll} style={reading ? { display: 'none' } : undefined}>
        {error ? <p role="alert">{error}</p> : painting && <p role="status">正在绘制第 {page} 页…</p>}
        <canvas
          aria-label={'第 ' + page + ' 页'}
          ref={canvas}
          style={{ display: error || painting ? 'none' : 'block' }}
        />
      </div>
    </>
  )
}
