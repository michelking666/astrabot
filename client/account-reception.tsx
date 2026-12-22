import { useState, useEffect, useRef } from 'react'
import { request, type AccountWorkspace, type Room, type RoomSummary } from './account-workspace.tsx'
import { Icon } from './icons.tsx'
import { renderChatMarkdown, renderLinkedText } from './markdown.ts'

export interface Reception {
  mode: 'manual' | 'auto' | 'pause'
  state: 'new' | 'pending' | 'drafting' | 'generating' | 'answered' | 'clarify' | 'closed'
  version: number
  sender?: string
  unread?: boolean
  from?: string
  account?: string
  firstId?: number
  draft?: string
  ai?: boolean
  stale?: boolean
  failed?: boolean
}
type Setting = {
  mode: Reception['mode'] | 'draft'
  revision: number
  botRevision: number
  options: { name: string; type: 'skill'; enabled: boolean }[]
}
const choices = [
  ['manual', '先收问题', '按会话汇总提问。你可以直接回复，也可以请 Bot 帮忙拟稿。'],
  ['draft', '自动拟稿', 'Bot 自动准备私有草稿，由你审核、修改后再发送。'],
  ['auto', '自动回复', 'Bot 直接答复。会话自动进入「收到的提问」，无法处理时转给你。'],
  ['pause', '暂不回答', '暂停接收新问题和追问。原有待办保留，恢复后不会补发。'],
] as const
const errorText = (e: unknown) => (e instanceof Error ? e.message : '操作失败，请稍后重试')
export const responseLabels: Record<string, string> = {
  auto: 'Bot 自动回复',
  human: '本人回复',
  review: 'Bot 拟稿 · 本人确认',
  clarify: '请补充信息',
  closed: '本次不答',
}
function status(r: Reception) {
  if (r.state === 'pending') return r.failed ? '需人工处理' : r.ai ? '草稿待确认' : '待我回复'
  return {
    new: '新提问',
    generating: '自动回复中',
    drafting: '拟稿中',
    answered: '已回复',
    clarify: '等对方补充',
    closed: '本次不答',
  }[r.state]
}

