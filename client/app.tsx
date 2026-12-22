import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Sparkles,
  PanelLeft,
  MessagesSquare,
  BookOpen,
  FolderOpen,
  Settings,
  Users,
  LogOut,
  Search,
  X,
} from 'lucide-react'
import {
  AccountAdminSettings,
  AccountBotSettings,
  AccountConversation,
  AccountNavigation,
  canManageBots,
  ConversationHeading,
  createAccountWorkspace,
  useAccountWorkspace,
  type AccountWorkspace,
} from './account-workspace.tsx'
import { AccountSkillLibrary } from './account-libraries.tsx'
import { AccountDrive } from './account-sections.tsx'
import { AccountPreview } from './account-preview.tsx'
import { ACCOUNT_PREVIEW_CSS } from './account-preview-styles.ts'
import { ACCOUNT_WORKSPACE_CSS } from './account-workspace-styles.ts'
import './app.css'

const pages = [
  ['chat', '对话', MessagesSquare],
  ['files', '文件共享', FolderOpen],
  ['skills', 'Skill 库', BookOpen],
  ['bot-settings', '我的 Bot 设置', Settings],
  ['admin', 'Bot 管理', Users],
] as const
type Page = (typeof pages)[number][0]

function SearchRooms({ store, close }: { store: AccountWorkspace; close(): void }) {
  const [term, setTerm] = useState('')
  const [hits, setHits] = useState<Awaited<ReturnType<AccountWorkspace['search']>>>([])
  const [message, setMessage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setHits([])
    setMessage('')
    if (!term.trim()) return
    const timer = setTimeout(
      () =>
        void store
          .search(term.trim(), controller.signal)
          .then((items) => {
            if (!controller.signal.aborted) {
              setHits(items)
              if (!items.length) setMessage('没有匹配的会话')
            }
          })
          .catch(() => {
            if (!controller.signal.aborted) setMessage('搜索失败，请重试')
          }),
      180,
    )
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [term, store])
  return (
    <div className="results">
      <div className="row">
        <input
          autoFocus
          placeholder="搜索会话"
          aria-label="搜索会话"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close()
          }}
        />
        <button onClick={close} aria-label="关闭搜索">
          <X size={16} />
        </button>
      </div>
      {message}
      {hits.map((hit) => (
        <button
          key={hit.sessionId}
          onClick={() => {
            void store.open(hit.sessionId)
            close()
          }}
        >
          <strong>{hit.title}</strong>
          <small>{hit.snippet}</small>
        </button>
      ))}
    </div>
  )
}

function App() {
  const [page, setPage] = useState<Page>('chat')
  const [error, notify] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [search, setSearch] = useState(false)
  const go = (page: Page = 'chat') => {
    setPage(page)
    setDrawer(false)
    setSearch(false)
  }
  const [store] = useState(() => createAccountWorkspace(go, notify))
  const { workspace } = useAccountWorkspace(store)
  useEffect(() => {
    void store.start()
  }, [store])
  useEffect(() => {
    if (error) {
      const t = setTimeout(() => notify(''), 4500)
      return () => clearTimeout(t)
    }
  }, [error])
  const welcome = (
    <span className="badge">
      <Sparkles size={32} strokeWidth={1.6} />
    </span>
  )
  const title = pages.find(([key]) => key === page)?.[1]
  if (!workspace)
    return (
      <div className="welcome">
        <AccountConversation active hero={welcome} store={store} />
      </div>
    )
  const admin = canManageBots(workspace.user)
  return (
    <div className="layout" data-drawer={drawer}>
      {drawer && <button className="shade" onClick={() => setDrawer(false)} aria-label="关闭侧栏" />}
      <aside className="ab-sidebar" data-astrabot="">
        <div className="brand">
          <Sparkles size={21} />
          astrabot
        </div>
        <nav className="tools">
          <button onClick={() => setSearch(!search)} aria-pressed={search}>
            <Search size={17} />
            搜索
          </button>
          {pages.map(([id, label, Icon]) =>
            id === 'admin' && !admin ? null : (
              <button key={id} onClick={() => go(id)} aria-current={id === page ? 'page' : undefined}>
                <Icon size={17} />
                {label}
              </button>
            ),
          )}
        </nav>
        <div className="rooms">
          {search ? (
            <SearchRooms store={store} close={() => setSearch(false)} />
          ) : (
            <AccountNavigation store={store} active={page === 'chat'} drawerDone={() => setDrawer(false)} />
          )}
        </div>
        <div className="identity">
          <span>{workspace.user.username.slice(0, 1).toUpperCase()}</span>
          <strong>{workspace.user.username}</strong>
          <button title="退出登录" aria-label="退出登录" onClick={() => void store.logout()}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <main className="ab-shell" data-astrabot="">
        <div className="ab-stream">
          <header className="bar">
            <button className="open" onClick={() => setDrawer(!drawer)} aria-label="菜单">
              <PanelLeft size={19} />
            </button>
            {page === 'chat' ? <ConversationHeading store={store} /> : <strong>{title}</strong>}
          </header>
          {page === 'chat' ? (
            <AccountConversation store={store} hero={welcome} active />
          ) : (
            <section className="settings" key={page}>
              {page === 'files' && <AccountDrive store={store} />}
              {page === 'skills' && <AccountSkillLibrary store={store} />}
              {page === 'bot-settings' && (
                <div className="ab-account-page">
                  <AccountBotSettings store={store} />
                </div>
              )}
              {page === 'admin' && admin && (
                <div className="ab-account-page">
                  <AccountAdminSettings store={store} />
                </div>
              )}
            </section>
          )}
        </div>
        <AccountPreview store={store} />
      </main>
      {error && (
        <div className="notice" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
const customStyle = document.createElement('style')
customStyle.textContent = ACCOUNT_WORKSPACE_CSS + ACCOUNT_PREVIEW_CSS
document.head.append(customStyle)
createRoot(document.getElementById('root')!).render(<App />)
