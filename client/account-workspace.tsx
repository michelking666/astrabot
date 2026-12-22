import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Icon } from './icons.tsx'
import { renderChatMarkdown, renderLinkedText } from './markdown.ts'
interface SearchItem {
  sessionId: string
  snippet: string
  title?: string
}

import {
  InboxConversation,
  InboxLinks,
  Delivery,
  ReceptionSettings,
  responseLabels,
  type Reception,
} from './account-reception.tsx'

interface Bot {
  id: string
  owner: string
  name: string
  description: string
  enabled: boolean
}
interface Identity {
  username: string
  role: 'admin' | 'member'
}
export const canManageBots = (user: Identity | undefined) => user?.role === 'admin'
interface Project {
  id: string
  title: string
  reports: { id: number; chat_id: string; title: string }[]
  attachments: { ref: string; name: string }[]
}
export interface RoomSummary {
  project?: string
  pinned?: number
  archived?: number
  reception?: Reception
  id: string
  kind: 'personal' | 'direct' | 'group' | 'inbox'
  title: string
  direct_bot?: string
  bot_name?: string
  updated_at: number
  running?: number
}
interface Attachment {
  name: string
  size: number
  content?: string
}
interface DraftAttachment extends Attachment {
  content: string
}
interface Quote {
  id: number
  author: string
  excerpt: string
}
interface Message {
  created_at?: number
  responseKind?: string
  id: number | string
  turn_id?: string
  author: string
  bot_id?: string | null
  body: string
  is_error?: number
  attachments?: Attachment[]
  quote?: Quote
}
interface Activity {
  id: number
  turn_id: string
  bot: string
  label: string
  detail: string
  status: 'running' | 'done' | 'failed' | 'interrupted'
  started_at: number
  finished_at: number | null
}
export interface Room extends RoomSummary {
  bots: Bot[]
  messages: Message[]
  turn?: { id: string; state: 'running' | 'finished' | 'interrupted' | 'paused' | 'failed' }
  hasEarlier?: boolean
  activity?: Activity[]
}
interface Workspace {
  projects?: Project[]
  user: Identity
  bots: Bot[]
  ownBots: Bot[]
  chats: RoomSummary[]
  defaultChatId: string | null
}
type WorkspacePage = 'bot-settings'
interface SourceDraft {
  prompt: string
  file?: { name: string; content: string }
}
interface Snapshot {
  draftVersion: number
  receptionSettings?: boolean
  selectedBot: string
  workspace: Workspace | null
  room: Room | null
  loading: boolean
  group: boolean
  sending: boolean
  opening: boolean
}
const initial: Snapshot = {
  draftVersion: 0,
  selectedBot: '',
  workspace: null,
  room: null,
  loading: true,
  group: false,
  sending: false,
  opening: false,
}
const noSubscription = () => () => {}
const getInitial = () => initial

class AccountError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    ...(signal ? { signal } : {}),
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const result = await response.json()
  if (!response.ok) throw new AccountError(response.status, result.error ?? '请求失败')
  return result as T
}

const roomPath = (id: string) => '/chats/' + encodeURIComponent(id)
const errorText = (error: unknown) => (error instanceof Error ? error.message : '操作失败，请重试')
const textFileTypes =
  '.txt,.md,.markdown,.csv,.tsv,.json,.jsonl,.xml,.html,.htm,.log,.yaml,.yml,.toml,.ini,.sql,.py,.js,.ts,.css,.sh,.rtf'
const quoteIcon = 'M3 13h6v6H3v-6c0-4 2-6 6-8m6 8h6v6h-6v-6c0-4 2-6 6-8'

