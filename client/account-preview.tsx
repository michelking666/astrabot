import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAccountWorkspace, type AccountWorkspace } from './account-workspace.tsx'
import { Icon } from './icons.tsx'
import { linkedSource, loadPreview, type Preview, type Sheet, type Source } from './account-preview-content.ts'
import { PdfReader } from './account-preview-pdf.tsx'

function SheetView({ sheets, partial }: { sheets: Sheet[]; partial: boolean }) {
  const [index, setIndex] = useState(0)
  const [offset, setOffset] = useState(0)
  const sheet = sheets[index]!
  const columns = Math.max(1, ...sheet.rows.map((row) => row.length))
  const page = 100
  return (
    <>
      <div className="ap-tools">
        <span>
          {sheet.rows.length} 行 · {columns} 列
        </span>
        <span className="ap-space" />
        {sheet.rows.length > page && (
          <>
            <button aria-label="上一组" disabled={!offset} onClick={() => setOffset(offset - page)}>
              <Icon name="back" size={15} />
            </button>
            {offset + 1}–{Math.min(offset + page, sheet.rows.length)}
            <button
              aria-label="下一组"
              disabled={offset + page >= sheet.rows.length}
              onClick={() => setOffset(offset + page)}
            >
              <Icon name="arrow" size={15} />
            </button>
          </>
        )}
      </div>
      {(partial || sheet.partial) && (
        <div className="ap-notice">预览范围为前 20 张表、每表前 1000 行和 64 列。完整数据请查看原文件。</div>
      )}
      <div className="ap-grid" key={index + '-' + offset}>
        <table aria-label={sheet.name}>
          <thead>
            <tr>
              <th />
              {Array.from({ length: columns }, (_, i) => (
                <th key={i}>
                  {(i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') +
                    String.fromCharCode(65 + (i % 26))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.slice(offset, offset + page).map((row, i) => (
              <tr key={i}>
                <th>{offset + i + 1}</th>
                {Array.from({ length: columns }, (_, j) => (
                  <td key={j}>{row[j]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ap-sheets" aria-label="工作表">
        {sheets.map((s, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={index === i}
            onClick={() => {
              setIndex(i)
              setOffset(0)
            }}
          >
            {s.name}
          </button>
        ))}
      </div>
    </>
  )
}

function Picture({ data, type }: { data: Blob; type: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const src = URL.createObjectURL(data.slice(0, data.size, type))
    setUrl(src)
    return () => URL.revokeObjectURL(src)
  }, [data, type])
  return <div className="ap-paper">{url && <img src={url} alt="图片预览" />}</div>
}

function Contents({ value }: { value: Preview }) {
  if (value.html) return <iframe sandbox="" srcDoc={value.html} title="文档正文" referrerPolicy="no-referrer" />
  if (value.sheets) return <SheetView sheets={value.sheets} partial={!!value.partial} />
  if (value.kind === 'PDF' && value.data) return <PdfReader file={value.data} />
  if (value.image && value.data) return <Picture data={value.data} type={value.image} />
  return <pre>{value.text}</pre>
}

function download(value: Preview, source: Source) {
  if (!value.data) return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(value.data.slice(0, value.data.size, 'application/octet-stream'))
  const name = source.code !== undefined ? source.name : value.name
  a.download = name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 150)
  if (!/\.[a-z0-9]{1,8}$/i.test(a.download)) a.download += '.' + value.kind.toLowerCase()
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

function matchSource(el: HTMLElement): Source | null {
  if (el.dataset.previewReport)
    return { name: '对话报告', url: new URL(el.dataset.previewReport, location.origin).href }
  if (el.dataset.previewCode)
    return {
      name: '生成内容.' + el.dataset.previewCode,
      code: el.parentElement?.querySelector('code')?.textContent ?? '',
    }
  if (!(el instanceof HTMLAnchorElement)) return null
  if (!el.closest('.ab-account-history,.ar-entry,.ab-account-drive-file-name,.av-projects')) return null
  return linkedSource(el)
}

const maxIcon = 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6'
const minIcon = 'M4 9h5V4m6 0v5h5m0 6h-5v5M9 20v-5H4'
const bound = (val: number) => Math.min(64, Math.max(36, Math.round(val)))

export function AccountPreview({ store }: { store: AccountWorkspace }) {
  const { workspace, room, selectedBot } = useAccountWorkspace(store)
  const [plain, readPlain] = useState(false)
  const [issue, alert] = useState('')
  const [selection, select] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const anchors = useRef(new WeakMap<Source, HTMLElement>())
  const close = useRef<HTMLButtonElement>(null)
  const [history, setHistory] = useState<Source[]>([])
  const [index, setIndex] = useState(0)
  const [wide, setWide] = useState(false)
  const [width, setWidth] = useState(49)
  const [revision, retry] = useState(0)
  const source = history[index]
  const [result, setResult] = useState<{ source: Source; value?: Preview; error?: string }>()
  const value = result?.source === source ? result?.value : undefined
  const error = result?.source === source ? result?.error : undefined
  const dismiss = () => {
    setHistory([])
    setIndex(0)
    setWide(false)
    setResult(undefined)
    if (source) requestAnimationFrame(() => anchors.current.get(source)?.focus({ preventScroll: true }))
  }

  useLayoutEffect(() => {
    const root = host.current?.parentElement
    if (!root) return
    const click = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return
      const el = event.target.closest<HTMLElement>(
        'a[href],button[data-preview-report],button[data-preview-code]',
      )
      if (!el || host.current?.contains(el)) return
      const next = matchSource(el)
      if (!next) return
      event.preventDefault()
      event.stopPropagation()
      anchors.current.set(next, el)
      const list = [
        ...history.filter((item) => (item.url ? item.url !== next.url : item.code !== next.code)),
        next,
      ]
      setHistory(list)
      setIndex(list.length - 1)
    }
    document.addEventListener('click', click, true)
    return () => document.removeEventListener('click', click, true)
  }, [history, index])

  useLayoutEffect(() => {
    if (!source) return
    const root = host.current?.parentElement
    if (!root) return
    const active = anchors.current.get(source)
    active?.setAttribute('data-preview-active', '')
    root.dataset.reading = wide ? 'wide' : 'split'
    root.style.setProperty('--ap-width', width + '%')
    return () => {
      active?.removeAttribute('data-preview-active')
      delete root.dataset.reading
      root.style.removeProperty('--ap-width')
    }
  }, [source, wide, width])

  useEffect(() => {
    if (!source) return
    const cancel = new AbortController()
    setResult(undefined)
    readPlain(false)
    select('')
    alert('')
    host.current
      ?.querySelector('.av-tabs [aria-pressed=true]')
      ?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
    close.current?.focus({ preventScroll: true })
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
        e.stopPropagation()
        dismiss()
      }
    }
    document.addEventListener('keydown', escape, true)
    void loadPreview(source, cancel.signal)
      .then((value) => {
        if (!cancel.signal.aborted) setResult({ source, value })
      })
      .catch((reason) => {
        if (!cancel.signal.aborted)
          setResult({ source, error: reason instanceof Error ? reason.message : '暂时无法显示内容' })
      })
    return () => {
      cancel.abort()
      document.removeEventListener('keydown', escape, true)
    }
  }, [source, revision])

  useEffect(() => {
    if (!source) return
    function change() {
      const sel = window.getSelection()
      const within = (node: Node | null) =>
        node && host.current?.contains(node) && node.parentElement?.closest('pre,td,th')
      select(sel && within(sel.anchorNode) && within(sel.focusNode) ? sel.toString().trim() : '')
    }
    document.addEventListener('selectionchange', change)
    return () => document.removeEventListener('selectionchange', change)
  }, [source])
  const title = value?.name || source?.name
  function remove(tab: number) {
    if (history.length === 1) {
      dismiss()
      return
    }
    setHistory(history.filter((_, i) => i !== tab))
    setIndex(Math.min(tab < index ? index - 1 : index, history.length - 2))
  }
  async function ask() {
    const id =
      room?.kind === 'personal'
        ? room.bots[0]?.id
        : selectedBot || workspace?.ownBots.find((b) => b.enabled)?.id
    if (!id || !selection) return
    const page = host.current?.querySelector('pre')?.dataset.page
    try {
      await store.cite(
        id,
        {
          prompt: '请结合所选原文分析其中的要点。',
          file: {
            name: '资料摘录.txt',
            content: [title, page && '第 ' + page + ' 页', selection].filter(Boolean).join('\n'),
          },
        },
        false,
      )
      dismiss()
    } catch (e) {
      alert(e instanceof Error ? e.message : '引用失败')
    }
  }
  return (
    <div className="ab-account-preview" ref={host} hidden={!source}>
      {source && (
        <aside aria-label="资料预览">
          {!wide && (
            <div
              className="ap-handle"
              role="separator"
              tabIndex={0}
              aria-label="调整预览宽度"
              aria-orientation="vertical"
              aria-valuemin={36}
              aria-valuemax={64}
              aria-valuenow={width}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                const rect = host.current!.parentElement!.getBoundingClientRect()
                setWidth(bound((100 * (rect.right - e.clientX)) / rect.width))
              }}
              onDoubleClick={() => setWidth(49)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault()
                  setWidth(bound(width + (e.key === 'ArrowLeft' ? 3 : -3)))
                }
              }}
            />
          )}
          <div className="ap-bar">
            {value?.html && <button onClick={() => readPlain(!plain)}>{plain ? '原文' : '文字'}</button>}
            {value && (
              <span className="ap-type" data-kind={value.kind}>
                {value.kind}
              </span>
            )}
            <strong title={title}>{title}</strong>
            {selection && (
              <button onMouseDown={(e) => e.preventDefault()} onClick={() => void ask()}>
                引用选段
              </button>
            )}
            {value?.data && value.kind !== '网页' && (
              <button aria-label="下载原文件" title="下载原文件" onClick={() => download(value, source)}>
                <Icon name="download" size={16} />
              </button>
            )}
            {source.url && (
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="在新标签页打开"
                title="在新标签页打开"
              >
                <Icon name="external" size={16} />
              </a>
            )}
            <button
              className="ap-expand"
              aria-label={wide ? '恢复分栏' : '展开预览'}
              title={wide ? '恢复分栏' : '展开预览'}
              onClick={() => setWide(!wide)}
            >
              <Icon path={wide ? minIcon : maxIcon} size={16} />
            </button>
            <button ref={close} aria-label="关闭预览" title="关闭预览 · Esc" onClick={dismiss}>
              <Icon name="close" size={18} />
            </button>
          </div>
          {history.length > 1 && (
            <div className="av-tabs" aria-label="已打开的资料">
              {history.map((tab, i) => (
                <div key={i}>
                  <button title={tab.name} aria-pressed={i === index} onClick={() => setIndex(i)}>
                    <span>{tab.name}</span>
                  </button>
                  <button aria-label={'关闭资料 ' + tab.name} onClick={() => remove(i)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {issue && (
            <div className="ap-notice" role="alert">
              {issue}
            </div>
          )}
          {value?.notice && <div className="ap-notice">{value.notice}</div>}
          {value?.html && plain ? (
            <pre>{new DOMParser().parseFromString(value.html, 'text/html').body.textContent}</pre>
          ) : value ? (
            <Contents value={value} />
          ) : error ? (
            <div className="ap-status" role="alert">
              <Icon name="file" size={28} />
              <strong>暂时无法预览</strong>
              <span>{error}</span>
              <div>
                <button onClick={() => retry(revision + 1)}>重试</button>
                {source.url && (
                  <a href={source.url} target="_blank" rel="noopener noreferrer">
                    打开原链接 <Icon name="external" size={15} />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="ap-status" role="status">
              <Icon name="file" size={26} />
              正在加载资料…
            </div>
          )}
        </aside>
      )}
    </div>
  )
}
