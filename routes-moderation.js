// Жалобы на пользователей и блокировки. Модератор (администратор) отмечен в базе флагом is_admin
const REASONS = { spam: 'Спам', abuse: 'Оскорбления или травля', scam: 'Мошенничество', nsfw: 'Неприемлемый контент', fake: 'Выдаёт себя за другого', other: 'Другое' };

module.exports = function ({ app, io, q, auth, wrap, notify }) {
  const idOf = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
  const adminOnly = (req, res, next) => (req.user.is_admin ? next() : res.status(403).json({ error: 'Нет доступа' }));
  const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

  // Сообщаем модераторам, что список жалоб изменился
  async function notifyAdmins() {
    const r = await q('SELECT id FROM users WHERE is_admin');
    const rooms = r.rows.map((x) => 'user:' + x.id);
    if (rooms.length) io.to(rooms).emit('reports-changed');
  }

  // Блокировка: вход закрыт, пользователь исчезает из списков, его активные шахматные партии засчитываются сопернику
  async function banUser(id, reason) {
    const u = (await q('SELECT is_admin FROM users WHERE id = $1', [id])).rows[0];
    if (!u) return 'Пользователь не найден';
    if (u.is_admin) return 'Нельзя заблокировать администратора';
    await q('UPDATE users SET banned = true, ban_reason = $2 WHERE id = $1', [id, reason]);
    await q(
      "UPDATE chess_games SET status = 'finished', result = CASE WHEN white_id = $1 THEN '0-1' ELSE '1-0' END, reason = 'ban', updated_at = now() WHERE status = 'active' AND (white_id = $1 OR black_id = $1)",
      [id]
    );
    await q("DELETE FROM chess_games WHERE status = 'invite' AND (white_id = $1 OR black_id = $1)", [id]);
    io.in('user:' + id).disconnectSockets(true);
    io.emit('users-changed');
    return '';
  }

  /* ---------- жалобы от пользователей ---------- */
  app.post('/api/reports', auth, wrap(async (req, res) => {
    const me = req.user.id, b = req.body || {};
    const target = idOf(b.target);
    if (!target || target === me) return res.status(400).json({ error: 'Выбери другого пользователя' });
    if (!REASONS[b.reason]) return res.status(400).json({ error: 'Выбери причину жалобы' });
    if (!(await q('SELECT 1 FROM users WHERE id = $1', [target])).rowCount) return res.status(404).json({ error: 'Пользователь не найден' });
    const today = (await q("SELECT count(*)::int AS n FROM reports WHERE reporter_id = $1 AND created_at > now() - interval '1 day'", [me])).rows[0].n;
    if (today >= 10) return res.status(429).json({ error: 'Слишком много жалоб за сутки. Попробуй завтра' });
    const dup = await q("SELECT 1 FROM reports WHERE reporter_id = $1 AND target_id = $2 AND status = 'open'", [me, target]);
    if (dup.rowCount) return res.status(400).json({ error: 'Ты уже пожаловался на этого пользователя. Жалоба на рассмотрении' });
    await q('INSERT INTO reports (reporter_id, target_id, reason, details, context) VALUES ($1, $2, $3, $4, $5)',
      [me, target, b.reason, clip(b.details, 300), clip(b.context, 40)]);
    // тебе: подтверждение; ему: что на него пожаловались (без указания, кто именно)
    await notify.push(me, 'report_sent', { actor: target, data: b.reason });
    await notify.push(target, 'report_received', { data: b.reason });
    await notifyAdmins();
    res.json({ ok: true });
  }));

  /* ---------- панель модератора ---------- */
  app.get('/api/admin/reports', auth, adminOnly, wrap(async (req, res) => {
    const closed = req.query.status === 'closed';
    const r = await q(
      `SELECT r.id, r.reason, r.details, r.context, r.status, r.created_at,
              rp.username AS reporter, rp.handle AS reporter_handle,
              r.target_id, t.username AS target, t.handle AS target_handle, t.banned AS target_banned,
              (SELECT count(*)::int FROM reports x WHERE x.target_id = r.target_id AND x.status = 'open') AS target_open
       FROM reports r JOIN users rp ON rp.id = r.reporter_id JOIN users t ON t.id = r.target_id
       WHERE ${closed ? "r.status <> 'open'" : "r.status = 'open'"} ORDER BY r.id DESC LIMIT 50`
    );
    res.json(r.rows.map((x) => ({ ...x, reason_text: REASONS[x.reason] || x.reason })));
  }));

  // action: ban (заблокировать и закрыть все жалобы на него), dismiss (отклонить), resolve (решено без блокировки)
  app.post('/api/admin/reports/:id/resolve', auth, adminOnly, wrap(async (req, res) => {
    const id = idOf(req.params.id), b = req.body || {};
    const rep = (await q('SELECT target_id FROM reports WHERE id = $1', [id])).rows[0];
    if (!rep) return res.status(404).json({ error: 'Жалоба не найдена' });
    if (b.action === 'ban') {
      if (rep.target_id === req.user.id) return res.status(400).json({ error: 'Нельзя заблокировать себя' });
      const err = await banUser(rep.target_id, clip(b.reason, 200) || 'Нарушение правил');
      if (err) return res.status(400).json({ error: err });
      await q("UPDATE reports SET status = 'resolved', resolved_by = $2, resolved_at = now() WHERE target_id = $1 AND status = 'open'", [rep.target_id, req.user.id]);
    } else {
      await q('UPDATE reports SET status = $2, resolved_by = $3, resolved_at = now() WHERE id = $1', [id, b.action === 'dismiss' ? 'dismissed' : 'resolved', req.user.id]);
    }
    await notifyAdmins();
    res.json({ ok: true });
  }));

  app.get('/api/admin/users', auth, adminOnly, wrap(async (req, res) => {
    const term = clip(req.query.q, 40).toLowerCase().replace(/^@/, '').replace(/[%_\\]/g, '');
    const r = await q(
      `SELECT id, username, handle, banned, ban_reason, is_admin FROM users
       WHERE $1 = '' OR lower(username) LIKE '%' || $1 || '%' OR handle LIKE '%' || $1 || '%'
       ORDER BY banned DESC, id DESC LIMIT 30`,
      [term]
    );
    res.json(r.rows);
  }));

  app.post('/api/admin/users/:id/ban', auth, adminOnly, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    if (!id) return res.status(400).json({ error: 'Неверный пользователь' });
    if (id === req.user.id) return res.status(400).json({ error: 'Нельзя заблокировать себя' });
    const err = await banUser(id, clip((req.body || {}).reason, 200) || 'Нарушение правил');
    if (err) return res.status(400).json({ error: err });
    res.json({ ok: true });
  }));

  app.post('/api/admin/users/:id/unban', auth, adminOnly, wrap(async (req, res) => {
    await q("UPDATE users SET banned = false, ban_reason = '' WHERE id = $1", [idOf(req.params.id)]);
    io.emit('users-changed');
    res.json({ ok: true });
  }));
};