export function createAccountWorkspace(
  navigate: (page?: WorkspacePage) => void,
  notify: (message: string) => void,
) {
  let snapshot = initial
  const drafts = new Map<
    string,
    { draft: string; files: DraftAttachment[]; quote: Quote | null; target: string }
  >()
  const lastRoomKey = (user: Identity) => 'astrabot.room.' + user.username
  let generation = 0
  let refreshId = 0
  let roomRequest = 0
  let receptionNavigation = 0
  let activeSends = new Set<string>()
  const listeners = new Set<() => void>()
  const update = (value: Partial<Snapshot>) => {
    snapshot = { ...snapshot, ...value }
    for (const listener of listeners) listener()
  }
  const clear = () => {
    generation++
    drafts.clear()
    if (snapshot.workspace) {
      try {
        sessionStorage.removeItem(lastRoomKey(snapshot.workspace.user))
      } catch {}
    }
    roomRequest++
    activeSends = new Set()
    update({ ...initial, loading: false })
    if (location.pathname === '/') history.replaceState(history.state, '', '/auth/login')
    navigate()
  }

  const run = async (action: () => Promise<void>): Promise<void> => {
    try {
      await action()
    } catch (error) {
      if (error instanceof AccountError && error.status === 401) clear()
      else notify(errorText(error))
    }
  }

  function stageSource(room: Room, source: SourceDraft) {
    if (room.kind !== 'personal' || !room.bots[0]?.enabled) throw new Error('请先选择自己的可用 Bot')
    const previous = drafts.get(room.id) ?? { draft: '', quote: null, files: [], target: '' }
    const draft = previous.draft.trim() || source.prompt
    const files = [...previous.files]
    if (source.file) {
      const size = new TextEncoder().encode(source.file.content).length
      if (files.length >= 6 || size + files.reduce((n, f) => n + f.size, 0) > 1_500_000) {
        throw new Error('草稿附件已满，请先处理已有附件或新建会话')
      }
      if (!files.some((f) => f.content === source.file?.content)) files.push({ ...source.file, size })
    }
    drafts.set(room.id, { ...previous, draft, files })
  }

  async function select(
    fetchRoom: () => Promise<Room>,
    source?: SourceDraft,
    restoring = false,
  ): Promise<void> {
    const selecting = ++roomRequest
    const previousNavigation = receptionNavigation
    update({ opening: true })
    try {
      const room = await fetchRoom()
      if (selecting !== roomRequest || !snapshot.workspace) return
      if (source) stageSource(room, source)
      try {
        sessionStorage.setItem(lastRoomKey(snapshot.workspace.user), room.id)
      } catch {}
      // A late room restore must not replace a settings screen the user just opened.
      if (previousNavigation !== receptionNavigation) {
        update({ room, sending: activeSends.has(room.id) })
        return
      }
      const botId = room.kind === 'personal' ? room.bots[0]?.id : undefined
      update({
        room,
        group: false,
        receptionSettings: false,
        sending: activeSends.has(room.id),
        selectedBot: botId ?? snapshot.selectedBot,
        draftVersion: snapshot.draftVersion + (source ? 1 : 0),
      })
      // Restoring the previous chat must not navigate away from a page opened during login.
      if (!restoring) navigate()
    } finally {
      if (selecting === roomRequest) update({ opening: false })
    }
  }

  const refresh = async () => {
    const now = generation
    const seq = ++refreshId
    const workspace = await request<Workspace>('/workspace')
    if (now === generation && seq === refreshId) update({ workspace, loading: false })
    return workspace
  }

  async function bootstrap(): Promise<void> {
    const workspace = await refresh()
    let previous: string | null = null
    try {
      previous = sessionStorage.getItem(lastRoomKey(workspace.user))
    } catch {}
    const id = workspace.chats.find((chat) => chat.id === previous)?.id ?? workspace.defaultChatId
    if (id) await select(() => request<Room>(roomPath(id)), undefined, true)
  }

  return {
    drafts,
    project(body: object) {
      return run(async () => {
        await request('/projects', 'POST', body)
        await refresh()
      })
    },
    async nameProject(title: string, id?: string) {
      await request('/projects', 'POST', { action: id ? 'rename' : 'create', id, title })
      await refresh()
    },
    control(action: 'resume' | 'pause') {
      return run(async () => {
        const r = snapshot.room
        if (!r?.turn) return
        const current = await request<Room>(
          roomPath(r.id) + '/turns/' + encodeURIComponent(r.turn.id) + '/' + action,
          'POST',
          {},
        )
        if (snapshot.room?.id === r.id) update({ room: current })
        await refresh()
      })
    },
    receptionSettings(botId: string) {
      receptionNavigation++
      update({ selectedBot: botId, receptionSettings: true })
      navigate('bot-settings')
    },
    async inquiry(id: string, version: number, action: string, body: string) {
      const g = generation
      const result = await request<Room>(roomPath(id) + '/reception', 'POST', { version, action, body })
      if (g === generation) {
        if (
          snapshot.room?.id === id &&
          (snapshot.room.reception?.version ?? 0) <= (result.reception?.version ?? 0)
        )
          update({ room: result })
        void refresh().catch(() => {})
      }
      return result
    },
    async read(id: string, version: number) {
      await request(roomPath(id) + '/read', 'POST', { version })
      if (snapshot.room?.id === id && snapshot.room.reception?.version === version) {
        update({ room: { ...snapshot.room, reception: { ...snapshot.room.reception, unread: false } } })
      }
      await refresh()
    },
    resume() {
      navigate()
    },
    async cite(botId: string, source: SourceDraft, fresh: boolean) {
      const room = snapshot.room
      if (snapshot.opening || snapshot.sending) throw new Error('正在切换或发送消息，请稍后重试')
      if (!fresh && room?.kind === 'personal' && room.bots[0]?.id === botId) {
        await select(async () => room, source)
      } else {
        await select(() => request<Room>('/chats', 'POST', { botIds: [botId], fresh: true }), source)
        await refresh()
      }
    },
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    start: async () => {
      try {
        await bootstrap()
      } catch (error) {
        if (!(error instanceof AccountError && error.status === 401)) notify(errorText(error))
        clear()
      }
    },
    login: async (username: string, password: string) => {
      await request('/login', 'POST', { username, password })
      await bootstrap()
      if (location.pathname === '/auth/login') history.replaceState(history.state, '', '/')
    },
    logout: () =>
      run(async () => {
        await request('/logout', 'POST')
        clear()
      }),
    open(id: string) {
      return run(() => select(() => request<Room>(roomPath(id))))
    },
    openPersonal() {
      const id = snapshot.workspace?.defaultChatId
      if (id) return run(() => select(() => request<Room>(roomPath(id))))
    },
    search: (query: string, signal: AbortSignal) =>
      request<SearchItem[]>('/chats/search?q=' + encodeURIComponent(query), 'GET', undefined, signal),
    async rename(id: string, title: string) {
      const next = await request<{ title: string }>(roomPath(id), 'PATCH', { title })
      if (snapshot.room?.id === id) update({ room: { ...snapshot.room, title: next.title } })
      await refresh()
    },
    direct(bot: Bot, fresh = false) {
      if (snapshot.opening) return
      const blank =
        fresh &&
        snapshot.workspace?.chats.find(
          (item) =>
            !item.archived &&
            item.direct_bot === bot.id &&
            !item.title &&
            !drafts.has(item.id) &&
            !activeSends.has(item.id),
        )
      if (blank) return run(() => select(() => request<Room>(roomPath(blank.id))))
      return run(async () => {
        await select(() => request<Room>('/chats', 'POST', { botIds: [bot.id], fresh }))
        await refresh()
      })
    },
    showGroup(open: boolean) {
      if (open) navigate()
      update({ group: open })
    },
    async group(title: string, botIds: string[]) {
      await select(() => request<Room>('/chats', 'POST', { title, botIds, group: true }))
      await refresh()
    },
    async refreshCurrent() {
      const now = generation
      const id = snapshot.room?.id
      if (id) {
        const current = await request<Room>(roomPath(id))
        if (
          generation === now &&
          snapshot.room?.id === id &&
          !snapshot.sending &&
          (current.reception?.version ?? 0) >= (snapshot.room.reception?.version ?? 0)
        ) {
          update({ room: current })
          if (current.turn?.state !== 'running') void refresh().catch(() => {})
        }
      }
    },
    refreshWorkspace: refresh,
    cancel() {
      const room = snapshot.room
      if (!room?.turn || room.turn.state !== 'running') return
      const now = generation
      return run(async () => {
        const current = await request<Room>(
          `${roomPath(room.id)}/turns/${encodeURIComponent(room.turn!.id)}/cancel`,
          'POST',
        )
        if (generation === now && snapshot.room?.id === room.id) update({ room: current })
      })
    },
    async send(
      content: string,
      botId: string | null,
      files: DraftAttachment[],
      quote: Quote | null,
      fromBot?: string,
    ) {
      const room = snapshot.room
      const user = snapshot.workspace?.user
      if (!room || !user || snapshot.opening || activeSends.has(room.id) || room.turn?.state === 'running')
        return
      const now = generation
      const id =
        globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + '-' + Math.random().toString(36).slice(2)
      const sends = activeSends
      sends.add(room.id)
      const attachments = files.map(({ name, size }) => ({ name, size }))
      update({
        room: {
          ...room,
          messages: [
            ...room.messages,
            { id, author: user.username, body: content, attachments, ...(quote ? { quote } : {}) },
          ],
        },
        sending: true,
      })
      try {
        const next = await request<Room>(roomPath(room.id) + '/messages', 'POST', {
          id,
          content,
          botId,
          fromBot,
          background: true,
          quoteId: quote?.id,
          attachments: files.map(({ name, content }) => ({ name, content })),
        })
        if (generation === now && snapshot.room?.id === room.id) update({ room: next })
        if (generation === now) void refresh().catch(() => {})
      } catch (error) {
        if (generation === now && snapshot.room?.id === room.id) {
          const recovered = await request<Room>(roomPath(room.id)).catch(() => room)
          if (snapshot.room?.id === room.id) update({ room: recovered })
        }
        if (error instanceof AccountError && error.status === 401) clear()
        throw error
      } finally {
        sends.delete(room.id)
        if (generation === now && snapshot.room?.id === room.id) update({ sending: false })
      }
    },
  }
}

export type AccountWorkspace = ReturnType<typeof createAccountWorkspace>

