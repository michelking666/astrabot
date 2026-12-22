import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync, openSync, closeSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openProjects } from './projects.mjs'
import { openReception } from './reception.mjs'

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const asJson = JSON.stringify
const sessionHash = (token) => createHash('sha256').update(token).digest('hex')
export const sessionSeconds = 12 * 60 * 60
export const maximumDriveFileBytes = 2 * 1024 * 1024
const driveQuota = { personal: 5 * 1024 * 1024, team: 20 * 1024 * 1024 }

const botFields = 'id, owner, name, description, enabled'
// chat_bots is authoritative. The legacy unique direct_bot column only pins the
// first room for older clients. Additional chats leave that optional slot empty.
const roomJoin = `FROM chats c
  LEFT JOIN chat_bots cb ON c.kind <> 'group' AND cb.chat_id = c.id AND cb.position = 0
  LEFT JOIN bots b ON b.id = cb.bot_id`
const chatFields = `c.id, c.kind, c.title, c.created_at, c.updated_at`
const suggestedTitle = (text, attachments) =>
  Array.from(text.trim().replace(/\s+/gu, ' ') || attachments[0]?.name || '附件讨论')
    .slice(0, 48)
    .join('')
const publicBot = (row) => ({ ...row, enabled: Boolean(row.enabled) })
const unpack = (row) => ({
  ...publicBot(row),
  persona: row.persona,
  skills: JSON.parse(row.skills),
  revision: row.revision,
})

