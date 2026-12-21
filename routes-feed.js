// Лента публикаций: посты с фото, лайки, комментарии
const express = require('express');

module.exports = function ({ app, io, q, auth, wrap, notify }) {
  const idOf = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };

  app.get('/api/posts', auth, wrap(async (req, res) => {
    const before = Number(req.query.before) || 2147483647;
    const r = await q(
      `SELECT p.id, p.user_id, u.username, u.handle, u.avatar_v, (u.avatar IS NOT NULL) AS has_avatar,
              (SELECT frame FROM profile_extra WHERE user_id = u.id) AS frame,
              p.caption, (p.image IS NOT NULL) AS has_image, p.created_at,
              (SELECT count(*)::int FROM post_likes WHERE post_id = p.id) AS likes,
              EXISTS (SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = $1) AS liked,
              (SELECT count(*)::int FROM post_comments WHERE post_id = p.id) AS comments
       FROM posts p JOIN users u ON u.id = p.user_id
       WHERE p.id < $2 AND NOT u.banned ORDER BY p.id DESC LIMIT 10`,
      [req.user.id, before]
    );
    res.json(r.rows);
  }));

  // Пост: либо фото (JPEG, подпись в ?caption=), либо только текст (JSON {caption})
  app.post('/api/posts', auth, express.raw({ type: 'image/*', limit: '1500kb' }), wrap(async (req, res) => {
    const buf = Buffer.isBuffer(req.body) && req.body.length ? req.body : null;
    if (buf && !(buf.length > 100 && buf[0] === 0xff && buf[1] === 0xd8)) return res.status(400).json({ error: 'Нужна картинка в формате JPEG' });
    const caption = String((buf ? req.query.caption : (req.body || {}).caption) || '').trim().slice(0, 500);
    if (!buf && !caption) return res.status(400).json({ error: 'Добавь фото или текст' });
    const recent = (await q("SELECT count(*)::int AS n FROM posts WHERE user_id = $1 AND created_at > now() - interval '1 hour'", [req.user.id])).rows[0].n;
    if (recent >= 20) return res.status(429).json({ error: 'Слишком много публикаций за час. Попробуй позже' });
    const r = await q('INSERT INTO posts (user_id, caption, image) VALUES ($1, $2, $3) RETURNING id', [req.user.id, caption, buf]);
    io.emit('feed-changed', { by: req.user.id });
    res.json({ id: r.rows[0].id });
  }));

  // Фото из ленты видят только вошедшие пользователи, поэтому качаем с токеном
  app.get('/api/post-image/:id', auth, wrap(async (req, res) => {
    const r = await q('SELECT image FROM posts WHERE id = $1 AND image IS NOT NULL', [idOf(req.params.id)]);
    if (!r.rows[0]) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' });
    res.send(r.rows[0].image);
  }));

  app.delete('/api/posts/:id', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    const p = (await q('SELECT user_id FROM posts WHERE id = $1', [id])).rows[0];
    if (!p || p.user_id !== req.user.id) return res.status(403).json({ error: 'Удалить пост может только автор' });
    await q('DELETE FROM post_likes WHERE post_id = $1', [id]);
    await q('DELETE FROM post_comments WHERE post_id = $1', [id]);
    await q('DELETE FROM posts WHERE id = $1', [id]);
    io.emit('feed-changed', { by: req.user.id });
    res.json({ ok: true });
  }));

  // Лайк работает как переключатель
  app.post('/api/posts/:id/like', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id), uid = req.user.id;
    const post = (await q('SELECT user_id FROM posts WHERE id = $1', [id])).rows[0];
    if (!post) return res.status(404).json({ error: 'Пост не найден' });
    const del = await q('DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2', [id, uid]);
    await notify.drop('like', uid, id);   // повторные лайки не плодят уведомления
    if (!del.rowCount) {
      await q('INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, uid]);
      await notify.push(post.user_id, 'like', { actor: uid, post: id });
    }
    const n = (await q('SELECT count(*)::int AS n FROM post_likes WHERE post_id = $1', [id])).rows[0].n;
    res.json({ liked: !del.rowCount, likes: n });
  }));

  app.get('/api/posts/:id/comments', auth, wrap(async (req, res) => {
    const r = await q(
      `SELECT c.id, c.user_id, u.username, c.text, c.created_at
       FROM post_comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = $1 AND NOT u.banned ORDER BY c.id LIMIT 200`,
      [idOf(req.params.id)]
    );
    res.json(r.rows);
  }));

  app.post('/api/posts/:id/comments', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    const text = String((req.body || {}).text || '').trim().slice(0, 300);
    if (!text) return res.status(400).json({ error: 'Напиши комментарий' });
    const post = (await q('SELECT user_id FROM posts WHERE id = $1', [id])).rows[0];
    if (!post) return res.status(404).json({ error: 'Пост не найден' });
    const r = await q('INSERT INTO post_comments (post_id, user_id, text) VALUES ($1, $2, $3) RETURNING id, user_id, text, created_at', [id, req.user.id, text]);
    await notify.push(post.user_id, 'comment', { actor: req.user.id, post: id, data: text.slice(0, 80) });
    res.json({ ...r.rows[0], username: req.user.username });
  }));

  // Комментарий может удалить его автор или автор поста
  app.delete('/api/comments/:id', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    const c = (await q('SELECT c.user_id, p.user_id AS owner FROM post_comments c JOIN posts p ON p.id = c.post_id WHERE c.id = $1', [id])).rows[0];
    if (!c || (c.user_id !== req.user.id && c.owner !== req.user.id)) return res.status(403).json({ error: 'Нельзя удалить этот комментарий' });
    await q('DELETE FROM post_comments WHERE id = $1', [id]);
    res.json({ ok: true });
  }));
};