export function useAccountWorkspace(store: AccountWorkspace | undefined): Snapshot {
  return useSyncExternalStore(store?.subscribe ?? noSubscription, store?.getSnapshot ?? getInitial, getInitial)
}

export function roomTitle(room: Room | null): string {
  return room?.title || room?.bots[0]?.name || '对话'
}

function chatTime(timestamp: number) {
  const date = new Date(timestamp)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return date.toTimeString().slice(0, 5)
  return date.getFullYear() === now.getFullYear()
    ? `${date.getMonth() + 1}/${date.getDate()}`
    : date.toLocaleDateString()
}

export function AccountNavigation({
  store,
  drawerDone,
  active,
}: {
  store: AccountWorkspace
  drawerDone(): void
  active: boolean
}) {
  const { workspace, room, opening } = useAccountWorkspace(store)
  const [projectForm, editProject] = useState<{ id?: string; title: string }>()
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [all, setAll] = useState<Record<string, boolean>>({})
  const selected = room?.kind === 'group' ? undefined : room?.bots[0]?.id
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!active) return
    if (selected) setExpanded((value) => ({ ...value, [selected]: true }))
    const frame = requestAnimationFrame(() => current.current?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(frame)
  }, [room?.id, selected, active])
  if (!workspace) return null
  const { ownBots, bots, user, projects = [] } = workspace
  const chats = workspace.chats.filter((c) => !c.archived)
  const archived = workspace.chats.filter((c) => c.archived)
  const groups = chats.filter((chat) => chat.kind === 'group')
  const contacts = bots.filter((bot) => bot.owner !== user.username && bot.enabled)
  const historical = chats.filter((chat) => chat.direct_bot && !bots.some((bot) => bot.id === chat.direct_bot))
  function chatRow(chat: RoomSummary, history = false) {
    const label = (history ? chat.bot_name + ' · ' : '') + (chat.title || '新会话')
    const chosen = active && room?.id === chat.id
    return (
      <button
        key={chat.id}
        type="button"
        className="ab-nav-button ab-thread"
        ref={chosen ? current : null}
        title={label}
        aria-label={label}
        aria-current={chosen ? 'page' : undefined}
        onClick={() => {
          void store.open(chat.id)
          drawerDone()
        }}
      >
        {chat.kind === 'group' && <Icon name="team" size={16} />}
        <span>
          {chat.pinned ? '★ ' : ''}
          {chat.reception?.unread && <i className="ar-dot" aria-label="未读" />}
          {label}
        </span>
        {chat.running ? (
          <small>回复中</small>
        ) : (
          <time dateTime={new Date(chat.updated_at).toISOString()}>{chatTime(chat.updated_at)}</time>
        )}
      </button>
    )
  }
  function botRow(bot: Bot) {
    const items = chats.filter((chat) => chat.direct_bot === bot.id && chat.kind !== 'inbox')
    const inbox = chats.filter((chat) => chat.direct_bot === bot.id && chat.kind === 'inbox')
    const open =
      expanded[bot.id] ??
      (bot.owner === user.username || selected === bot.id || items.some((c) => c.reception?.unread))
    const showAll = all[bot.id] || items.slice(5).some((item) => item.id === room?.id)
    const start = () => {
      void store.direct(bot, true)
      drawerDone()
    }
    return (
      <div className="ab-bot-threads" key={bot.id}>
        <div className="ab-thread-heading">
          <button
            type="button"
            className="ab-nav-button"
            title={bot.name}
            disabled={!bot.enabled && !items.length}
            aria-expanded={items.length ? open : undefined}
            onClick={() => (items.length ? setExpanded((value) => ({ ...value, [bot.id]: !open })) : start())}
          >
            <Icon name={items.length ? 'chevronDown' : 'chat'} size={16} />
            <span>{bot.name}</span>
            {!open && items.some((c) => c.reception?.unread) && <i className="ar-dot" aria-label="有新回复" />}
            {!bot.enabled && <small>已停用</small>}
          </button>
          {bot.enabled && (
            <button
              type="button"
              className="ab-icon-button"
              aria-label={bot.name + ' 新建会话'}
              title="新建会话"
              disabled={opening}
              onClick={start}
            >
              <Icon name="plus" size={17} />
            </button>
          )}
        </div>
        {bot.owner === user.username && (open || inbox.some((c) => c.reception?.unread)) && (
          <InboxLinks
            rooms={inbox}
            activeId={active ? room?.id : undefined}
            open={(id) => {
              void store.open(id)
              drawerDone()
            }}
            settings={() => {
              store.receptionSettings(bot.id)
              drawerDone()
            }}
          />
        )}
        {open && items.length > 0 && (
          <div className="ab-thread-list">
            {(showAll ? items : items.slice(0, 5)).map((item) => chatRow(item))}
            {items.length > 5 && !items.slice(5).some((item) => item.id === room?.id) && (
              <button
                type="button"
                className="ab-nav-button ab-thread-more"
                onClick={() => setAll((value) => ({ ...value, [bot.id]: !showAll }))}
              >
                {showAll ? '收起' : `查看全部 ${items.length} 条会话`}
              </button>
            )}
          </div>
        )}
      </div>
    )
  }
  return (
    <nav className="ab-account-workspace-nav" aria-label="Bot 与群聊">
      <div className="av-projects">
        <div className="av-section">
          项目
          <button aria-label="新建项目" title="新建项目" onClick={() => editProject({ title: '' })}>
            <Icon name="plus" size={15} />
          </button>
        </div>
        {projectForm && (
          <ProjectForm store={store} project={projectForm} close={() => editProject(undefined)} />
        )}
        {projects.map((p) => (
          <details key={p.id}>
            <summary>
              {p.title} <small>{chats.filter((c) => c.project === p.id).length}</small>
            </summary>
            <div className="av-sub">
              {room && room.kind !== 'inbox' && (
                <button
                  onClick={() =>
                    void store.project({
                      action: 'label',
                      chat: room.id,
                      id: chats.some((c) => c.id === room.id && c.project === p.id) ? null : p.id,
                    })
                  }
                >
                  {chats.some((c) => c.id === room.id && c.project === p.id) ? '移出当前会话' : '＋ 当前会话'}
                </button>
              )}
              <button onClick={() => editProject(p)}>改名</button>
              <button
                onClick={() => {
                  if (window.confirm('移除此项目？会话、报告和原件将保留。'))
                    void store.project({ action: 'remove', id: p.id })
                }}
              >
                移除
              </button>
            </div>
            {chats.filter((c) => c.project === p.id).map((c) => chatRow(c))}
            <details>
              <summary>项目产物 · {p.reports.length + p.attachments.length}</summary>
              {p.reports.map((m) => (
                <a key={m.id} href={'/api/chats/' + m.chat_id + '/reports/' + m.id + '.html'}>
                  报告 · {m.title || '会话报告'} #{m.id}
                </a>
              ))}
              {p.attachments.map((m) => (
                <a key={m.ref} href={'/api/chats/' + m.ref}>
                  附件 · {m.name}
                </a>
              ))}
              {!p.reports.length && !p.attachments.length && <small>添加会话后自动汇集报告和附件</small>}
            </details>
          </details>
        ))}
        {!!archived.length && (
          <details>
            <summary>已归档 · {archived.length}</summary>
            {archived.map((c) => chatRow(c))}
          </details>
        )}
      </div>
      <p className="ab-nav-section-label">我的 Bot</p>
      {ownBots.map(botRow)}
      {contacts.length > 0 && (
        <>
          <p className="ab-nav-section-label">Bot 通讯录</p>
          {contacts.map(botRow)}
        </>
      )}
      <p className="ab-nav-section-label">群聊</p>
      <button
        type="button"
        className="ab-nav-button"
        onClick={() => {
          drawerDone()
          store.showGroup(true)
        }}
      >
        <Icon name="plus" size={16} />
        <span>新建群聊</span>
      </button>
      {groups.map((item) => chatRow(item))}
      {historical.length > 0 && (
        <>
          <p className="ab-nav-section-label">历史会话</p>
          {historical.map((item) => chatRow(item, true))}
        </>
      )}
    </nav>
  )
}