export function openStore(file, { provision = false } = {}) {
  if (file !== ':memory:') {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    closeSync(openSync(file, 'a', 0o600))
  }
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS accounts (
      username TEXT PRIMARY KEY, role TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES accounts(username), expires INTEGER NOT NULL, auth_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bots (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(username),
      name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', persona TEXT NOT NULL DEFAULT '',
      skills TEXT NOT NULL DEFAULT '[]', revision INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES accounts(username),
      kind TEXT NOT NULL, title TEXT NOT NULL, direct_bot TEXT REFERENCES bots(id),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      UNIQUE(username, direct_bot)
    );
    CREATE TABLE IF NOT EXISTS chat_bots (
      chat_id TEXT NOT NULL REFERENCES chats(id), bot_id TEXT NOT NULL REFERENCES bots(id),
      position INTEGER NOT NULL, PRIMARY KEY(chat_id, bot_id)
    );
    CREATE TABLE IF NOT EXISTS turns (
      id TEXT NOT NULL, chat_id TEXT NOT NULL REFERENCES chats(id), state TEXT NOT NULL,
      PRIMARY KEY(chat_id, id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_running_turn ON turns(chat_id) WHERE state = 'running';
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id), turn_id TEXT NOT NULL,
      author TEXT NOT NULL, bot_id TEXT REFERENCES bots(id), body TEXT NOT NULL, is_error INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, FOREIGN KEY(chat_id, turn_id) REFERENCES turns(chat_id, id)
    );
    CREATE INDEX IF NOT EXISTS messages_by_chat ON messages(chat_id, id);
    CREATE TABLE IF NOT EXISTS message_context (
      message_id INTEGER PRIMARY KEY REFERENCES messages(id),
      attachments TEXT NOT NULL, quote_id INTEGER REFERENCES messages(id)
    );
    CREATE TABLE IF NOT EXISTS turn_activity (
      id INTEGER PRIMARY KEY, chat_id TEXT NOT NULL, turn_id TEXT NOT NULL, bot TEXT NOT NULL,
      label TEXT NOT NULL, detail TEXT NOT NULL, status TEXT NOT NULL, started_at INTEGER NOT NULL,
      finished_at INTEGER, FOREIGN KEY (chat_id, turn_id) REFERENCES turns(chat_id, id)
    );
    CREATE INDEX IF NOT EXISTS activity_by_turn ON turn_activity(chat_id, turn_id, id);
    CREATE TABLE IF NOT EXISTS drive_files (
      id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK (scope IN ('personal','team')),
      uploader TEXT NOT NULL REFERENCES accounts(username), bot_id TEXT NOT NULL REFERENCES bots(id),
      name TEXT NOT NULL, size INTEGER NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL,
      report_id INTEGER REFERENCES messages(id)
    );
    CREATE INDEX IF NOT EXISTS drive_scope ON drive_files(scope, bot_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS drive_shared_report ON drive_files(report_id) WHERE report_id IS NOT NULL;
  `)

  const sql = (query) => db.prepare(query)
  function atomic(run) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = run()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  if (provision)
    return {
      close: () => db.close(),
      addAccount(username, role, salt, hash) {
        return atomic(() => {
          if (sql('SELECT 1 FROM accounts WHERE username=?').get(username))
            throw new RequestError(409, '账号已存在')
          sql('INSERT INTO accounts VALUES (?,?,?,?)').run(username, role, salt, hash)
          sql('INSERT INTO bots (id, owner, name) VALUES (?, ?, ?)').run(
            randomUUID(),
            username,
            username + ' Bot',
          )
        })
      },
    }
  atomic(() => {
    // Backfill only untitled conversations with messages, preserving custom titles.
    const untitled = sql(`SELECT c.id, m.body, x.attachments FROM chats c
      JOIN messages m ON m.id = (SELECT id FROM messages WHERE chat_id = c.id AND bot_id IS NULL ORDER BY id LIMIT 1)
      LEFT JOIN message_context x ON x.message_id = m.id
      WHERE c.kind <> 'group' AND c.title = ''`).all()
    for (const row of untitled) {
      sql('UPDATE chats SET title = ? WHERE id = ?').run(
        suggestedTitle(row.body, JSON.parse(row.attachments || '[]')),
        row.id,
      )
    }
    sql("UPDATE turns SET state = 'interrupted' WHERE state = 'running'").run()
    sql("UPDATE turn_activity SET status = 'interrupted', finished_at = ? WHERE status = 'running'").run(
      Date.now(),
    )
  })

  atomic(() => {
    if (sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'skill_library'").get()) return
    db.exec(`CREATE TABLE skill_library (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(username),
      scope TEXT NOT NULL CHECK (scope IN ('personal','team')),
      name TEXT NOT NULL, content TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL, UNIQUE(owner, scope, name)
    )`)
    const insert = sql(
      "INSERT OR IGNORE INTO skill_library (id, owner, scope, name, content, updated_at) VALUES (?, ?, 'personal', ?, ?, ?)",
    )
    for (const { owner, skills } of sql(
      'SELECT owner, skills FROM bots WHERE deleted = 0 ORDER BY rowid',
    ).all()) {
      for (const skill of JSON.parse(skills))
        insert.run(randomUUID(), owner, skill.name, skill.content, Date.now())
    }
  })

  function librarySkill(user, id, write = false) {
    const skill = sql('SELECT * FROM skill_library WHERE id = ?').get(id)
    if (!skill || (skill.owner !== user.username && (write || skill.scope === 'personal')))
      throw new RequestError(404, 'Skill 不存在')
    return skill
  }

  function addLibrarySkill(user, scope, skill) {
    const id = randomUUID()
    const result = sql(`INSERT INTO skill_library (id, owner, scope, name, content, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner, scope, name) DO NOTHING`).run(
      id,
      user.username,
      scope,
      skill.name,
      skill.content,
      Date.now(),
    )
    if (!result.changes) throw new RequestError(409, '库中已有同名 Skill，可打开原条目更新')
    return librarySkill(user, id)
  }

  function bot(id) {
    const row = sql('SELECT * FROM bots WHERE id = ? AND deleted = 0').get(id)
    if (!row) throw new RequestError(404, 'Bot 不存在')
    return row
  }

  function ownDriveBot(user, botId) {
    const row = bot(botId)
    if (row.owner !== user.username) throw new RequestError(404, '个人云盘不存在')
    return row
  }

  function driveUsage(scope, botId) {
    return sql(`SELECT COALESCE(SUM(size), 0) AS bytes, COUNT(*) AS files FROM drive_files
      WHERE scope = ? AND (? = 'team' OR bot_id = ?)`).get(scope, scope, botId)
  }

  function saveDriveFile(user, scope, botId, name, data, reportId = null) {
    return atomic(() => {
      ownDriveBot(user, botId)
      if (reportId !== null) {
        const shared = sql('SELECT id FROM drive_files WHERE report_id = ?').get(reportId)
        if (shared) return shared
      }
      const usage = driveUsage(scope, botId)
      if (data.length > maximumDriveFileBytes) throw new RequestError(413, '单个文件最多 2 MB')
      if (usage.bytes + data.length > driveQuota[scope] || usage.files >= 100)
        throw new RequestError(409, '云盘空间已满，请先删除不需要的文件')
      const id = randomUUID()
      sql('INSERT INTO drive_files VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        id,
        scope,
        user.username,
        botId,
        name,
        data.length,
        data,
        Date.now(),
        reportId,
      )
      return { id }
    })
  }

  function chat(user, id, includeContext = false, before = Number.MAX_SAFE_INTEGER) {
    const room = sql(`SELECT ${chatFields} FROM chats c WHERE c.id = ? AND c.username = ?`).get(
      id,
      user.username,
    )
    if (!room) throw new RequestError(404, '会话不存在')
    const bots = sql(`
      SELECT b.id, b.owner, b.name, b.description, (b.enabled AND NOT b.deleted) AS enabled
      FROM chat_bots AS cb JOIN bots AS b ON cb.bot_id = b.id
      WHERE cb.chat_id = ? ORDER BY cb.position
    `)
      .all(id)
      .map(publicBot)
    const messages = sql(`
      SELECT m.id, m.turn_id, m.author, m.bot_id, m.body, m.is_error, m.created_at,
        (SELECT label FROM reception_labels WHERE message=m.id) AS responseKind,
        x.attachments, q.id AS quote_id, q.author AS quote_author, q.body AS quote_body FROM (
        SELECT * FROM messages WHERE chat_id = ? AND id < ? ORDER BY id DESC LIMIT 100
      ) AS m LEFT JOIN message_context AS x ON x.message_id = m.id
      LEFT JOIN messages AS q ON q.id = x.quote_id AND q.chat_id = m.chat_id
      ORDER BY m.id
    `)
      .all(id, before)
      .map(({ attachments, quote_id, quote_author, quote_body, ...message }) => ({
        ...message,
        ...(attachments
          ? {
              attachments: JSON.parse(attachments).map((file) =>
                includeContext || room.kind === 'inbox' ? file : { name: file.name, size: file.size },
              ),
            }
          : {}),
        ...(quote_id
          ? {
              quote: {
                id: quote_id,
                author: quote_author,
                ...(includeContext ? { body: quote_body } : { excerpt: quote_body.slice(0, 160) }),
              },
            }
          : {}),
      }))
    const turn = sql('SELECT id, state FROM turns WHERE chat_id = ? ORDER BY rowid DESC LIMIT 1').get(id)
    const activity = messages.length
      ? sql(`
      SELECT a.id, a.turn_id, a.bot, a.label, a.detail, a.status, a.started_at, a.finished_at
      FROM turn_activity AS a JOIN turns AS t ON t.chat_id = a.chat_id AND t.id = a.turn_id
      WHERE a.chat_id = ? AND t.rowid >= (SELECT rowid FROM turns WHERE chat_id = ? AND id = ?)
        AND t.rowid <= (SELECT rowid FROM turns WHERE chat_id = ? AND id = ?)
      ORDER BY a.id
    `).all(id, id, messages[0].turn_id, id, messages.at(-1).turn_id)
      : []
    const hasEarlier =
      messages.length === 100 &&
      !!sql('SELECT 1 FROM messages WHERE chat_id = ? AND id < ? LIMIT 1').get(id, messages[0].id)
    return {
      ...room,
      bots,
      messages,
      turn,
      activity,
      hasEarlier,
      ...reception.describe(room, bots[0]?.id, true),
    }
  }

  function createChat(user, botIds, title, group, fresh = false) {
    return atomic(() => {
      const members = botIds.map(bot)
      if (members.some((member) => !member.enabled)) throw new RequestError(409, '有 Bot 已停用')
      let direct = group ? null : members[0].id
      if (direct) {
        const existing = sql('SELECT id FROM chats WHERE username = ? AND direct_bot = ?').get(
          user.username,
          direct,
        )
        if (existing && !fresh) return chat(user, existing.id)
        if (existing) direct = null
      }
      const kind = group ? 'group' : members[0].owner === user.username ? 'personal' : 'direct'
      const id = randomUUID()
      const time = Date.now()
      sql('INSERT INTO chats VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        id,
        user.username,
        kind,
        title,
        direct,
        time,
        time,
      )
      for (const [position, member] of members.entries()) {
        sql('INSERT INTO chat_bots VALUES (?, ?, ?)').run(id, member.id, position)
      }
      return chat(user, id)
    })
  }

  const projects = openProjects(db, chat)
  const reception = openReception({ db, sql, atomic, chat, bot, unpack, suggestedTitle, RequestError })
  return {
    reception,
    close: () => db.close(),
    projects,
    checkpoint(id, turn, bot, data) {
      sql('INSERT OR REPLACE INTO checkpoints VALUES(?,?,?,?,?)').run(
        id,
        turn,
        bot.id,
        bot.revision,
        asJson(data),
      )
    },
    restore(id, turn, bot) {
      const row = sql(
        'SELECT payload FROM checkpoints WHERE chat_id=? AND turn_id=? AND bot_id=? AND revision=?',
      ).get(id, turn, bot.id, bot.revision)
      return row ? JSON.parse(row.payload) : undefined
    },
    resume(user, id, turn) {
      return atomic(() => {
        const room = chat(user, id, true)
        if (
          room.kind !== 'personal' ||
          room.turn?.id !== turn ||
          !['paused', 'interrupted', 'failed'].includes(room.turn.state)
        )
          throw new RequestError(409, '此任务不可继续')
        const target = bot(room.bots[0].id)
        if (!target.enabled || target.owner !== user.username) throw new RequestError(403, '当前 Bot 不可用')
        sql('DELETE FROM messages WHERE chat_id=? AND turn_id=? AND bot_id IS NOT NULL AND is_error=1').run(
          id,
          turn,
        )
        sql("UPDATE turns SET state='running' WHERE chat_id=? AND id=?").run(id, turn)
        return { room: chat(user, id, true), recipients: [unpack(target)] }
      })
    },
    pause(id, turn) {
      sql("UPDATE turns SET state='paused' WHERE chat_id=? AND id=? AND state='running'").run(id, turn)
    },
    account: (username) => sql('SELECT * FROM accounts WHERE username = ?').get(username),
    listAccounts: () => sql('SELECT username, role FROM accounts ORDER BY rowid').all(),
    createSession(username, hash) {
      const now = Date.now()
      const token = randomBytes(32).toString('base64url')
      sql('DELETE FROM sessions WHERE expires <= ?').run(now)
      sql('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(
        sessionHash(token),
        username,
        now + sessionSeconds * 1000,
        hash,
      )
      return token
    },
    userFor(token) {
      if (!token) return undefined
      const row = sql(`
        SELECT a.username, a.role, a.hash, s.auth_hash FROM sessions AS s JOIN accounts AS a ON s.username = a.username
        WHERE s.hash = ? AND s.expires > ?
      `).get(sessionHash(token), Date.now())
      if (!row || row.auth_hash !== row.hash) return undefined
      return { username: row.username, role: row.role }
    },
    endSession: (token) => token && sql('DELETE FROM sessions WHERE hash = ?').run(sessionHash(token)),
    workspace(user) {
      const bots = sql(
        `SELECT ${botFields} FROM bots WHERE deleted = 0 AND (enabled = 1 OR owner = ?) ORDER BY rowid`,
      )
        .all(user.username)
        .map(publicBot)
      const ownBots = bots.filter((item) => item.owner === user.username)
      const first = ownBots.find((item) => item.enabled)
      const chats = sql(`SELECT ${chatFields}, b.id AS direct_bot, b.name AS bot_name,
        EXISTS(SELECT 1 FROM turns t WHERE t.chat_id = c.id AND state = 'running') AS running
        ${roomJoin} WHERE c.username = ? ORDER BY c.updated_at DESC, c.rowid DESC`).all(user.username)
      const labels = new Map(
        sql('SELECT l.* FROM chat_labels l JOIN chats c ON c.id=l.chat_id WHERE c.username=?')
          .all(user.username)
          .map((l) => [l.chat_id, l]),
      )
      for (const item of chats)
        Object.assign(item, labels.get(item.id), reception.describe(item, item.direct_bot))
      chats.sort((a, b) => (b.pinned || 0) - (a.pinned || 0))
      const projectsList = projects.list(user)
      let defaultChatId =
        chats.find((item) => !item.archived && item.kind === 'personal' && item.direct_bot === first?.id)?.id ??
        null
      if (first && !defaultChatId) {
        const { id, kind, title, created_at, updated_at } = createChat(user, [first.id], '', false, true)
        defaultChatId = id
        chats.unshift({
          id,
          kind,
          title,
          created_at,
          updated_at,
          direct_bot: first.id,
          bot_name: first.name,
          running: 0,
        })
      }
      return { user, bots, ownBots, defaultChatId, chats, projects: projectsList }
    },
    chat,
    createChat,
    library(user, scope) {
      return sql(`SELECT * FROM skill_library WHERE scope = ? AND (scope = 'team' OR owner = ?)
        ORDER BY updated_at DESC, id`).all(scope, user.username)
    },
    librarySkill,
    addLibrarySkill,
    updateLibrarySkill(user, id, revision, skill) {
      const before = librarySkill(user, id, true)
      if (revision !== before.revision) throw new RequestError(409, 'Skill 已更新，请刷新')
      if (
        sql('SELECT 1 FROM skill_library WHERE owner = ? AND scope = ? AND name = ? AND id <> ?').get(
          user.username,
          before.scope,
          skill.name,
          id,
        )
      )
        throw new RequestError(409, '库中已有同名 Skill')
      sql(
        'UPDATE skill_library SET name = ?, content = ?, revision = revision + 1, updated_at = ? WHERE id = ?',
      ).run(skill.name, skill.content, Date.now(), id)
      return librarySkill(user, id)
    },
    removeLibrarySkill(user, id) {
      librarySkill(user, id, true)
      sql('DELETE FROM skill_library WHERE id = ?').run(id)
    },
    drive(user, scope, botId, before) {
      if (scope === 'personal') ownDriveBot(user, botId)
      const files =
        sql(`SELECT f.id, f.name, f.size, f.created_at, f.uploader, b.name AS bot_name, f.report_id IS NOT NULL AS is_report
        FROM drive_files f JOIN bots b ON b.id = f.bot_id
        WHERE f.scope = ? AND (? = 'team' OR f.bot_id = ?) ORDER BY f.created_at DESC, f.id`)
          .all(scope, scope, botId)
          .map((row) => ({ ...row, canDelete: row.uploader === user.username }))
      const reports =
        scope === 'personal'
          ? sql(`SELECT m.id, m.chat_id, m.created_at, f.id AS shared_id,
        COALESCE(NULLIF(substr(trim(q.body), 1, 140), ''), '对话报告') AS title
        FROM messages m JOIN chats c ON c.id = m.chat_id
        LEFT JOIN messages q ON q.chat_id = m.chat_id AND q.turn_id = m.turn_id AND q.bot_id IS NULL
        LEFT JOIN drive_files f ON f.report_id = m.id
        WHERE c.username = ? AND m.bot_id = ? AND m.is_error = 0 AND (? IS NULL OR m.id < ?)
        ORDER BY m.id DESC LIMIT 31`).all(user.username, botId, before, before)
          : []
      const page = reports.slice(0, 30)
      return {
        files,
        reports: page,
        next: reports.length > 30 ? page.at(-1).id : null,
        used: driveUsage(scope, botId).bytes,
        quota: driveQuota[scope],
      }
    },
    saveDriveFile,
    driveFile(user, id, remove) {
      const file = sql('SELECT * FROM drive_files WHERE id = ?').get(id)
      if (!file || (file.scope === 'personal' && file.uploader !== user.username))
        throw new RequestError(404, '文件不存在')
      if (remove) {
        if (file.uploader !== user.username) throw new RequestError(403, '只能删除自己上传的文件')
        sql('DELETE FROM drive_files WHERE id = ?').run(id)
      }
      return file
    },
    attachment(user, chatId, messageId, index) {
      const row = sql(`SELECT x.attachments FROM message_context x
        JOIN messages m ON m.id = x.message_id JOIN chats c ON c.id = m.chat_id
        WHERE c.id = ? AND m.id = ? AND c.username = ?`).get(chatId, messageId, user.username)
      const file = row && JSON.parse(row.attachments)[index]
      if (!file) throw new RequestError(404, '附件不存在')
      return file
    },
    report(user, chatId, messageId) {
      const row = sql(`
        SELECT m.author, m.body, m.created_at, m.bot_id,
          (SELECT q.body FROM messages AS q WHERE q.chat_id = m.chat_id AND q.turn_id = m.turn_id AND q.bot_id IS NULL LIMIT 1) AS question
        FROM messages AS m JOIN chats AS c ON c.id = m.chat_id
        WHERE m.chat_id = ? AND m.id = ? AND c.username = ? AND m.bot_id IS NOT NULL AND m.is_error = 0
      `).get(chatId, messageId, user.username)
      if (!row) throw new RequestError(404, '报告不存在')
      return row
    },
    startActivity(room, turn, botName, label, detail) {
      return sql(
        "INSERT INTO turn_activity (chat_id, turn_id, bot, label, detail, status, started_at) VALUES (?, ?, ?, ?, ?, 'running', ?)",
      ).run(room, turn, botName, label, detail, Date.now()).lastInsertRowid
    },
    finishActivity: (id, status) =>
      sql("UPDATE turn_activity SET status = ?, finished_at = ? WHERE id = ? AND status = 'running'").run(
        status,
        Date.now(),
        id,
      ),
    renameChat(user, id, title) {
      const result = sql('UPDATE chats SET title = ? WHERE id = ? AND username = ?').run(
        title,
        id,
        user.username,
      )
      if (!result.changes) throw new RequestError(404, '会话不存在')
      return { id, title }
    },
    searchRooms(user, query) {
      return sql(`
        SELECT id AS sessionId, COALESCE(NULLIF(title, ''), bot_name, '对话') AS title, COALESCE(snippet, '') AS snippet
        FROM (
          SELECT c.id, c.title, c.updated_at,
            b.name AS bot_name,
            (SELECT substr(m.body, max(1, instr(lower(m.body), lower(?)) - 50), 220)
             FROM messages AS m WHERE m.chat_id = c.id AND instr(lower(m.body), lower(?)) > 0
             ORDER BY m.id DESC LIMIT 1) AS snippet
          ${roomJoin} WHERE c.username = ?
        )
        WHERE instr(lower(title), lower(?)) > 0 OR instr(lower(bot_name), lower(?)) > 0 OR snippet IS NOT NULL
        ORDER BY updated_at DESC LIMIT 30
      `).all(query, query, user.username, query, query)
    },
    botMetadata: (id) => {
      const { name, description, persona, enabled } = bot(id)
      return { name, description, persona, enabled: Boolean(enabled) }
    },
    listBots: () =>
      sql(`SELECT ${botFields}, persona FROM bots WHERE deleted = 0 ORDER BY rowid`).all().map(publicBot),
    createBot(owner, data) {
      if (!sql('SELECT username FROM accounts WHERE username = ?').get(owner))
        throw new RequestError(400, '请选择有效账号')
      const id = randomUUID()
      sql('INSERT INTO bots (id, owner, name, description, persona, enabled) VALUES (?, ?, ?, ?, ?, ?)').run(
        id,
        owner,
        data.name,
        data.description,
        data.persona,
        Number(data.enabled),
      )
      return publicBot(bot(id))
    },
    updateBot(id, data) {
      bot(id)
      reception.invalidate(id)
      sql(
        'UPDATE bots SET name = ?, description = ?, persona = ?, enabled = ?, revision = revision + 1 WHERE id = ?',
      ).run(data.name, data.description, data.persona, Number(data.enabled), id)
    },
    deleteBot(id) {
      bot(id)
      reception.invalidate(id)
      sql("UPDATE bots SET deleted = 1, enabled = 0, persona = '', skills = '[]' WHERE id = ?").run(id)
    },
    ownedBot(user, id) {
      const row = bot(id)
      if (row.owner !== user.username) throw new RequestError(403, '只能配置自己的 Bot')
      return unpack(row)
    },
    saveCapabilities(id, revision, skills, persona = null) {
      const result = sql(`UPDATE bots SET skills = ?, persona = COALESCE(?, persona), revision = revision + 1
        WHERE id = ? AND revision = ? AND deleted = 0`).run(asJson(skills), persona, id, revision)
      if (!result.changes) throw new RequestError(409, '配置已更新，请刷新后再保存')
      reception.capabilitiesChanged(id)
    },
    beginTurn(user, id, turn, content, target, attachments = [], quoteId = null, fromBot) {
      return atomic(() => {
        const room = chat(user, id)
        if (room.kind === 'inbox') throw new RequestError(403, '请使用收件箱回复')
        const existing = sql('SELECT state FROM turns WHERE chat_id = ? AND id = ?').get(id, turn)
        if (existing) return { room }
        if (room.turn?.state === 'running') throw new RequestError(409, '当前会话还有 Bot 正在回复')
        const recipients = room.bots.filter((member) => member.enabled && (!target || member.id === target))
        if (!recipients.length)
          throw new RequestError(409, target ? '目标 Bot 不在群里或已停用' : '会话里没有可用的 Bot')
        if (
          quoteId &&
          !sql(
            'SELECT 1 FROM messages WHERE id = ? AND chat_id = ? AND bot_id IS NOT NULL AND is_error = 0',
          ).get(quoteId, id)
        ) {
          throw new RequestError(404, '引用的回复不存在')
        }
        sql('DELETE FROM checkpoints WHERE chat_id=?').run(id)
        const time = Date.now()
        sql("INSERT INTO turns VALUES (?, ?, 'running')").run(turn, id)
        const message = sql(
          'INSERT INTO messages (chat_id, turn_id, author, body, created_at) VALUES (?, ?, ?, ?, ?)',
        ).run(id, turn, user.username, content, time)
        if (attachments.length || quoteId) {
          sql('INSERT INTO message_context VALUES (?, ?, ?)').run(
            message.lastInsertRowid,
            asJson(attachments),
            quoteId,
          )
        }
        sql(`UPDATE chats SET updated_at = ?, title = CASE WHEN title = '' AND kind <> 'group' THEN ? ELSE title END
          WHERE id = ?`).run(time, suggestedTitle(content, attachments), id)
        if (room.kind === 'direct') {
          const inquiry = reception.receive(
            user,
            room,
            recipients[0],
            turn,
            content,
            attachments,
            quoteId,
            fromBot,
            time,
          )
          return { room: chat(user, id), inquiry }
        }
        return { room: chat(user, id, true), recipients: recipients.map((member) => unpack(bot(member.id))) }
      })
    },
    finishTurn(id, turn, replies) {
      atomic(() => {
        if (sql('SELECT state FROM turns WHERE chat_id=? AND id=?').get(id, turn)?.state !== 'running') return
        for (const reply of replies) {
          const active = sql('SELECT enabled FROM bots WHERE id = ? AND deleted = 0').get(reply.id)?.enabled
          const content = active ? reply.body : 'Bot 已停用，本次回复已取消'
          sql(`INSERT INTO messages (chat_id, turn_id, author, bot_id, body, is_error, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
            id,
            turn,
            reply.name,
            reply.id,
            content,
            Number(!active || reply.error),
            Date.now(),
          )
        }
        const failed =
          replies.length === 1 &&
          replies[0].error &&
          sql('SELECT kind FROM chats WHERE id=?').get(id).kind === 'personal'
        sql('UPDATE turns SET state=? WHERE chat_id=? AND id=?').run(failed ? 'failed' : 'finished', id, turn)
        if (!failed) sql('DELETE FROM checkpoints WHERE chat_id=? AND turn_id=?').run(id, turn)
      })
    },
    interruptTurn: (id, turn) =>
      sql("UPDATE turns SET state = 'interrupted' WHERE chat_id = ? AND id = ? AND state = 'running'").run(
        id,
        turn,
      ),
  }
}
