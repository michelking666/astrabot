import { useEffect, useState, type FormEvent } from 'react'
import { request, useAccountWorkspace, type AccountWorkspace } from './account-workspace.tsx'

type Scope = 'personal' | 'team'
interface LibrarySkill {
  id: string
  owner: string
  scope: Scope
  name: string
  content: string
  revision: number
}
const message = (error: unknown) => (error instanceof Error ? error.message : '操作失败')
const skillPath = (id: string) => '/library/skills/' + encodeURIComponent(id)

export function AccountSkillLibrary({ store }: { store: AccountWorkspace }) {
  const { workspace } = useAccountWorkspace(store)
  const [scope, setScope] = useState<Scope>('personal')
  const [selected, setSelected] = useState('')
  const bots = workspace?.ownBots ?? []
  const botId = bots.find((bot) => bot.id === selected)?.id ?? bots[0]?.id ?? ''
  return (
    <section className="ab-account-page" aria-label="Skill 库">
      <div className="ab-account-drive-toolbar">
        <nav className="ab-account-tabs" aria-label="Skill 库分类">
          <button type="button" aria-pressed={scope === 'personal'} onClick={() => setScope('personal')}>
            个人 Skill
          </button>
          <button type="button" aria-pressed={scope === 'team'} onClick={() => setScope('team')}>
            团队 Skill
          </button>
        </nav>
        {bots.length > 0 && (
          <label className="ab-account-inline-label">
            安装到{' '}
            <select
              aria-label="安装 Skill 到 Bot"
              value={botId}
              onChange={(event) => setSelected(event.currentTarget.value)}
            >
              {bots.map((bot) => (
                <option key={bot.id} value={bot.id}>
                  {bot.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {workspace && <SkillEntries key={scope} scope={scope} botId={botId} username={workspace.user.username} />}
    </section>
  )
}

function SkillEntries({ scope, botId, username }: { scope: Scope; botId: string; username: string }) {
  const [items, setItems] = useState<LibrarySkill[]>()
  const [editor, setEditor] = useState<LibrarySkill | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const path = '/library/skills?scope=' + scope
  useEffect(() => {
    const controller = new AbortController()
    void request<LibrarySkill[]>(path, 'GET', undefined, controller.signal).then(setItems, (reason) => {
      if (!controller.signal.aborted) setError(message(reason))
    })
    return () => controller.abort()
  }, [path])

  async function act(action: () => Promise<unknown>, result: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setItems(await request<LibrarySkill[]>(path))
      setEditor(undefined)
      setNotice(result)
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusy(false)
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const body = { name: fields.get('name'), content: fields.get('content'), revision: editor?.revision }
    void act(
      () => (editor ? request(skillPath(editor.id), 'PATCH', body) : request('/library/skills', 'POST', body)),
      'Skill 已保存',
    )
  }

  return (
    <div className="ab-account-form">
      {scope === 'personal' && editor === undefined && (
        <div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError('')
              setNotice('')
              setEditor(null)
            }}
          >
            新建 Skill
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {editor !== undefined ? (
        <form className="ab-account-form" onSubmit={save}>
          <label>
            Skill 名称
            <input name="name" defaultValue={editor?.name} required maxLength={60} />
          </label>
          <label>
            Skill 正文
            <textarea name="content" defaultValue={editor?.content} required maxLength={8000} rows={12} />
          </label>
          <div className="ab-account-actions">
            <button type="button" onClick={() => setEditor(undefined)}>
              取消
            </button>
            <button disabled={busy} type="submit">
              保存 Skill
            </button>
          </div>
        </form>
      ) : !items ? (
        !error && <p role="status">正在加载 Skill…</p>
      ) : items.length === 0 ? (
        <p>当前库中还没有 Skill。</p>
      ) : (
        items.map((skill) => (
          <details key={skill.id} className="ab-account-library-row">
            <summary>
              {skill.name}
              {scope === 'team' && <small>发布者 {skill.owner}</small>}
            </summary>
            <pre>{skill.content}</pre>
            <div className="ab-account-actions">
              {skill.owner === username && (
                <>
                  <button type="button" disabled={busy} onClick={() => setEditor(skill)}>
                    编辑 Skill
                  </button>
                  {scope === 'personal' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          () => request(skillPath(skill.id) + '/publish', 'POST'),
                          '已发布到团队 Skill 库',
                        )
                      }
                    >
                      发布到团队
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`删除库中的「${skill.name}」？`))
                        void act(() => request(skillPath(skill.id), 'DELETE'), '已从库中删除 Skill')
                    }}
                  >
                    删除 Skill
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={busy || !botId}
                onClick={() =>
                  void act(() => request(skillPath(skill.id) + '/install', 'POST', { botId }), '已添加到 Bot')
                }
              >
                添加到 Bot
              </button>
              <button
                type="button"
                disabled={busy || !botId}
                onClick={() => {
                  if (window.confirm(`将库中的「${skill.name}」应用到所选 Bot？同名 Skill 的正文将被覆盖。`)) {
                    void act(
                      () => request(skillPath(skill.id) + '/install', 'POST', { botId, replace: true }),
                      '已应用到 Bot',
                    )
                  }
                }}
              >
                应用并覆盖同名
              </button>
            </div>
          </details>
        ))
      )}
    </div>
  )
}