export function ConversationHeading({ store }: { store: AccountWorkspace }) {
  const { room, opening, workspace } = useAccountWorkspace(store)
  const meta = workspace?.chats.find((c) => c.id === room?.id)
  const [organizing, organize] = useState(false)
  const [editing, setEditing] = useState(false)
  const { busy, error, submit } = useForm(async (data) => {
    if (!room) return
    await store.rename(room.id, String(data.get('title')))
    setEditing(false)
  })
  const bot = room?.kind !== 'group' ? room?.bots[0] : undefined
  return (
    <div className="ab-header-title ab-thread-title">
      <span title={roomTitle(room)}>{roomTitle(room)}</span>
      {room && (
        <>
          <button
            type="button"
            className="ab-icon-button"
            title="重命名会话"
            aria-label="重命名会话"
            onClick={() => setEditing(true)}
          >
            <Icon name="edit" size={15} />
          </button>
          {bot?.enabled && (
            <button
              type="button"
              className="ab-icon-button"
              title="新建会话"
              aria-label="新建会话"
              disabled={opening}
              onClick={() => void store.direct(bot, true)}
            >
              <Icon name="plus" size={17} />
            </button>
          )}
          {room.kind !== 'inbox' && (
            <button
              className="ab-icon-button"
              type="button"
              aria-label="整理会话"
              title="整理会话"
              onClick={() => organize(true)}
            >
              •••
            </button>
          )}
          {organizing && (
            <Dialog label="整理会话" onClose={() => organize(false)}>
              <div className="ab-account-form">
                <label>
                  项目
                  <select
                    value={meta?.project || ''}
                    onChange={(e) => void store.project({ action: 'label', chat: room.id, id: e.target.value })}
                  >
                    <option value="">未分组</option>
                    {workspace?.projects?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  onClick={() => void store.project({ action: 'label', chat: room.id, pinned: !meta?.pinned })}
                >
                  {meta?.pinned ? '取消置顶' : '置顶会话'}
                </button>
                <button
                  disabled={!!meta?.running}
                  onClick={() => {
                    void store.project({ action: 'label', chat: room.id, archived: !meta?.archived })
                    organize(false)
                  }}
                >
                  {meta?.archived ? '恢复会话' : '归档会话'}
                </button>
              </div>
            </Dialog>
          )}
          {editing && (
            <Dialog label="重命名会话" onClose={() => setEditing(false)}>
              <form className="ab-account-form" onSubmit={submit}>
                <label>
                  会话标题
                  <input name="title" required maxLength={100} defaultValue={room.title} />
                </label>
                {error && <p role="alert">{error}</p>}
                <button type="submit" disabled={busy}>
                  保存标题
                </button>
              </form>
            </Dialog>
          )}
        </>
      )}
    </div>
  )
}

function Dialog({ label, children, onClose }: { label: string; children: ReactNode; onClose?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      className="ab-agent-modal ab-account-dialog"
      ref={ref}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault()
        onClose?.()
      }}
    >
      <div className="ab-account-dialog-heading">
        <strong>{label}</strong>
        {onClose && (
          <button type="button" className="ab-icon-button" aria-label="关闭" onClick={onClose}>
            <Icon name="close" />
          </button>
        )}
      </div>
      {children}
    </dialog>
  )
}

function useForm(action: (data: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    void action(data)
      .catch((error) => setError(errorText(error)))
      .finally(() => setBusy(false))
  }
  return { busy, error, submit }
}

function ProjectForm({
  store,
  project,
  close,
}: {
  store: AccountWorkspace
  project: { title: string; id?: string }
  close: () => void
}) {
  const { busy, error, submit } = useForm(async (data) => {
    await store.nameProject(String(data.get('title')).trim(), project.id)
    close()
  })
  return (
    <Dialog label={project.id ? '修改项目名称' : '新建项目'} onClose={close}>
      <form className="ab-account-form" onSubmit={submit}>
        <label>
          项目名称
          <input
            autoFocus
            required
            maxLength={48}
            name="title"
            defaultValue={project.title}
            placeholder="例如，产品调研"
          />
        </label>
        <small>项目仅自己可见。加入会话后，报告和附件会自动归集。</small>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          {project.id ? '保存名称' : '创建项目'}
        </button>
      </form>
    </Dialog>
  )
}

function Login({ store }: { store: AccountWorkspace }) {
  const { busy, error, submit } = useForm(async (data) => {
    await store.login(String(data.get('username')), String(data.get('password')))
  })
  return (
    <Dialog label="登录 astrabot">
      <form className="ab-account-form" onSubmit={submit}>
        <label>
          账号
          <input name="username" maxLength={48} autoComplete="username" required />
        </label>
        <label>
          密码
          <input name="password" type="password" maxLength={512} autoComplete="current-password" required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          登录
        </button>
      </form>
    </Dialog>
  )
}

function GroupDialog({ store, bots }: { store: AccountWorkspace; bots: Bot[] }) {
  const { busy, error, submit } = useForm(async (data) => {
    await store.group(String(data.get('title')), data.getAll('bot').map(String))
  })
  return (
    <Dialog label="新建群聊" onClose={() => store.showGroup(false)}>
      <form className="ab-account-form" onSubmit={submit}>
        <label>
          群名
          <input name="title" maxLength={48} required />
        </label>
        <fieldset>
          <legend>选择 2 至 8 个 Bot</legend>
          {bots
            .filter((bot) => bot.enabled)
            .map((bot) => (
              <label className="ab-account-check" key={bot.id}>
                <input type="checkbox" name="bot" value={bot.id} />
                {bot.name}
              </label>
            ))}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          创建群聊
        </button>
      </form>
    </Dialog>
  )
}

