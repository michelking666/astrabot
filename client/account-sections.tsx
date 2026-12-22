import { useCallback, useEffect, useRef, useState } from 'react'
import { request, useAccountWorkspace, type AccountWorkspace } from './account-workspace.tsx'
import { Icon } from './icons.tsx'

type Scope = 'personal' | 'team'
interface DriveReport {
  id: number
  chat_id: string
  title: string
  created_at: number
  shared_id: string | null
}
interface DriveFile {
  id: string
  name: string
  size: number
  created_at: number
  bot_name: string
  is_report: number
  canDelete: boolean
}
interface DriveListing {
  files: DriveFile[]
  reports: DriveReport[]
  next: number | null
  used: number
  quota: number
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const sizeLabel = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : bytes >= 1024
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${bytes} B`

export function AccountDrive({ store }: { store: AccountWorkspace }) {
  const { workspace } = useAccountWorkspace(store)
  const [scope, setScope] = useState<Scope>('personal')
  const [selected, setSelected] = useState('')
  const bots = workspace?.ownBots ?? []
  const botId = bots.find((bot) => bot.id === selected)?.id ?? bots[0]?.id ?? ''
  return (
    <section className="ab-account-drive" aria-label="文件共享">
      <div className="ab-account-drive-toolbar">
        <nav aria-label="云盘类型">
          <button type="button" aria-pressed={scope === 'personal'} onClick={() => setScope('personal')}>
            个人云盘
          </button>
          <button type="button" aria-pressed={scope === 'team'} onClick={() => setScope('team')}>
            团队云盘
          </button>
        </nav>
        {bots.length > 1 ? (
          <select
            aria-label="归属 Bot"
            value={botId}
            onChange={(event) => setSelected(event.currentTarget.value)}
          >
            {bots.map((bot) => (
              <option key={bot.id} value={bot.id}>
                {bot.name}
              </option>
            ))}
          </select>
        ) : (
          scope === 'personal' && bots[0] && <span>{bots[0].name}</span>
        )}
      </div>
      {scope === 'personal' && !botId ? (
        <p>当前账号还没有 Bot。</p>
      ) : (
        <DriveFiles key={`${scope}:${botId}`} scope={scope} botId={botId} />
      )}
    </section>
  )
}

function DriveFiles({ scope, botId }: { scope: Scope; botId: string }) {
  const [listing, setListing] = useState<DriveListing>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const load = useCallback(
    (before?: number, signal?: AbortSignal) => {
      const query = new URLSearchParams({ scope, botId })
      if (before) query.set('before', String(before))
      return request<DriveListing>('/drive?' + query, 'GET', undefined, signal)
    },
    [scope, botId],
  )
  useEffect(() => {
    const controller = new AbortController()
    void load(undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setListing(result)
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(String(reason.message ?? reason))
      })
    return () => controller.abort()
  }, [load])

  async function act(operation: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await operation()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  const upload = (file: File) =>
    act(async () => {
      if (file.size > 2 * 1024 * 1024) throw new Error('单个文件最多 2 MB')
      const query = new URLSearchParams({ scope, botId, name: file.name })
      const response = await fetch('/api/drive/files?' + query, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      })
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? '上传失败')
      setListing(await load())
      setNotice('上传成功')
    })

  const share = (report: DriveReport) =>
    act(async () => {
      await request('/drive/reports', 'POST', { chatId: report.chat_id, messageId: report.id })
      setListing(await load())
      setNotice('已分享到团队云盘')
    })

  const remove = (file: DriveFile) => {
    if (!window.confirm(`删除「${file.name}」？`)) return
    void act(async () => {
      await request('/drive/files/' + file.id, 'DELETE')
      setListing(await load())
      setNotice('已删除文件')
    })
  }

  return (
    <>
      <div className="ab-account-drive-toolbar">
        <span>
          {listing
            ? `已用 ${sizeLabel(listing.used)} / ${sizeLabel(listing.quota)}`
            : !error
              ? '正在加载…'
              : ''}
        </span>
        <input
          type="file"
          aria-label="选择上传文件"
          hidden
          ref={picker}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void upload(file)
          }}
        />
        <button
          className="ab-account-drive-primary"
          type="button"
          disabled={!botId || busy}
          onClick={() => picker.current?.click()}
        >
          <Icon name="upload" size={16} />
          上传文件
        </button>
      </div>
      {error && (
        <p className="ab-account-drive-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {scope === 'personal' && listing && (
        <section className="ab-account-drive-group" aria-label="Bot 产物">
          <h2>Bot 产物</h2>
          {listing.reports.length ? (
            <ul>
              {listing.reports.map((report) => (
                <li key={report.id}>
                  <div className="ab-account-drive-file-name">
                    <Icon name="file" size={17} />
                    <div>
                      <a
                        href={`/api/chats/${report.chat_id}/reports/${report.id}.html`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {report.title}
                      </a>
                      <small>{dateFormat.format(report.created_at)} · HTML</small>
                    </div>
                  </div>
                  {report.shared_id ? (
                    <span className="ab-account-drive-secondary">已分享到团队</span>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => void share(report)}>
                      分享到团队
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>生成的 HTML 产物会出现在这里。</p>
          )}
          {listing.next !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  const page = await load(listing.next!)
                  setListing({ ...page, reports: [...listing.reports, ...page.reports] })
                })
              }
            >
              加载更多
            </button>
          )}
        </section>
      )}
      {listing && (
        <section className="ab-account-drive-group" aria-label={scope === 'team' ? '团队文件' : '上传的文件'}>
          <h2>{scope === 'team' ? '团队文件' : '上传的文件'}</h2>
          {listing.files.length ? (
            <ul>
              {listing.files.map((file) => (
                <li key={file.id}>
                  <div className="ab-account-drive-file-name">
                    <Icon name="file" size={17} />
                    <div>
                      <a
                        href={'/api/drive/files/' + file.id + (file.is_report ? '?preview=1' : '')}
                        target={file.is_report ? '_blank' : undefined}
                        rel={file.is_report ? 'noopener noreferrer' : undefined}
                      >
                        {file.name}
                      </a>
                      <small>
                        {scope === 'team' && `${file.bot_name} · `}
                        {sizeLabel(file.size)} · {dateFormat.format(file.created_at)}
                      </small>
                    </div>
                  </div>
                  <div className="ab-account-drive-actions">
                    <a href={'/api/drive/files/' + file.id} aria-label={`下载 ${file.name}`}>
                      <Icon name="download" size={16} />
                      下载
                    </a>
                    {file.canDelete && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => remove(file)}
                        aria-label={`删除 ${file.name}`}
                      >
                        删除
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p>{scope === 'team' ? '团队云盘还没有共享文件。' : '还没有上传文件。'}</p>
          )}
        </section>
      )}
    </>
  )
}
