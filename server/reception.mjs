import { createHash, randomUUID } from 'node:crypto'

// Changes to a skill invalidate the previous consent to share it.
const stamp = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const allowed = ['manual', 'draft', 'auto', 'pause']
const busy = (state) => state === 'generating' || state === 'drafting'
const publicMode = (mode) => (mode === 'draft' ? 'manual' : mode)

export function openReception({ db, sql, atomic, chat, bot, unpack, suggestedTitle, RequestError }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS reception_policy (
      bot TEXT PRIMARY KEY REFERENCES bots(id), mode TEXT NOT NULL, grants TEXT NOT NULL, rev INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS inquiries (
      source TEXT PRIMARY KEY REFERENCES chats(id), inbox TEXT NOT NULL UNIQUE REFERENCES chats(id),
      sender TEXT NOT NULL REFERENCES bots(id), recipient TEXT NOT NULL REFERENCES bots(id),
      version INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'answered',
      first_id INTEGER, draft TEXT NOT NULL DEFAULT '', ai INTEGER NOT NULL DEFAULT 0,
      owner_unread INTEGER NOT NULL DEFAULT 0, sender_unread INTEGER NOT NULL DEFAULT 0,
      stale INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS incoming_bot ON inquiries(recipient);
    CREATE TABLE IF NOT EXISTS reception_labels (
      message INTEGER PRIMARY KEY REFERENCES messages(id), label TEXT NOT NULL
    );
    UPDATE inquiries SET state='pending', failed=1, version=version+1, owner_unread=1
      WHERE state IN ('generating','drafting');
  `)
  const bySource = sql('SELECT * FROM inquiries WHERE source=?')
  const byInbox = sql('SELECT * FROM inquiries WHERE inbox=?')
  const policy = (id) =>
    sql('SELECT * FROM reception_policy WHERE bot=?').get(id) || { mode: 'manual', grants: '[]', rev: 0 }
  const mismatch = () => {
    throw new RequestError(409, '提问或草稿已更新，请核对最新内容')
  }
  const owned = (user, id) => {
    const row = bot(id)
    if (row.owner !== user.username) throw new RequestError(403, '只能管理自己的 Bot')
    return unpack(row)
  }
  function options(row) {
    return [...row.skills.filter((x) => x.enabled).map((x) => ({ type: 'skill', name: x.name, key: stamp(x) }))]
  }
  function settings(user, id) {
    const row = owned(user, id),
      p = policy(id),
      grants = JSON.parse(p.grants)
    return {
      mode: p.mode,
      revision: p.rev,
      botRevision: row.revision,
      options: options(row).map((x) => ({
        name: x.name,
        type: x.type,
        enabled: grants.includes(x.key),
      })),
    }
  }
  let onInvalidate
  function invalidate(id) {
    sql(`UPDATE inquiries SET state='pending',failed=1,version=version+1,owner_unread=1
        WHERE (recipient=? OR sender=?) AND state IN ('generating','drafting')`).run(id, id)
    onInvalidate?.()
  }
  function capabilitiesChanged(id) {
    invalidate(id)
    const p = policy(id)
    if (!p.rev) return
    const keys = new Set(options(unpack(bot(id))).map((o) => o.key))
    const next = JSON.parse(p.grants).filter((key) => keys.has(key))
    if (JSON.stringify(next) !== p.grants)
      sql('UPDATE reception_policy SET grants=?,rev=rev+1 WHERE bot=?').run(JSON.stringify(next), id)
  }
  function configure(user, id, input) {
    return atomic(() => {
      const row = owned(user, id),
        p = policy(id)
      if (input.revision !== p.rev || input.botRevision !== row.revision)
        throw new RequestError(409, '配置有变化，请重新打开应答设置')
      if (!allowed.includes(input.mode) || !Array.isArray(input.options))
        throw new RequestError(400, '应答设置无效')
      const available = options(row)
      const grants = input.options.map((item) => {
        const choice = available.find((x) => x.type === item?.type && x.name === item?.name)
        if (!choice) throw new RequestError(400, '只能授权已启用的 Skill')
        return choice.key
      })
      sql('INSERT OR REPLACE INTO reception_policy VALUES (?,?,?,?)').run(
        id,
        input.mode,
        JSON.stringify([...new Set(grants)]),
        p.rev + 1,
      )
      invalidate(id)
      return settings(user, id)
    })
  }

  function describe(room, id, full = false) {
    if (room.kind !== 'direct' && room.kind !== 'inbox') return {}
    const receiver = room.kind === 'inbox'
    const t = (receiver ? byInbox : bySource).get(room.id)
    const mode = publicMode(policy(id).mode)
    if (!t) return { reception: { mode, state: 'new', version: 0 } }
    const r = {
      mode,
      version: t.version,
      unread: !!(receiver ? t.owner_unread : t.sender_unread),
      state: !receiver && t.state === 'drafting' ? 'pending' : t.state,
      sender: t.sender,
    }
    if (receiver) {
      const sender = sql('SELECT name,owner FROM bots WHERE id=?').get(t.sender)
      Object.assign(r, {
        from: sender.name,
        account: sender.owner,
        ai: !!t.ai,
        failed: !!t.failed,
        stale: !!t.stale,
      })
      if (full) Object.assign(r, { draft: t.draft, firstId: t.first_id })
    }
    return { reception: r }
  }

  function parties(t) {
    const from = unpack(bot(t.sender)),
      to = unpack(bot(t.recipient))
    const source = sql('SELECT username FROM chats WHERE id=?').get(t.source)
    const inbox = sql('SELECT username FROM chats WHERE id=?').get(t.inbox)
    if (!from.enabled || !to.enabled || source.username !== from.owner || inbox.username !== to.owner)
      throw new RequestError(409, 'Bot 已停用或归属已变更')
    return { from, to }
  }

  // Called from beginTurn inside the same transaction as the question.
  function receive(user, room, recipient, turn, content, attachments, quoteId, fromId, time) {
    if (typeof fromId !== 'string' || !fromId)
      throw new RequestError(409, '请刷新工作台，确认提问会发送给对方本人')
    const sender = owned(user, fromId)
    if (!sender.enabled) throw new RequestError(409, '请选择可用的发起 Bot')
    let t = bySource.get(room.id)
    const mode = policy(recipient.id).mode
    if (mode === 'pause') throw new RequestError(409, '对方暂不接收提问，恢复后请手动发送')
    if (t?.state === 'closed') throw new RequestError(409, '本次提问已结束，请新建会话')
    if (t && (t.sender !== sender.id || t.recipient !== recipient.id))
      throw new RequestError(409, '发起 Bot 不匹配，请新建会话')
    if (!t) {
      const inbox = randomUUID()
      sql("INSERT INTO chats VALUES (?,?,'inbox',?,NULL,?,?)").run(
        inbox,
        recipient.owner,
        suggestedTitle(content, attachments),
        time,
        time,
      )
      sql('INSERT INTO chat_bots VALUES (?,?,0)').run(inbox, recipient.id)
      sql('INSERT INTO inquiries (source,inbox,sender,recipient) VALUES (?,?,?,?)').run(
        room.id,
        inbox,
        sender.id,
        recipient.id,
      )
      t = bySource.get(room.id)
    }
    parties(t)
    // Map quotes only to replies already visible in both rooms. No backfill.
    const linked =
      quoteId &&
      sql(`SELECT target.id FROM messages origin JOIN messages target ON target.turn_id=origin.turn_id
      WHERE origin.id=? AND origin.chat_id=? AND target.chat_id=? AND target.bot_id=origin.bot_id`).get(
        quoteId,
        t.source,
        t.inbox,
      )
    if (quoteId && !linked) throw new RequestError(409, '不能跨账号引用旧私聊，请手动摘录需要共享的内容')
    sql("UPDATE turns SET state='finished' WHERE chat_id=? AND id=?").run(t.source, turn)
    sql("INSERT INTO turns (chat_id,id,state) VALUES (?,?,'finished')").run(t.inbox, turn)
    const mid = sql('INSERT INTO messages (chat_id,turn_id,author,body,created_at) VALUES (?,?,?,?,?)').run(
      t.inbox,
      turn,
      sender.name,
      content,
      time,
    ).lastInsertRowid
    if (attachments.length || linked)
      sql('INSERT INTO message_context VALUES (?,?,?)').run(
        mid,
        JSON.stringify(attachments),
        linked?.id ?? null,
      )
    const start = t.state === 'answered'
    const state =
      (start || busy(t.state)) && !t.draft && mode === 'auto' && (start || t.state === 'generating')
        ? 'generating'
        : (start || t.state === 'drafting') && !t.draft && mode === 'draft'
          ? 'drafting'
          : 'pending'
    sql(`UPDATE inquiries SET state=?, first_id=?,version=version+1,owner_unread=1,stale=(draft<>''),failed=0
      WHERE source=?`).run(state, start ? mid : t.first_id, t.source)
    sql('UPDATE chats SET updated_at=? WHERE id=?').run(time, t.inbox)
    return bySource.get(t.source)
  }

  function publish(t, to, body, kind) {
    const turn = sql(
      'SELECT turn_id FROM messages WHERE chat_id=? AND bot_id IS NULL ORDER BY id DESC LIMIT 1',
    ).get(t.inbox).turn_id
    const now = Date.now()
    for (const id of [t.source, t.inbox]) {
      const mid = sql(
        'INSERT INTO messages (chat_id,turn_id,author,bot_id,body,created_at) VALUES (?,?,?,?,?,?)',
      ).run(id, turn, to.name, to.id, body, now).lastInsertRowid
      sql('INSERT INTO reception_labels VALUES (?,?)').run(mid, kind)
      sql('UPDATE chats SET updated_at=? WHERE id=?').run(now, id)
    }
    const more = kind === 'clarify'
    sql(`UPDATE inquiries SET state=?,version=version+1,sender_unread=?,owner_unread=?,draft=?,ai=?,failed=0,stale=0
      WHERE inbox=?`).run(
      more ? 'clarify' : kind === 'closed' ? 'closed' : 'answered',
      1,
      Number(kind === 'auto'),
      more ? t.draft : '',
      more ? t.ai : 0,
      t.inbox,
    )
  }

  function read(user, id, version) {
    const room = sql('SELECT kind FROM chats WHERE username=? AND id=?').get(user.username, id)
    if (!room) throw new RequestError(404, '会话不存在')
    sql(
      room.kind === 'inbox'
        ? 'UPDATE inquiries SET owner_unread=0 WHERE inbox=? AND version=?'
        : 'UPDATE inquiries SET sender_unread=0 WHERE source=? AND version=?',
    ).run(id, version)
  }

  function action(user, id, { version, action, body = '' }) {
    return atomic(() => {
      const t = byInbox.get(id)
      if (!t || !sql('SELECT 1 FROM chats WHERE username=? AND id=?').get(user.username, id))
        throw new RequestError(404, '提问不存在')
      const { to } = parties(t)
      if (version !== t.version || !['pending', 'drafting', 'generating'].includes(t.state)) mismatch()
      if (typeof body !== 'string') throw new RequestError(400, '回复内容无效')
      if (action === 'takeover' && busy(t.state)) {
        sql("UPDATE inquiries SET state='pending',version=version+1,failed=0 WHERE inbox=?").run(id)
      } else if (t.state !== 'pending') mismatch()
      else if (action === 'generate') {
        sql("UPDATE inquiries SET state='drafting',version=version+1,failed=0 WHERE inbox=?").run(id)
      } else if (action === 'save') {
        sql('UPDATE inquiries SET draft=?,ai=?,version=version+1 WHERE inbox=?').run(
          body,
          body.trim() ? t.ai : 0,
          id,
        )
      } else if (action === 'close') {
        publish(t, to, '本次暂不回答。', 'closed')
      } else if (['send', 'clarify'].includes(action) && body.trim()) {
        publish(t, to, body.trim(), action === 'clarify' ? 'clarify' : t.ai ? 'review' : 'human')
      } else throw new RequestError(400, '请填写回复内容')
      return byInbox.get(id)
    })
  }

  function job(t) {
    const { from, to } = parties(t)
    const policyRow = policy(to.id),
      grants = JSON.parse(policyRow.grants)
    const skills = to.skills
      .filter((x) => x.enabled && grants.includes(stamp(x)))
      .map((x) => ({ ...x, shared: true }))
    const room = chat({ username: to.owner }, t.inbox, true)
    delete room.reception
    const botView = { id: to.id, owner: to.owner, name: to.name, persona: '', skills }
    // Include all questions in a large batch even across history page boundaries.
    while (room.hasEarlier && room.messages[0]?.id > t.first_id) {
      const prev = chat({ username: to.owner }, t.inbox, true, room.messages[0].id)
      room.messages.unshift(...prev.messages)
      room.hasEarlier = prev.hasEarlier
    }
    return {
      bot: botView,
      room,
      user: { username: from.owner },
      fromRev: from.revision,
      toRev: to.revision,
      policyRev: policyRow.rev,
    }
  }

  function finish(t, work, reply) {
    atomic(() => {
      const current = byInbox.get(t.inbox)
      if (current.version !== t.version || !busy(current.state)) return
      let valid = false,
        target
      try {
        const { from, to } = parties(t)
        target = to
        valid =
          work &&
          work.fromRev === from.revision &&
          work.toRev === to.revision &&
          policy(to.id).rev === work.policyRev
      } catch (error) {
        if (!(error instanceof RequestError)) throw error
      }
      const body = reply?.body?.trim()
      if (!valid || reply?.error || !body || /\[\[NEEDS_REVIEW\]\]/.test(body)) {
        sql("UPDATE inquiries SET state='pending',failed=1,version=version+1,owner_unread=1 WHERE inbox=?").run(
          t.inbox,
        )
      } else if (t.state === 'generating') {
        publish(t, target, body, 'auto')
      } else {
        sql(
          "UPDATE inquiries SET draft=?,ai=1,stale=0,failed=0,state='pending',version=version+1,owner_unread=1 WHERE inbox=?",
        ).run(body, t.inbox)
      }
    })
  }
  return {
    describe,
    settings,
    configure,
    receive,
    read,
    action,
    job,
    finish,
    invalidate,
    capabilitiesChanged,
    busy,
    onInvalidate(handler) {
      onInvalidate = handler
    },
    current: (t) => byInbox.get(t.inbox)?.version === t.version,
  }
}