export function AccountConversation({
  store,
  hero,
  active,
}: {
  store: AccountWorkspace
  hero: ReactNode
  active: boolean
}) {
  const { workspace, room, loading, group, sending, opening, draftVersion } = useAccountWorkspace(store)
  const signedIn = !!workspace
  const summary = workspace?.chats.find((item) => item.id === room?.id)?.reception
  const r = room?.reception
  useEffect(() => {
    if (!signedIn) return
    const sync = () => {
      if (!document.hidden) void store.refreshWorkspace().catch(() => {})
    }
    const timer = setInterval(sync, 4000)
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [store, signedIn])
  useEffect(() => {
    if (!sending && !opening && r && summary && (summary.version > r.version || summary.mode !== r.mode)) {
      void store.refreshCurrent().catch(() => {})
    }
  }, [store, r, summary, sending, opening])
  useEffect(() => {
    const id = room?.id
    if (!active || !id || !r?.unread) return
    const read = () => {
      if (!document.hidden) void store.read(id, r.version).catch(() => {})
    }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [store, room?.id, r?.version, r?.unread, active])
  if (!workspace)
    return loading ? (
      <div className="ab-stream-boot" role="status">
        {hero} 正在连接…
      </div>
    ) : (
      <Login store={store} />
    )
  return (
    <>
      {room?.kind === 'inbox' && room.reception ? (
        <InboxConversation store={store} key={room.id} room={room} />
      ) : room ? (
        <RoomConversation
          key={room.id + ':' + draftVersion}
          store={store}
          room={room}
          hero={hero}
          sending={sending}
          opening={opening}
        />
      ) : (
        <div className="ab-account-empty">
          {hero}
          <p>请从侧栏选择一个 Bot。</p>
        </div>
      )}
      {group && <GroupDialog store={store} bots={workspace.bots} />}
    </>
  )
}

function RoomConversation({
  store,
  room,
  hero,
  sending,
  opening,
}: {
  store: AccountWorkspace
  room: Room
  hero: ReactNode
  sending: boolean
  opening: boolean
}) {
  const saved = store.drafts.get(room.id)
  const [draft, setDraft] = useState(saved?.draft ?? '')
  const [files, setFiles] = useState<DraftAttachment[]>(saved?.files ?? [])
  const [quote, setQuote] = useState<Quote | null>(saved?.quote ?? null)
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [target, setTarget] = useState(saved?.target ?? '')
  useLayoutEffect(() => {
    if (draft || files.length || quote || target) store.drafts.set(room.id, { draft, files, quote, target })
    else store.drafts.delete(room.id)
  }, [store, room.id, draft, files, quote, target])
  const [error, setError] = useState('')
  const stream = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const pinnedToBottom = useRef(true)
  const running = room.turn?.state === 'running'
  const busy = opening || sending || running
  const active = room.bots.filter((bot) => bot.enabled)
  const targetId = target && active.some((bot) => bot.id === target) ? target : ''
  const canEdit = !opening && !sending && active.length > 0
  const [fromId, setFrom] = useState('')
  const from =
    room.reception?.sender || fromId || store.getSnapshot().workspace?.ownBots.find((b) => b.enabled)?.id || ''
  const canSend =
    canEdit &&
    !busy &&
    !reading &&
    !!(draft.trim() || files.length || quote) &&
    (room.kind !== 'direct' ||
      (!!from && room.reception?.mode !== 'pause' && room.reception?.state !== 'closed'))
  const lastMessageId = room.messages.at(-1)?.id
  const lastActivity = room.activity?.at(-1)
  useLayoutEffect(() => {
    if (stream.current && pinnedToBottom.current) stream.current.scrollTop = stream.current.scrollHeight
  }, [lastMessageId, lastActivity?.id, lastActivity?.status, files.length, quote, draft])
  useLayoutEffect(() => {
    if (!editor.current) return
    editor.current.style.height = 'auto'
    editor.current.style.height = `${editor.current.scrollHeight}px`
  }, [draft])
  useEffect(() => {
    if (sending || !running) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const watch = async () => {
      try {
        await store.refreshCurrent()
      } catch {}
      if (active) timer = setTimeout(() => void watch(), 1400)
    }
    timer = setTimeout(() => void watch(), 1000)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [store, sending, running])

  async function addFiles(selected: FileList | File[]) {
    if (!canEdit || reading || !selected.length) return
    setReading(true)
    setError('')
    try {
      const next = Array.from(selected)
      if (files.length + next.length > 6) throw new Error('单条消息最多添加 6 个文本附件')
      if (next.some((file) => file.size > 512_000)) throw new Error('单个文本附件最多 512 KB')
      if ([...next, ...files].reduce((sum, file) => sum + file.size, 0) > 1_500_000)
        throw new Error('单条消息的文本附件总计最多 1.5 MB')
      const decoded = await Promise.all(
        next.map(async (file) => {
          if (file.name.length > 240) throw new Error('附件文件名最多 240 字符')
          let content: string
          try {
            content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
          } catch {
            throw new Error(`无法读取「${file.name}」，请使用 UTF-8 文本文件`)
          }
          if (!content.trim() || content.includes('\0')) throw new Error(`「${file.name}」没有可读取的文本`)
          return { name: file.name, size: file.size, content }
        }),
      )
      setFiles((current) => [...current, ...decoded])
      editor.current?.focus()
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setReading(false)
    }
  }

  function send() {
    if (!canSend) return
    const content = draft.trim()
    pinnedToBottom.current = true
    setDraft('')
    setFiles([])
    setQuote(null)
    setError('')
    void store
      .send(content, targetId || null, files, quote, room.kind === 'direct' ? from : undefined)
      .catch((reason) => {
        setDraft((current) => current || content)
        setFiles(files)
        setQuote(quote)
        setError(errorText(reason))
      })
  }

  function reference(id: number, message: Message) {
    setQuote({ id, author: message.author, excerpt: message.body.slice(0, 160) })
    setError('')
    editor.current?.focus()
  }

  const [older, setOlder] = useState<{ messages: Message[]; activity: Activity[]; more: boolean }>()
  const [loadingOlder, setLoadingOlder] = useState(false)
  const previousHeight = useRef(0)
  useLayoutEffect(() => {
    if (previousHeight.current && stream.current) {
      stream.current.scrollTop += stream.current.scrollHeight - previousHeight.current
      previousHeight.current = 0
    }
  }, [older])
  // A new reply shifts the server's most recent page. Retain the displaced
  // messages at the boundary when the reader has opened previous pages.
  const first = Number(room.messages[0]?.id)
  const messages = older
    ? [...older.messages.filter((item) => Number(item.id) < first), ...room.messages]
    : room.messages
  const recentActivity = room.activity ?? []
  const activity = older
    ? [...older.activity.filter((item) => item.id < (recentActivity[0]?.id ?? Infinity)), ...recentActivity]
    : recentActivity
  const firstId = room.messages[0]?.id
  useEffect(() => {
    if (!older || typeof firstId !== 'number') return
    setOlder({ messages: messages.filter((item) => typeof item.id === 'number'), activity, more: older.more })
  }, [firstId])
  async function loadEarlier() {
    if (loadingOlder || !messages.length) return
    setLoadingOlder(true)
    try {
      const page = await request<Room>(roomPath(room.id) + '?before=' + messages[0]!.id)
      const seen = new Set(activity.map((item) => item.id))
      previousHeight.current = stream.current?.scrollHeight ?? 0
      setOlder({
        messages: [...page.messages, ...messages.filter((item) => typeof item.id === 'number')],
        activity: [...(page.activity ?? []).filter((item) => !seen.has(item.id)), ...activity],
        more: !!page.hasEarlier,
      })
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setLoadingOlder(false)
    }
  }
  const empty = !messages.length
  const reportsByTurn = new Map<string, Message[]>()
  const activityByTurn = new Map<string, Activity[]>()
  for (const message of messages) {
    if (message.turn_id && message.bot_id && !message.is_error) {
      const reports = reportsByTurn.get(message.turn_id) ?? []
      reports.push(message)
      reportsByTurn.set(message.turn_id, reports)
    }
  }
  for (const item of activity) {
    const entries = activityByTurn.get(item.turn_id) ?? []
    entries.push(item)
    activityByTurn.set(item.turn_id, entries)
  }
  return (
    <div className="ab-account-conversation" data-conversation-content="" data-empty={empty || undefined}>
      {empty ? (
        <div className="ab-account-empty">
          {hero}
          <strong>{roomTitle(room)}</strong>
          {room.kind === 'group' && <small>{room.bots.map((bot) => bot.name).join(' · ')}</small>}
        </div>
      ) : (
        <div
          className="ab-peer-chat-scroll ab-account-history"
          ref={stream}
          aria-label="对话记录"
          onScroll={({ currentTarget: node }) => {
            pinnedToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 60
          }}
        >
          <div className="ab-peer-chat-stream">
            {(older?.more ?? room.hasEarlier) && (
              <button
                type="button"
                className="ab-load-older"
                disabled={loadingOlder}
                onClick={() => void loadEarlier()}
              >
                {loadingOlder ? '正在加载…' : '加载更早的消息'}
              </button>
            )}
            {messages.map((message) => {
              const replyId =
                message.bot_id && !message.is_error && typeof message.id === 'number' ? message.id : undefined
              const turnId = !message.bot_id ? message.turn_id : undefined
              return (
                <div key={message.id} className="ab-account-message-row">
                  <div className="ab-peer-msg-col ab-account-turn" data-own={!message.bot_id || undefined}>
                    {message.bot_id && (
                      <small className="ab-peer-msg-sender">
                        {message.author}
                        {message.responseKind && ' · ' + responseLabels[message.responseKind]}
                      </small>
                    )}
                    {message.quote && (
                      <blockquote className="ab-account-quoted">
                        <Icon path={quoteIcon} size={14} />
                        <span>
                          {message.quote.author} · {message.quote.excerpt}
                        </span>
                      </blockquote>
                    )}
                    {!!message.attachments?.length && (
                      <ul className="ab-account-chips" aria-label="消息附件">
                        {message.attachments.map((file, index) => (
                          <li key={index} title={file.name}>
                            <a href={`/api${roomPath(room.id)}/messages/${message.id}/attachments/${index}`}>
                              <Icon name="file" size={15} />
                              <span>{file.name}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                    {replyId !== undefined ? (
                      <div
                        className="ab-peer-msg-bubble ab-peer-msg-prose ab-account-message ab-account-report"
                        dangerouslySetInnerHTML={{ __html: renderChatMarkdown(message.body) }}
                      />
                    ) : (
                      message.body && (
                        <div
                          className="ab-peer-msg-bubble ab-peer-msg-prose ab-account-message"
                          data-error={!!message.is_error || undefined}
                          dangerouslySetInnerHTML={{ __html: renderLinkedText(message.body) }}
                        />
                      )
                    )}
                    {replyId !== undefined && (
                      <MessageActions
                        roomId={room.id}
                        message={message}
                        onQuote={() => reference(replyId, message)}
                      />
                    )}
                  </div>
                  {turnId && (
                    <ActivityList
                      entries={activityByTurn.get(turnId) ?? []}
                      reports={reportsByTurn.get(turnId) ?? []}
                      roomId={room.id}
                      running={running && room.turn?.id === turnId}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
      <form
        className="ab-account-composer"
        data-dragging={dragging || undefined}
        onSubmit={(event) => {
          event.preventDefault()
          send()
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          event.dataTransfer.dropEffect = canEdit && !reading ? 'copy' : 'none'
          if (canEdit && !reading) setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={(event) => {
          setDragging(false)
          if (!event.dataTransfer.files.length) return
          event.preventDefault()
          void addFiles(event.dataTransfer.files)
        }}
      >
        {room.kind === 'direct' && room.reception && (
          <Delivery room={room} store={store} r={room.reception} from={from} setFrom={setFrom} />
        )}
        {(quote || files.length > 0) && (
          <ul className="ab-account-chips ab-account-draft-chips" aria-label="引用与附件">
            {quote && (
              <li title={quote.excerpt}>
                <Icon path={quoteIcon} size={15} />
                <span>
                  {quote.author} · {quote.excerpt}
                </span>
                <button type="button" aria-label="移除引用" onClick={() => setQuote(null)}>
                  <Icon name="close" size={13} />
                </button>
              </li>
            )}
            {files.map((file, index) => (
              <li key={index} title={file.name}>
                <Icon name="file" size={15} />
                <span>{file.name}</span>
                <button
                  type="button"
                  aria-label={`移除附件 ${file.name}`}
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                >
                  <Icon name="close" size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={editor}
          aria-label="消息"
          placeholder="输入消息…"
          rows={1}
          maxLength={6000}
          value={draft}
          disabled={!canEdit}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onPaste={(event) => {
            if (!event.clipboardData.files.length) return
            event.preventDefault()
            void addFiles(event.clipboardData.files)
          }}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              event.keyCode !== 229
            ) {
              event.preventDefault()
              send()
            }
          }}
        />
        <div className="ab-account-composer-row">
          <input
            ref={picker}
            type="file"
            aria-label="选择文本附件"
            accept={`text/*,${textFileTypes}`}
            hidden
            multiple
            onChange={(event) => {
              if (event.currentTarget.files) void addFiles(event.currentTarget.files)
              event.currentTarget.value = ''
            }}
          />
          <button
            type="button"
            className="ab-account-attach"
            aria-label="添加附件"
            title="添加文本附件"
            disabled={!canEdit || reading}
            onClick={() => picker.current?.click()}
          >
            <Icon name="plus" size={17} />
          </button>
          {room.kind === 'group' && (
            <select
              aria-label="回复对象"
              value={targetId}
              onChange={(event) => setTarget(event.currentTarget.value)}
            >
              <option value="">所有可用 Bot</option>
              {active.map((bot) => (
                <option key={bot.id} value={bot.id}>
                  {'@'}
                  {bot.name}
                </option>
              ))}
            </select>
          )}
          <span role="status">
            {error ||
              (!active.length
                ? 'Bot 已停用'
                : opening
                  ? '正在切换…'
                  : reading
                    ? '正在读取附件…'
                    : room.turn?.state === 'paused'
                      ? '已暂停 · 可继续或发送新问题'
                      : room.turn?.state === 'interrupted'
                        ? '上一轮回复中断'
                        : '')}
          </span>
          {room.kind === 'personal' && running && (
            <button type="button" className="av-control" onClick={() => void store.control('pause')}>
              暂停
            </button>
          )}
          {room.kind === 'personal' &&
            room.turn &&
            ['paused', 'interrupted', 'failed'].includes(room.turn.state) && (
              <button className="av-control" type="button" onClick={() => void store.control('resume')}>
                {room.turn.state === 'failed' ? '重试任务' : '继续任务'}
              </button>
            )}
          {running ? (
            <button
              type="button"
              className="ab-icon-button ab-account-send"
              aria-label="停止"
              title="停止"
              onClick={() => void store.cancel()}
            >
              <span className="ab-account-stop-mark" aria-hidden="true" />
            </button>
          ) : (
            <button
              className="ab-icon-button ab-account-send"
              aria-label="发送"
              title="发送"
              type="submit"
              disabled={!canSend}
            >
              <Icon name="arrow" size={18} />
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

function MessageActions({ roomId, message, onQuote }: { roomId: string; message: Message; onQuote(): void }) {
  const [copied, setCopied] = useState('')
  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => setCopied(''), 2200)
      return () => clearTimeout(timer)
    }
  }, [copied])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.body)
      setCopied('已复制')
    } catch {
      setCopied('复制失败')
    }
  }
  return (
    <div className="ab-account-message-actions">
      <button type="button" aria-label="复制" title="复制答复" onClick={() => void copy()}>
        <Icon name="copy" size={15} />
        复制
      </button>
      <button type="button" aria-label="引用" title="引用到输入框" onClick={onQuote}>
        <Icon path={quoteIcon} size={15} />
        引用
      </button>
      <button
        type="button"
        title="在右侧阅读完整答复"
        aria-label="预览答复"
        data-preview-report={`/api${roomPath(roomId)}/reports/${message.id}.html`}
      >
        <Icon name="sidebar" size={15} />
      </button>
      {copied && <span role="status">{copied}</span>}
    </div>
  )
}

function ActivityList({
  entries,
  reports,
  roomId,
  running,
}: {
  entries: Activity[]
  reports: Message[]
  roomId: string
  running: boolean
}) {
  if (!entries.length && !reports.length && !running) return null
  const statusLabel = { running: '进行中', done: '已完成', failed: '失败', interrupted: '已中断' }
  const steps = entries.length ? `${entries.length} 个步骤` : ''
  const current = entries.filter((item) => item.status === 'running').at(-1)
  const interrupted = entries.some((item) => item.status === 'interrupted') && !reports.length
  const bots = new Set(entries.map((item) => item.bot))
  return (
    <details className="ab-account-activity" aria-label="任务进度">
      <summary>
        <Icon
          name={running ? 'clock' : interrupted ? 'close' : reports.length ? 'checkMark' : 'dispatch'}
          size={16}
        />
        <span className="ab-account-activity-label">
          {running
            ? (current?.label ?? '任务进行中')
            : interrupted
              ? '任务已中断'
              : entries.length
                ? '任务步骤'
                : '任务产物'}
        </span>
        {steps && <span className="ab-account-activity-state">{steps}</span>}
        <Icon name="chevronDown" size={15} />
      </summary>
      {!!entries.length && (
        <ol>
          {entries.map((item) => (
            <li key={item.id} data-status={item.status}>
              <Icon
                name={
                  item.status === 'running'
                    ? 'clock'
                    : item.status === 'failed' || item.status === 'interrupted'
                      ? 'close'
                      : 'checkMark'
                }
                size={15}
              />
              <span className="ab-account-activity-step">
                <span>
                  {item.label}
                  {bots.size > 1 && ` · ${item.bot}`}
                </span>
                {item.detail && <small title={item.detail}>{item.detail}</small>}
              </span>
              <span className="ab-account-activity-state">
                {statusLabel[item.status]}
                {item.finished_at !== null &&
                  ` · ${((item.finished_at - item.started_at) / 1000).toFixed(1)} 秒`}
              </span>
            </li>
          ))}
        </ol>
      )}
      {!!reports.length && (
        <ul className="ab-account-activity-reports">
          {reports.map((report) => (
            <li key={report.id}>
              <a
                href={`/api${roomPath(roomId)}/reports/${report.id}.html`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="file" size={15} />
                查看 HTML 产物{reports.length > 1 && ` · ${report.author}`}
              </a>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

interface Skill {
  name: string
  content: string
  enabled: boolean
  shared: boolean
}
interface Capabilities {
  id: string
  name: string
  description: string
  persona: string
  revision: number
  skills: Skill[]
}
const botSettingTabs = [
  { id: 'bot', label: 'Bot 指令' },
  { id: 'skills', label: '已配置 Skill' },
  { id: 'reception', label: '通讯录应答' },
] as const
type BotSettingTab = (typeof botSettingTabs)[number]['id']

function CapabilityForm({
  config,
  saved,
  tab,
  setTab,
  store,
}: {
  store: AccountWorkspace
  config: Capabilities
  saved(next: Capabilities): void
  tab: BotSettingTab
  setTab(tab: BotSettingTab): void
}) {
  const [persona, setPersona] = useState(config.persona)
  const [skills, setSkills] = useState(config.skills)
  const changeSkill = (i: number, field: Partial<Skill>) =>
    setSkills((items) => items.map((item, index) => (i === index ? { ...item, ...field } : item)))
  const { busy, error, submit } = useForm(async () => {
    const result = await request<Capabilities>(
      '/bots/' + encodeURIComponent(config.id) + '/capabilities',
      'PUT',
      { revision: config.revision, persona, skills },
    )
    saved(result)
  })
  const tabs = (
    <nav className="ab-account-tabs" aria-label="Bot 配置分类">
      {botSettingTabs.map((item) => (
        <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>
          {item.label}
        </button>
      ))}
    </nav>
  )
  if (tab === 'reception')
    return (
      <>
        {tabs}
        <ReceptionSettings id={config.id} store={store} />
      </>
    )
  return (
    <form className="ab-account-form" onSubmit={submit}>
      {tabs}
      {tab === 'bot' && (
        <>
          {config.description && <p>{config.description}</p>}
          <label>
            Bot 指令
            <textarea
              maxLength={6000}
              rows={8}
              value={persona}
              onChange={(event) => setPersona(event.currentTarget.value)}
            />
          </label>
        </>
      )}
      {tab === 'skills' && (
        <>
          {skills.map((skill, i) => (
            <fieldset key={i}>
              <label>
                技能名称
                <input
                  required
                  maxLength={60}
                  value={skill.name}
                  onChange={(e) => changeSkill(i, { name: e.currentTarget.value })}
                />
              </label>
              <label>
                技能正文
                <textarea
                  required
                  maxLength={8000}
                  rows={4}
                  value={skill.content}
                  onChange={(e) => changeSkill(i, { content: e.currentTarget.value })}
                />
              </label>
              <label className="ab-account-check">
                <input
                  type="checkbox"
                  checked={skill.enabled}
                  onChange={(e) => changeSkill(i, { enabled: e.currentTarget.checked })}
                />
                启用
              </label>
              <label className="ab-account-check">
                <input
                  type="checkbox"
                  checked={skill.shared}
                  onChange={(e) => changeSkill(i, { shared: e.currentTarget.checked })}
                />
                允许在群聊中使用（私聊请在「通讯录应答」单独授权）
              </label>
              <button
                type="button"
                onClick={() => setSkills((items) => items.filter((_, index) => index !== i))}
              >
                移除技能
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            disabled={skills.length >= 12}
            onClick={() =>
              setSkills((items) => [...items, { name: '', content: '', enabled: true, shared: false }])
            }
          >
            添加 Skill
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        保存设置
      </button>
    </form>
  )
}

type AdminBot = Bot & { persona: string }
interface Directory {
  accounts: Identity[]
  bots: AdminBot[]
}

function AdminEditor({
  bot,
  accounts,
  close,
  apply,
}: {
  bot: AdminBot | null
  accounts: Identity[]
  close(): void
  apply(): Promise<void>
}) {
  const { busy, error, submit } = useForm(async (data) => {
    const metadata = {
      name: data.get('name'),
      description: data.get('description'),
      persona: data.get('persona'),
      enabled: data.has('enabled'),
    }
    if (bot) await request('/admin/bots/' + encodeURIComponent(bot.id), 'PATCH', metadata)
    else await request('/admin/bots', 'POST', { ...metadata, owner: data.get('owner') })
    await apply()
  })
  return (
    <form className="ab-account-form" onSubmit={submit}>
      <h3>{bot ? '编辑 Bot' : '新建 Bot'}</h3>
      {bot ? (
        <p>所属账号：{bot.owner}</p>
      ) : (
        <label>
          所属账号
          <select name="owner">
            {accounts.map((account) => (
              <option key={account.username}>{account.username}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Bot 名称
        <input name="name" defaultValue={bot?.name} required maxLength={48} />
      </label>
      <label>
        简介
        <textarea name="description" defaultValue={bot?.description} maxLength={300} rows={2} />
      </label>
      <label>
        Bot 指令
        <textarea name="persona" defaultValue={bot?.persona} maxLength={6000} rows={4} />
      </label>
      <label className="ab-account-check">
        <input type="checkbox" name="enabled" defaultChecked={bot?.enabled ?? true} />
        启用
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="ab-account-actions">
        <button type="button" onClick={close}>
          返回
        </button>
        <button type="submit" disabled={busy}>
          {bot ? '保存' : '创建 Bot'}
        </button>
      </div>
    </form>
  )
}

export function AccountAdminSettings({ store }: { store: AccountWorkspace }) {
  const [directory, setDirectory] = useState<Directory>()
  const [editing, setEditing] = useState<AdminBot | null | undefined>()
  const [deleting, setDeleting] = useState<AdminBot>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    void request<Directory>('/admin/bots').then(
      (data) => {
        if (live) setDirectory(data)
      },
      (reason) => {
        if (live) setError(errorText(reason))
      },
    )
    return () => {
      live = false
    }
  }, [])
  async function refresh() {
    setDirectory(await request<Directory>('/admin/bots'))
    await Promise.all([store.refreshWorkspace(), store.refreshCurrent()])
    setEditing(undefined)
    setDeleting(undefined)
  }
  async function mutate(bot: AdminBot, method: 'PATCH' | 'DELETE') {
    setBusy(true)
    setError('')
    try {
      await request(
        '/admin/bots/' + encodeURIComponent(bot.id),
        method,
        method === 'PATCH' ? { enabled: !bot.enabled } : undefined,
      )
      await refresh()
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }
  if (!directory) return <p role="status">{error || '正在加载 Bot…'}</p>
  if (editing !== undefined)
    return (
      <AdminEditor
        bot={editing}
        accounts={directory.accounts}
        close={() => setEditing(undefined)}
        apply={refresh}
      />
    )
  return (
    <div className="ab-account-form">
      <button type="button" onClick={() => setEditing(null)}>
        新建 Bot
      </button>
      {error && <p role="alert">{error}</p>}
      {directory.bots.map((bot) => (
        <div className="ab-account-admin-row" key={bot.id}>
          <span>
            <strong>{bot.name}</strong>
            <small>
              {bot.owner} · {bot.enabled ? '已启用' : '已停用'}
            </small>
          </span>
          <div className="ab-account-actions">
            <button type="button" disabled={busy} onClick={() => setEditing(bot)}>
              编辑
            </button>
            <button type="button" disabled={busy} onClick={() => void mutate(bot, 'PATCH')}>
              {bot.enabled ? '停用' : '启用'}
            </button>
            {deleting?.id === bot.id ? (
              <>
                <button type="button" disabled={busy} onClick={() => void mutate(bot, 'DELETE')}>
                  确认删除
                </button>
                <button type="button" disabled={busy} onClick={() => setDeleting(undefined)}>
                  取消
                </button>
              </>
            ) : (
              <button type="button" disabled={busy} onClick={() => setDeleting(bot)}>
                删除
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

export function AccountBotSettings({ store }: { store: AccountWorkspace }) {
  const { workspace, room, selectedBot, receptionSettings } = useAccountWorkspace(store)
  const [selected, setSelected] = useState(selectedBot)
  const [config, setConfig] = useState<Capabilities>()
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<BotSettingTab>(receptionSettings ? 'reception' : 'bot')
  useEffect(() => {
    if (receptionSettings) {
      setSelected(selectedBot)
      setTab('reception')
    }
  }, [selectedBot, receptionSettings])
  const own = workspace?.ownBots ?? []
  const current =
    own.find((bot) => bot.id === selected) ?? own.find((bot) => bot.id === room?.bots[0]?.id) ?? own[0]
  const currentId = current?.id
  useEffect(() => {
    if (!currentId) return
    let live = true
    setNotice('')
    void request<Capabilities>('/bots/' + encodeURIComponent(currentId) + '/capabilities').then(
      (data) => {
        if (live) setConfig(data)
      },
      (reason) => {
        if (live) setNotice(errorText(reason))
      },
    )
    return () => {
      live = false
    }
  }, [currentId])

  if (!workspace) return null
  return (
    <div className="ab-account-form">
      {current ? (
        <label>
          当前 Bot
          <select value={current.id} onChange={(event) => setSelected(event.currentTarget.value)}>
            {own.map((bot) => (
              <option value={bot.id} key={bot.id}>
                {bot.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>管理员尚未分配 Bot。</p>
      )}
      {notice && <p role="status">{notice}</p>}
      {current && config?.id === current.id && (
        <CapabilityForm
          store={store}
          key={config.id + ':' + config.revision}
          tab={tab}
          setTab={setTab}
          config={config}
          saved={(next) => {
            setConfig(next)
            setNotice('设置已保存')
          }}
        />
      )}
    </div>
  )
}
