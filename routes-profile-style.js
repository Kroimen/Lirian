// Оформление профиля: обложка, фон, рамка аватарки и песня
const express = require('express');

const STYLE_ID = /^[a-z0-9_]{0,20}$/;   // номера готовых оформлений придумывает страница, сервер проверяет только вид
const head = (b, from, to) => b.toString('latin1', from, to);
const isJpeg = (b) => b.length > 100 && b[0] === 0xff && b[1] === 0xd8;
// Тип звука определяем по началу файла, а не по тому, что назвал браузер
function audioMime(b) {
  if (b.length < 16) return '';
  if (head(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (head(b, 4, 8) === 'ftyp') return 'audio/mp4';
  if (head(b, 0, 4) === 'OggS') return 'audio/ogg';
  if (head(b, 0, 4) === 'RIFF' && head(b, 8, 12) === 'WAVE') return 'audio/wav';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  return '';
}

module.exports = function ({ app, io, q, auth, wrap }) {
  const idOf = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
  const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  const ensure = (uid) => q('INSERT INTO profile_extra (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [uid]);

  // Профиль любого пользователя вместе с оформлением
  app.get('/api/profile/:id', auth, wrap(async (req, res) => {
    const r = await q(
      `SELECT u.id, u.username, u.handle, u.bio, u.avatar_v, (u.avatar IS NOT NULL) AS has_avatar,
              COALESCE(p.cover_style, '') AS cover_style, (p.cover IS NOT NULL) AS has_cover, COALESCE(p.cover_v, 0) AS cover_v,
              COALESCE(p.bg, '') AS bg, COALESCE(p.frame, '') AS frame,
              COALESCE(p.song_title, '') AS song_title, COALESCE(p.song_artist, '') AS song_artist, COALESCE(p.song_url, '') AS song_url,
              (p.song_audio IS NOT NULL) AS has_audio, COALESCE(p.song_v, 0) AS song_v
       FROM users u LEFT JOIN profile_extra p ON p.user_id = u.id WHERE u.id = $1 AND NOT u.banned`,
      [idOf(req.params.id)]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'Профиль не найден' });
    res.json(r.rows[0]);
  }));

  app.put('/api/profile/style', auth, wrap(async (req, res) => {
    const b = req.body || {};
    const cover = String(b.cover_style || ''), bg = String(b.bg || ''), frame = String(b.frame || '');
    if (![cover, bg, frame].every((x) => STYLE_ID.test(x))) return res.status(400).json({ error: 'Неверное оформление' });
    await ensure(req.user.id);
    await q('UPDATE profile_extra SET cover_style = $1, bg = $2, frame = $3 WHERE user_id = $4', [cover, bg, frame, req.user.id]);
    io.emit('users-changed');   // у друзей обновятся рамки в списках
    res.json({ cover_style: cover, bg, frame });
  }));

  /* ---------- обложка-картинка ---------- */
  app.put('/api/profile/cover', auth, express.raw({ type: 'image/*', limit: '600kb' }), wrap(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !isJpeg(req.body)) return res.status(400).json({ error: 'Нужна картинка в формате JPEG' });
    await ensure(req.user.id);
    const r = await q('UPDATE profile_extra SET cover = $1, cover_v = cover_v + 1 WHERE user_id = $2 RETURNING cover_v', [req.body, req.user.id]);
    res.json({ cover_v: r.rows[0].cover_v });
  }));
  app.delete('/api/profile/cover', auth, wrap(async (req, res) => {
    await q('UPDATE profile_extra SET cover = NULL, cover_v = cover_v + 1 WHERE user_id = $1', [req.user.id]);
    res.json({ ok: true });
  }));
  // Обложка открыта, как и аватарка: её показывает обычный стиль background-image
  app.get('/api/profile/cover/:id', wrap(async (req, res) => {
    const r = await q(
      'SELECT p.cover FROM profile_extra p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1 AND p.cover IS NOT NULL AND NOT u.banned',
      [idOf(req.params.id)]
    );
    if (!r.rows[0]) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(r.rows[0].cover);
  }));

  /* ---------- песня ---------- */
  // Название, исполнитель и ссылка (только http и https)
  app.put('/api/profile/song', auth, wrap(async (req, res) => {
    const b = req.body || {};
    const title = clip(b.title, 60), artist = clip(b.artist, 60);
    let url = clip(b.url, 300);
    if (url && !/^https?:\/\/[^\s]+$/i.test(url)) return res.status(400).json({ error: 'Ссылка должна начинаться с http:// или https://' });
    if (!title && !url) return res.status(400).json({ error: 'Напиши название песни' });
    await ensure(req.user.id);
    await q('UPDATE profile_extra SET song_title = $1, song_artist = $2, song_url = $3 WHERE user_id = $4', [title, artist, url, req.user.id]);
    res.json({ song_title: title, song_artist: artist, song_url: url });
  }));

  // Короткая запись песни (до 2,5 МБ), которую можно включить прямо в профиле
  app.put('/api/profile/song-audio', auth, express.raw({ type: 'audio/*', limit: '2500kb' }), wrap(async (req, res) => {
    const mime = Buffer.isBuffer(req.body) ? audioMime(req.body) : '';
    if (!mime) return res.status(400).json({ error: 'Нужен звуковой файл: MP3, M4A, OGG или WAV' });
    await ensure(req.user.id);
    const r = await q('UPDATE profile_extra SET song_audio = $1, song_mime = $2, song_v = song_v + 1 WHERE user_id = $3 RETURNING song_v', [req.body, mime, req.user.id]);
    res.json({ song_v: r.rows[0].song_v });
  }));

  app.get('/api/profile/song-audio/:id', auth, wrap(async (req, res) => {
    const r = await q(
      'SELECT p.song_audio, p.song_mime FROM profile_extra p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1 AND p.song_audio IS NOT NULL AND NOT u.banned',
      [idOf(req.params.id)]
    );
    if (!r.rows[0]) return res.status(404).end();
    res.set({ 'Content-Type': r.rows[0].song_mime, 'Cache-Control': 'private, max-age=31536000, immutable' });
    res.send(r.rows[0].song_audio);
  }));

  // Убрать песню целиком или только запись
  app.delete('/api/profile/song', auth, wrap(async (req, res) => {
    if (req.query.audio === '1') await q('UPDATE profile_extra SET song_audio = NULL, song_mime = NULL, song_v = song_v + 1 WHERE user_id = $1', [req.user.id]);
    else await q("UPDATE profile_extra SET song_title = '', song_artist = '', song_url = '', song_audio = NULL, song_mime = NULL, song_v = song_v + 1 WHERE user_id = $1", [req.user.id]);
    res.json({ ok: true });
  }));
};
