import { randomUUID } from 'node:crypto'
import { RequestError } from './store.mjs'
import { text } from './validation.mjs'

export function openProjects(db, chat) {
  db.exec(`CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,owner TEXT NOT NULL,title TEXT NOT NULL, UNIQUE(owner,title));
    CREATE TABLE IF NOT EXISTS chat_labels(chat_id TEXT PRIMARY KEY REFERENCES chats(id),project TEXT REFERENCES projects(id) ON DELETE SET NULL,pinned INTEGER DEFAULT 0,archived INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS labels_by_project ON chat_labels(project);
    CREATE TABLE IF NOT EXISTS checkpoints(chat_id TEXT,turn_id TEXT,bot_id TEXT,revision INTEGER,payload TEXT,PRIMARY KEY(chat_id,turn_id,bot_id));`)
  const sql = (q) => db.prepare(q)
  // Sidebar refreshes must never read or parse the complete uploaded files.
  if (!sql("SELECT 1 FROM sqlite_master WHERE type='table' AND name='attachment_names'").get()) {
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE attachment_names(message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,position INTEGER,name TEXT NOT NULL,PRIMARY KEY(message_id,position));
      INSERT INTO attachment_names SELECT x.message_id,f.key,json_extract(f.value,'$.name')
        FROM message_context x, json_each(x.attachments) f;
      CREATE TRIGGER index_attachment_names AFTER INSERT ON message_context
      BEGIN INSERT INTO attachment_names SELECT new.message_id,f.key,json_extract(f.value,'$.name')
        FROM json_each(new.attachments) f; END;
      COMMIT;`)
  }
  const missing = () => {
    throw new RequestError(404, '项目或资料不存在')
  }
  function list(user) {
    return sql('SELECT id,title FROM projects WHERE owner=? ORDER BY rowid DESC')
      .all(user.username)
      .map((p) => ({
        ...p,
        reports:
          sql(`SELECT m.id,m.chat_id,c.title FROM chat_labels l JOIN chats c ON c.id=l.chat_id JOIN messages m ON m.chat_id=c.id
        WHERE c.username=? AND l.project=? AND m.bot_id IS NOT NULL AND m.is_error=0 ORDER BY m.id DESC`).all(
            user.username,
            p.id,
          ),
        attachments: sql(`SELECT x.name,m.chat_id||'/messages/'||m.id||'/attachments/'||x.position AS ref
        FROM chat_labels l JOIN chats c ON c.id=l.chat_id JOIN messages m ON m.chat_id=c.id JOIN attachment_names x ON x.message_id=m.id
        WHERE c.username=? AND l.project=? ORDER BY m.id DESC,x.position`).all(user.username, p.id),
      }))
  }
  function update(user, b) {
    const { action, id } = b
    if (id != null && typeof id !== 'string') missing()
    if (action === 'rename' && !id) missing()
    if (action === 'create' || action === 'rename') {
      const title = text(b.title, '项目名称', 48)
      const key = action === 'create' ? randomUUID() : id
      if (sql('SELECT 1 FROM projects WHERE title=? AND owner=? AND id<>?').get(title, user.username, key))
        throw new RequestError(409, '项目名已存在')
      if (action === 'create') sql('INSERT INTO projects VALUES(?,?,?)').run(key, user.username, title)
      else if (
        !sql('UPDATE projects SET title=? WHERE id=? AND owner=?').run(title, key, user.username).changes
      )
        missing()
      return { id: key }
    }
    if (id && !sql('SELECT 1 FROM projects WHERE id=? AND owner=?').get(id, user.username)) missing()
    if (action === 'label') {
      const room = chat(user, b.chat)
      if (room.kind === 'inbox') missing()
      if (b.archived && room.turn?.state === 'running')
        throw new RequestError(409, '任务进行中，请先暂停或等待完成')
      sql('INSERT OR IGNORE INTO chat_labels(chat_id) VALUES(?)').run(room.id)
      if (id !== undefined) sql('UPDATE chat_labels SET project=? WHERE chat_id=?').run(id || null, room.id)
      for (const k of ['pinned', 'archived'])
        if (typeof b[k] === 'boolean')
          sql('UPDATE chat_labels SET ' + k + '=? WHERE chat_id=?').run(+b[k], room.id)
    } else if (!id) missing()
    else if (action === 'remove') sql('DELETE FROM projects WHERE id=? AND owner=?').run(id, user.username)
    else missing()
    return { ok: true }
  }
  return { list, update }
}