export function ReceptionSettings({ id, store }: { id: string; store: AccountWorkspace }) {
  const [value, setValue] = useState<Setting>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const path = '/bots/' + encodeURIComponent(id) + '/reception'
  useEffect(() => {
    const ac = new AbortController()
    void request<Setting>(path, 'GET', undefined, ac.signal).then(setValue, (e) => {
      if (!ac.signal.aborted) setNotice(errorText(e))
    })
    return () => ac.abort()
  }, [path])
  if (!value) return <p role="status">{notice || '正在读取应答设置…'}</p>
  async function save() {
    if (!value || busy) return
    setBusy(true)
    try {
      const next = await request<Setting>(path, 'PUT', {
        ...value,
        options: value.options.filter((o) => o.enabled),
      })
      setValue(next)
      setNotice('已保存，已有待办仍需本人确认。')
      await store.refreshWorkspace()
    } catch (e) {
      setNotice(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="ar-policy">
      <h3>别人向我的 Bot 提问时</h3>
      <small>适用于 Bot 通讯录中的一对一会话，个人会话和群聊保持原样。</small>
      {choices.map(([mode, title, detail]) => (
        <button
          type="button"
          className="ar-choice"
          key={mode}
          disabled={busy}
          aria-pressed={value.mode === mode}
          onClick={() => {
            setValue({ ...value, mode })
            setNotice('')
          }}
        >
          <Icon
            name={
              mode === 'pause' ? 'clock' : mode === 'draft' ? 'edit' : mode === 'auto' ? 'dispatch' : 'chat'
            }
            size={18}
          />
          <span>
            <strong>{title}</strong>
            <small>{detail}</small>
          </span>
          {value.mode === mode && <Icon name="checkMark" size={18} />}
        </button>
      ))}
      <fieldset>
        <legend>对外应答授权</legend>
        <small>仅限下列已启用能力。勾选的 Skill 可用于对外回答，修改后需重新授权。</small>
        {!value.options.length && <small>暂无可授权的 Skill，可在其他分类配置并保存。</small>}
        {value.options.map((o, i) => (
          <label className="ab-account-check" key={o.type + o.name}>
            <input
              type="checkbox"
              disabled={busy}
              checked={o.enabled}
              onChange={(e) => {
                const enabled = e.currentTarget.checked
                setValue({
                  ...value,
                  options: value.options.map((item, n) => (i === n ? { ...item, enabled } : item)),
                })
                setNotice('')
              }}
            />
            Skill · {o.name}
          </label>
        ))}
      </fieldset>
      <div className="ar-row">
        <button type="button" className="ar-primary" disabled={busy} onClick={() => void save()}>
          保存应答设置
        </button>
        <small role="status">{notice}</small>
      </div>
    </section>
  )
}

export function InboxLinks({
  rooms,
  activeId,
  open,
  settings,
}: {
  rooms: RoomSummary[]
  activeId: string | undefined
  open(id: string): void
  settings(): void
}) {
  const [more, setMore] = useState(false)
  const count = rooms.filter((r) => r.reception?.state === 'pending').length
  return (
    <div className="ar-links">
      <div className="ar-row">
        <strong>收到的提问</strong>
        {count > 0 && <span className="ar-count">{count}</span>}
        <button type="button" onClick={settings}>
          应答设置
        </button>
      </div>
      {!rooms.length && <small>暂无提问</small>}
      {rooms
        .filter((r, i) => more || i < 4 || r.id === activeId)
        .map((r) => (
          <button
            type="button"
            key={r.id}
            onClick={() => open(r.id)}
            className="ar-room"
            aria-current={r.id === activeId ? 'page' : undefined}
            title={r.title}
          >
            <span>
              {r.reception?.unread && <i aria-label="未读" className="ar-dot" />}
              {r.reception?.from}
            </span>
            <small data-state={r.reception?.state}>{r.reception && status(r.reception)}</small>
            <small>{r.title}</small>
          </button>
        ))}
      {rooms.length > 4 && (
        <button type="button" onClick={() => setMore(!more)}>
          {more ? '收起' : '全部 ' + rooms.length + ' 条提问'}
        </button>
      )}
    </div>
  )
}

export function Delivery({
  r,
  store,
  room,
  from,
  setFrom,
}: {
  r: Reception
  store: AccountWorkspace
  room: Room
  from: string
  setFrom(id: string): void
}) {
  const bots = store.getSnapshot().workspace?.ownBots.filter((b) => b.enabled) ?? []
  const hint =
    r.state === 'closed'
      ? '本次提问已结束。'
      : r.mode === 'pause'
        ? '对方暂停接收提问，恢复后请手动发送。'
        : r.state === 'generating'
          ? '对方 Bot 正在处理，可继续补充。'
          : r.state === 'pending'
            ? '已送达，等待对方回复。继续补充将合并到本次提问。'
            : r.state === 'clarify'
              ? '对方请你补充信息。'
              : r.mode === 'auto'
                ? '对方 Bot 自动回复。'
                : '对方确认后回复。'
  return (
    <div className="ar-delivery" role="status">
      {!r.sender && bots.length > 1 ? (
        <select aria-label="发起 Bot" value={from} onChange={(e) => setFrom(e.currentTarget.value)}>
          {bots.map((b) => (
            <option value={b.id} key={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      ) : (
        <strong>{bots.find((b) => b.id === from)?.name || '发起 Bot 不可用'}</strong>
      )}
      <span>
        {hint} {r.state !== 'closed' && '问题和附件对 ' + room.bots[0]?.owner + ' 本人可见。'}
      </span>
      {r.state === 'closed' && room.bots[0]?.enabled && (
        <button type="button" onClick={() => void store.direct(room.bots[0]!, true)}>
          新提问
        </button>
      )}
    </div>
  )
}

export function InboxConversation({ store, room }: { store: AccountWorkspace; room: Room }) {
  const r = room.reception!
  const [draft, setDraft] = useState(r.draft ?? '')
  const [clarify, setClarify] = useState('')
  const [mode, setMode] = useState<'reply' | 'clarify' | 'close' | 'rewrite'>('reply')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [older, setOlder] = useState<Room['messages']>([])
  const original = useRef(r.draft ?? '')
  const changed = original.current !== draft
  const conflict = changed && original.current !== r.draft
  const waiting = r.state === 'pending'
  const working = r.state === 'generating' || r.state === 'drafting'
  const messages = [...older.filter((m) => Number(m.id) < Number(room.messages[0]?.id)), ...room.messages]
  const current = messages.filter((m) => Number(m.id) >= (r.firstId ?? 0) && !m.bot_id)
  const history = messages.filter((m) => !current.includes(m))
  const first = messages[0]
  const [more, setMore] = useState(room.hasEarlier)
  const pending = working || waiting
  const unsaved = useRef<null | { version: number; body: string }>(null)
  unsaved.current =
    changed && waiting && !busy && !conflict && !error && mode === 'reply'
      ? { version: r.version, body: draft }
      : null
  useEffect(() => {
    const flush = () => {
      const last = unsaved.current
      if (!last) return
      unsaved.current = null
      void fetch('/api/chats/' + encodeURIComponent(room.id) + '/reception', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: last.body.length < 15000,
        body: JSON.stringify({ ...last, action: 'save' }),
      }).catch(() => {})
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [room.id])
  useEffect(() => {
    if (!changed || !waiting) {
      original.current = r.draft ?? ''
      setDraft(original.current)
    }
    if (!waiting) setMode('reply')
  }, [r.version, waiting, r.draft, changed])
  async function act(action: string, body = draft) {
    if (busy) return
    unsaved.current = null
    setError('')
    setBusy(true)
    try {
      const data = await store.inquiry(room.id, r.version, action, body)
      original.current = data.reception?.draft ?? ''
      setDraft((previous) => (action === 'save' && previous !== body ? previous : original.current))
      if (action !== 'save') {
        setMode('reply')
        setClarify('')
      }
    } catch (e) {
      setError(errorText(e))
      await store.refreshCurrent().catch(() => {})
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (!changed || conflict || busy || !waiting || error || mode !== 'reply') return
    const timer = setTimeout(() => void act('save'), 1000)
    return () => clearTimeout(timer)
  }, [draft, changed, conflict, busy, waiting, error, r.version, mode])
  async function earlier() {
    if (!first) return
    setBusy(true)
    try {
      const page = await request<Room>('/chats/' + room.id + '?before=' + first.id)
      setOlder([...page.messages, ...messages])
      setMore(page.hasEarlier)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const render = (m: Room['messages'][number]) => (
    <div key={m.id} className="ar-entry">
      <small>
        {m.responseKind ? responseLabels[m.responseKind] : m.author} ·{' '}
        {new Date(m.created_at ?? 0).toLocaleString('zh-CN', {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </small>
      {m.quote && <blockquote>{m.quote.excerpt}</blockquote>}
      {m.bot_id ? (
        <div
          className="ab-account-report ab-peer-msg-prose"
          dangerouslySetInnerHTML={{ __html: renderChatMarkdown(m.body) }}
        />
      ) : (
        <p dangerouslySetInnerHTML={{ __html: renderLinkedText(m.body) }} />
      )}
      {m.attachments?.map((file, i) => (
        <a key={i} href={`/api/chats/${room.id}/messages/${m.id}/attachments/${i}`}>
          {file.name}
        </a>
      ))}
    </div>
  )
  const active = room.bots[0]?.enabled
  return (
    <div className="ar-scroll">
      <section className="ar-detail ab-account-form">
        <div className="ar-row">
          <span className="ar-state" data-state={r.state}>
            {status(r)}
          </span>
          <small>
            {r.from} · {r.account} → {room.bots[0]?.name}
          </small>
          {active && (
            <button type="button" onClick={() => store.receptionSettings(room.bots[0]!.id)}>
              应答设置
            </button>
          )}
        </div>
        <h2>{room.title}</h2>
        {more && (
          <button type="button" disabled={busy} onClick={() => void earlier()}>
            加载更早的消息
          </button>
        )}
        {pending && history.length > 0 && (
          <details>
            <summary>此前的对话与补充请求</summary>
            {history.map(render)}
          </details>
        )}
        {pending ? (
          <section className="ar-panel">
            <div className="ar-row">
              <Icon name="chat" size={16} />
              <strong>提问汇总</strong>
              <small>
                {current.length} 条{more && Number(first?.id) > Number(r.firstId) ? '，另有更早的提问' : ''}
              </small>
            </div>
            {current.length === 1 ? (
              current.map(render)
            ) : (
              <>
                <ol>
                  {current.map((m) => (
                    <li key={m.id}>
                      {m.body.slice(0, 140) + (m.body.length > 140 ? '…' : '')}
                      {m.attachments?.length ? ' · 含附件' : ''}
                      {m.quote ? ' · 含引用' : ''}
                    </li>
                  ))}
                </ol>
                <details>
                  <summary>逐条查看原文</summary>
                  {current.map(render)}
                </details>
              </>
            )}
          </section>
        ) : (
          <div className="ar-panel">{messages.map(render)}</div>
        )}
        {!!room.activity?.length && (
          <details>
            <summary>Bot 处理记录 · {room.activity.length} 步</summary>
            {room.activity.map((a) => (
              <p key={a.id}>
                {a.label} {a.detail} ·{' '}
                {a.status === 'done' ? '完成' : a.status === 'running' ? '处理中' : '未完成'}
              </p>
            ))}
          </details>
        )}
        {!active ? (
          <p>Bot 已停用。</p>
        ) : working ? (
          <div className="ar-row" role="status">
            <span>{r.state === 'drafting' ? '正在准备私有草稿…' : '正在自动回复…'}</span>
            <button disabled={busy} type="button" onClick={() => void act('takeover')}>
              转为本人处理
            </button>
          </div>
        ) : waiting ? (
          <>
            {r.failed && <p role="status">Bot 未能完成核实，已转给你处理，未发送自动答复。</p>}
            {r.stale && <p role="status">对方有新补充，请核对草稿。</p>}
            {conflict && (
              <p role="alert">
                其他窗口已更新草稿。
                <button
                  type="button"
                  onClick={() => {
                    original.current = r.draft ?? ''
                    setDraft(original.current)
                  }}
                >
                  读取最新稿
                </button>
              </p>
            )}
            {mode === 'close' || mode === 'rewrite' ? (
              <div className="ar-row">
                <span>
                  {mode === 'close' ? '结束本次提问并告知对方暂不回答？' : '按最新问题重新拟稿并替换原稿？'}
                </span>
                <button disabled={busy} type="button" onClick={() => setMode('reply')}>
                  取消
                </button>
                <button
                  disabled={busy}
                  type="button"
                  className="ar-primary"
                  onClick={() => void act(mode === 'close' ? 'close' : 'generate')}
                >
                  确认
                </button>
              </div>
            ) : (
              <>
                <div className="ar-row">
                  <strong>{mode === 'clarify' ? '请对方补充' : r.ai ? '审核草稿' : '回复提问'}</strong>
                  {mode === 'reply' && (
                    <button
                      type="button"
                      disabled={busy || conflict}
                      onClick={() => (draft.trim() ? setMode('rewrite') : void act('generate'))}
                    >
                      <Icon name="edit" size={15} />
                      {r.ai ? '重新拟稿' : '帮我拟稿'}
                    </button>
                  )}
                </div>
                <div className="ar-panel">
                  <textarea
                    aria-label={mode === 'clarify' ? '补充请求' : '回复内容'}
                    rows={6}
                    readOnly={busy}
                    value={mode === 'clarify' ? clarify : draft}
                    placeholder={
                      mode === 'clarify' ? '请说明还缺哪些信息…' : '直接写下回复，或让 Bot 帮你拟稿…'
                    }
                    onChange={(e) => {
                      setError('')
                      if (mode === 'clarify') setClarify(e.currentTarget.value)
                      else setDraft(e.currentTarget.value)
                    }}
                  />
                  <div className="ar-row">
                    <small>
                      {mode === 'clarify'
                        ? '发送后等待对方补充'
                        : changed
                          ? '未保存 · 仅你可见'
                          : draft
                            ? '草稿已保存 · 仅你可见'
                            : '发送前仅你可见'}
                    </small>
                    {changed && mode === 'reply' && (
                      <button disabled={busy || conflict} type="button" onClick={() => void act('save')}>
                        保存草稿
                      </button>
                    )}
                    <button
                      type="button"
                      className="ar-primary"
                      disabled={busy || conflict || !(mode === 'clarify' ? clarify : draft).trim()}
                      onClick={() => void (mode === 'clarify' ? act('clarify', clarify) : act('send'))}
                    >
                      {mode === 'clarify' ? '发送请求' : r.ai ? '确认发送' : '发送回复'}{' '}
                      <Icon name="arrow" size={16} />
                    </button>
                  </div>
                </div>
                <div className="ar-row">
                  <button
                    type="button"
                    disabled={busy || (changed && mode === 'reply')}
                    onClick={() => setMode(mode === 'reply' ? 'clarify' : 'reply')}
                  >
                    {mode === 'reply' ? '请对方补充' : '返回回复'}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setMode('close')}>
                    本次不答
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <small role="status">
            {r.state === 'clarify'
              ? '对方补充后将重新进入待办。'
              : r.state === 'closed'
                ? '已告知对方本次暂不回答。'
                : '已回复，双方可在原会话查看。'}
          </small>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  )
}
