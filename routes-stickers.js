// Стикер-паки и коллекция GIF
const express = require('express');

module.exports = function ({ app, q, auth, wrap, chat }) {
  const raw = (limit) => express.raw({ type: 'image/*', limit });
  const idOf = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
  const head = (b, from, to) => b.toString('latin1', from, to);
  const isPng = (b) => b.length > 8 && b[0] === 0x89 && head(b, 1, 4) === 'PNG';
  const isWebp = (b) => b.length > 12 && head(b, 0, 4) === 'RIFF' && head(b, 8, 12) === 'WEBP';
  const isGif = (b) => b.length > 6 && head(b, 0, 4) === 'GIF8';
  const isJpeg = (b) => b.length > 100 && b[0] === 0xff && b[1] === 0xd8;
  const packOwner = async (id) => ((await q('SELECT owner_id FROM sticker_packs WHERE id = $1', [id])).rows[0] || {}).owner_id;
  const noPack = (res) => res.status(403).json({ error: 'Это может делать только автор пака' });

  /* ---------- стикеры ---------- */
  // Паки, которые добавлены у меня (с номерами стикеров)
  app.get('/api/stickers/mine', auth, wrap(async (req, res) => {
    const r = await q(
      `SELECT p.id, p.name, p.owner_id,
              array(SELECT s.id FROM stickers s WHERE s.pack_id = p.id ORDER BY s.pos, s.id) AS sticker_ids
       FROM sticker_packs p JOIN user_packs up ON up.pack_id = p.id AND up.user_id = $1
       ORDER BY up.added_at`,
      [req.user.id]
    );
    res.json(r.rows);
  }));

  // Каталог: все паки, в которых есть стикеры
  app.get('/api/stickers/catalog', auth, wrap(async (req, res) => {
    const r = await q(
      `SELECT p.id, p.name, u.username AS owner,
              (SELECT count(*)::int FROM stickers WHERE pack_id = p.id) AS n,
              (SELECT id FROM stickers WHERE pack_id = p.id ORDER BY pos, id LIMIT 1) AS cover,
              EXISTS (SELECT 1 FROM user_packs WHERE user_id = $1 AND pack_id = p.id) AS installed
       FROM sticker_packs p JOIN users u ON u.id = p.owner_id
       WHERE EXISTS (SELECT 1 FROM stickers WHERE pack_id = p.id) AND NOT u.banned
       ORDER BY p.id DESC LIMIT 100`,
      [req.user.id]
    );
    res.json(r.rows);
  }));

  app.post('/api/sticker-packs', auth, wrap(async (req, res) => {
    const name = String((req.body || {}).name || '').trim().slice(0, 40);
    if (!name) return res.status(400).json({ error: 'Введи название пака' });
    const n = (await q('SELECT count(*)::int AS n FROM sticker_packs WHERE owner_id = $1', [req.user.id])).rows[0].n;
    if (n >= 20) return res.status(400).json({ error: 'Можно создать не больше 20 паков' });
    const r = await q('INSERT INTO sticker_packs (owner_id, name) VALUES ($1, $2) RETURNING id', [req.user.id, name]);
    await q('INSERT INTO user_packs (user_id, pack_id) VALUES ($1, $2)', [req.user.id, r.rows[0].id]);
    res.json({ id: r.rows[0].id });
  }));

  app.delete('/api/sticker-packs/:id', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    if (!id || (await packOwner(id)) !== req.user.id) return noPack(res);
    await q('DELETE FROM stickers WHERE pack_id = $1', [id]);
    await q('DELETE FROM user_packs WHERE pack_id = $1', [id]);
    await q('DELETE FROM sticker_packs WHERE id = $1', [id]);
    res.json({ ok: true });
  }));

  // Загрузка стикера: клиент заранее уменьшает картинку до 512 px (PNG или WebP)
  app.post('/api/sticker-packs/:id/stickers', auth, raw('500kb'), wrap(async (req, res) => {
    const id = idOf(req.params.id);
    if (!id || (await packOwner(id)) !== req.user.id) return noPack(res);
    const b = req.body;
    const mime = Buffer.isBuffer(b) ? (isPng(b) ? 'image/png' : isWebp(b) ? 'image/webp' : '') : '';
    if (!mime) return res.status(400).json({ error: 'Нужна картинка PNG или WebP' });
    const n = (await q('SELECT count(*)::int AS n FROM stickers WHERE pack_id = $1', [id])).rows[0].n;
    if (n >= 50) return res.status(400).json({ error: 'В паке не больше 50 стикеров' });
    const r = await q('INSERT INTO stickers (pack_id, image, mime, pos) VALUES ($1, $2, $3, $4) RETURNING id', [id, b, mime, n]);
    res.json({ id: r.rows[0].id });
  }));

  app.delete('/api/stickers/:id', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    const o = await q('SELECT p.owner_id FROM stickers s JOIN sticker_packs p ON p.id = s.pack_id WHERE s.id = $1', [id]);
    if (!o.rows[0] || o.rows[0].owner_id !== req.user.id) return noPack(res);
    await q('DELETE FROM stickers WHERE id = $1', [id]);
    res.json({ ok: true });
  }));

  // Картинки стикеров открыты (они и так лежат в общем каталоге), поэтому работают через обычный <img>
  app.get('/api/sticker/:id', wrap(async (req, res) => {
    const r = await q('SELECT image, mime FROM stickers WHERE id = $1', [idOf(req.params.id)]);
    if (!r.rows[0]) return res.status(404).end();
    res.set({ 'Content-Type': r.rows[0].mime, 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(r.rows[0].image);
  }));

  app.post('/api/sticker-packs/:id/install', auth, wrap(async (req, res) => {
    await q('INSERT INTO user_packs (user_id, pack_id) SELECT $1::int, id FROM sticker_packs WHERE id = $2 ON CONFLICT DO NOTHING', [req.user.id, idOf(req.params.id)]);
    res.json({ ok: true });
  }));
  app.delete('/api/sticker-packs/:id/install', auth, wrap(async (req, res) => {
    await q('DELETE FROM user_packs WHERE user_id = $1 AND pack_id = $2', [req.user.id, idOf(req.params.id)]);
    res.json({ ok: true });
  }));

  app.post('/api/stickers/:id/send/:to', auth, wrap(async (req, res) => {
    const sid = idOf(req.params.id), to = Number(req.params.to);
    if (!sid || !Number.isInteger(to) || to === 0) return res.status(400).json({ error: 'Неверный запрос' });
    if (!(await q('SELECT 1 FROM stickers WHERE id = $1', [sid])).rowCount) return res.status(404).json({ error: 'Стикер не найден' });
    const row = await chat.send(req.user.id, to, '', null, { stickerId: sid });
    if (!row) return res.status(404).json({ error: 'Получатель не найден' });
    res.json({ ok: true });
  }));

  /* ---------- коллекция GIF ---------- */
  app.get('/api/gifs', auth, wrap(async (req, res) => {
    res.json((await q('SELECT id FROM user_gifs WHERE user_id = $1 AND thumb IS NOT NULL ORDER BY id DESC', [req.user.id])).rows);
  }));

  app.post('/api/gifs', auth, raw('3mb'), wrap(async (req, res) => {
    const b = req.body;
    if (!Buffer.isBuffer(b) || !isGif(b)) return res.status(400).json({ error: 'Нужен файл GIF' });
    const n = (await q('SELECT count(*)::int AS n FROM user_gifs WHERE user_id = $1', [req.user.id])).rows[0].n;
    if (n >= 60) return res.status(400).json({ error: 'В коллекции не больше 60 GIF' });
    const r = await q('INSERT INTO user_gifs (user_id, gif) VALUES ($1, $2) RETURNING id', [req.user.id, b]);
    res.json({ id: r.rows[0].id });
  }));

  app.put('/api/gifs/:id/thumb', auth, raw('200kb'), wrap(async (req, res) => {
    const b = req.body;
    if (!Buffer.isBuffer(b) || !isJpeg(b)) return res.status(400).json({ error: 'Нужно превью JPEG' });
    const r = await q('UPDATE user_gifs SET thumb = $1 WHERE id = $2 AND user_id = $3', [b, idOf(req.params.id), req.user.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'GIF не найден' });
    res.json({ ok: true });
  }));

  app.get('/api/gif-thumb/:id', auth, wrap(async (req, res) => {
    const r = await q('SELECT thumb FROM user_gifs WHERE id = $1 AND user_id = $2', [idOf(req.params.id), req.user.id]);
    if (!r.rows[0] || !r.rows[0].thumb) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' });
    res.send(r.rows[0].thumb);
  }));

  app.delete('/api/gifs/:id', auth, wrap(async (req, res) => {
    await q('DELETE FROM user_gifs WHERE id = $1 AND user_id = $2', [idOf(req.params.id), req.user.id]);
    res.json({ ok: true });
  }));

  // Отправить GIF из своей коллекции: он копируется в сообщение и виден только участникам чата
  app.post('/api/gifs/:id/send/:to', auth, wrap(async (req, res) => {
    const to = Number(req.params.to);
    if (!Number.isInteger(to) || to === 0) return res.status(400).json({ error: 'Неверный получатель' });
    const g = await q('SELECT gif FROM user_gifs WHERE id = $1 AND user_id = $2', [idOf(req.params.id), req.user.id]);
    if (!g.rows[0]) return res.status(404).json({ error: 'GIF не найден' });
    const row = await chat.send(req.user.id, to, '', g.rows[0].gif, { imageType: 'image/gif' });
    if (!row) return res.status(404).json({ error: 'Получатель не найден' });
    res.json({ ok: true });
  }));
};
