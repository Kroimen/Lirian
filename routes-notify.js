// Список уведомлений, счётчик непрочитанных, отметка «прочитано» и очистка
module.exports = function ({ app, q, auth, wrap }) {
  // Уведомления от заблокированных пользователей не показываем
  const VISIBLE = '(a.id IS NULL OR NOT a.banned)';

  app.get('/api/notifications', auth, wrap(async (req, res) => {
    await q("DELETE FROM notifications WHERE user_id = $1 AND created_at < now() - interval '30 days'", [req.user.id]);
    const r = await q(
      `SELECT n.id, n.type, n.post_id, n.data, n.seen, n.created_at, n.actor_id,
              a.username AS actor, a.handle AS actor_handle, a.avatar_v AS actor_avatar_v, (a.avatar IS NOT NULL) AS actor_has_avatar
       FROM notifications n LEFT JOIN users a ON a.id = n.actor_id
       WHERE n.user_id = $1 AND ${VISIBLE} ORDER BY n.id DESC LIMIT 50`,
      [req.user.id]
    );
    res.json(r.rows);
  }));

  app.get('/api/notifications/count', auth, wrap(async (req, res) => {
    const r = await q(
      `SELECT count(*)::int AS n FROM notifications n LEFT JOIN users a ON a.id = n.actor_id
       WHERE n.user_id = $1 AND NOT n.seen AND ${VISIBLE}`,
      [req.user.id]
    );
    res.json({ n: r.rows[0].n });
  }));

  app.post('/api/notifications/seen', auth, wrap(async (req, res) => {
    await q('UPDATE notifications SET seen = true WHERE user_id = $1 AND NOT seen', [req.user.id]);
    res.json({ ok: true });
  }));

  app.delete('/api/notifications', auth, wrap(async (req, res) => {
    await q('DELETE FROM notifications WHERE user_id = $1', [req.user.id]);
    res.json({ ok: true });
  }));
};
