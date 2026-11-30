// Профиль: изменить имя и «о себе», удалить аккаунт
const bcrypt = require('bcryptjs');

module.exports = function ({ app, io, q, pool, auth, wrap }) {
  // Ограничение попыток подтверждения паролем при удалении: 5 неверных за 15 минут
  const tries = new Map();

  app.put('/api/me', auth, wrap(async (req, res) => {
    const b = req.body || {};
    const username = String(b.username || '').trim();
    const bio = String(b.bio || '').trim().slice(0, 100);
    if (!/^[\p{L}\d_.-]{3,20}$/u.test(username)) {
      return res.status(400).json({ error: 'Имя: 3–20 символов (буквы, цифры, _ . -)' });
    }
    try {
      await q('UPDATE users SET username = $1, bio = $2 WHERE id = $3', [username, bio, req.user.id]);
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'Это имя уже занято' });
      throw e;
    }
    io.emit('users-changed');
    res.json({ username, bio });
  }));

  // Удаление аккаунта: стираются профиль, аватарка, обои, все сообщения и фото пользователя
  app.delete('/api/me', auth, wrap(async (req, res) => {
    const id = req.user.id;
    const b = req.body || {};
    const t = tries.get(id);
    if (t && Date.now() - t.t < 15 * 60 * 1000 && t.n >= 5) return res.status(429).json({ error: 'Слишком много попыток. Подожди 15 минут' });
    const u = (await q('SELECT username, password_hash FROM users WHERE id = $1', [id])).rows[0];
    if (String(b.confirm || '') !== u.username) return res.status(400).json({ error: 'Имя введено неверно' });
    if (u.password_hash && !(await bcrypt.compare(String(b.password || ''), u.password_hash))) {
      tries.set(id, { n: (t && Date.now() - t.t < 15 * 60 * 1000 ? t.n : 0) + 1, t: t ? t.t : Date.now() });
      return res.status(400).json({ error: 'Пароль неверный' });
    }
    tries.delete(id);

    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      // группы, которыми он владел: передаём следующему участнику или удаляем, если больше никого нет
      await c.query(
        `UPDATE chat_groups g SET owner_id = (
           SELECT user_id FROM group_members WHERE group_id = g.id AND user_id <> $1 ORDER BY joined_at LIMIT 1)
         WHERE g.owner_id = $1 AND EXISTS (SELECT 1 FROM group_members WHERE group_id = g.id AND user_id <> $1)`,
        [id]
      );
      await c.query('DELETE FROM messages WHERE group_id IN (SELECT id FROM chat_groups WHERE owner_id = $1)', [id]);
      await c.query('DELETE FROM chat_groups WHERE owner_id = $1', [id]);
      await c.query('DELETE FROM group_members WHERE user_id = $1 OR group_id NOT IN (SELECT id FROM chat_groups)', [id]);
      await c.query('DELETE FROM messages WHERE from_id = $1 OR to_id = $1', [id]);
      await c.query('DELETE FROM post_likes WHERE user_id = $1 OR post_id IN (SELECT id FROM posts WHERE user_id = $1)', [id]);
      await c.query('DELETE FROM post_comments WHERE user_id = $1 OR post_id IN (SELECT id FROM posts WHERE user_id = $1)', [id]);
      await c.query('DELETE FROM posts WHERE user_id = $1', [id]);
      await c.query('DELETE FROM game_saves WHERE user_id = $1', [id]);
      await c.query('DELETE FROM chess_games WHERE white_id = $1 OR black_id = $1', [id]);
      await c.query('DELETE FROM stickers WHERE pack_id IN (SELECT id FROM sticker_packs WHERE owner_id = $1)', [id]);
      await c.query('DELETE FROM user_packs WHERE user_id = $1 OR pack_id IN (SELECT id FROM sticker_packs WHERE owner_id = $1)', [id]);
      await c.query('DELETE FROM sticker_packs WHERE owner_id = $1', [id]);
      await c.query('DELETE FROM user_gifs WHERE user_id = $1', [id]);
      await c.query('DELETE FROM login_codes WHERE email = (SELECT email FROM users WHERE id = $1)', [id]);
      await c.query('DELETE FROM users WHERE id = $1', [id]);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
    io.in('user:' + id).disconnectSockets(true);
    io.emit('users-changed');   // у остальных обновится список чатов
    res.json({ ok: true });
  }));
};
