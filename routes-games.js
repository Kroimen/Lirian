// Игры: сохранения прогресса (синхронизируются между устройствами) и рейтинг друзей
const GAMES = ['clicker', 'tama', 'flappy', 'chess', 'checkers'];

module.exports = function ({ app, q, auth, wrap }) {
  const known = (g) => GAMES.includes(g);

  app.get('/api/games/:game', auth, wrap(async (req, res) => {
    if (!known(req.params.game)) return res.status(404).json({ error: 'Такой игры нет' });
    const r = await q('SELECT data, score::text AS score FROM game_saves WHERE user_id = $1 AND game = $2', [req.user.id, req.params.game]);
    res.json(r.rows[0] || { data: '', score: '0' });
  }));

  // Рекорд только растёт (GREATEST), сохранение целиком заменяется
  app.put('/api/games/:game', auth, wrap(async (req, res) => {
    if (!known(req.params.game)) return res.status(404).json({ error: 'Такой игры нет' });
    const b = req.body || {};
    const data = String(b.data == null ? '' : b.data).slice(0, 20000);
    const score = Math.max(0, Math.min(1e12, Math.floor(Number(b.score) || 0)));
    await q(
      `INSERT INTO game_saves (user_id, game, data, score) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, game) DO UPDATE
       SET data = EXCLUDED.data, score = GREATEST(game_saves.score, EXCLUDED.score), updated_at = now()`,
      [req.user.id, req.params.game, data, score]
    );
    res.json({ ok: true });
  }));

  app.get('/api/games/:game/top', auth, wrap(async (req, res) => {
    if (!known(req.params.game)) return res.status(404).json({ error: 'Такой игры нет' });
    const r = await q(
      `SELECT u.username, g.score::text AS score FROM game_saves g JOIN users u ON u.id = g.user_id
       WHERE g.game = $1 AND g.score > 0 AND NOT u.banned ORDER BY g.score DESC LIMIT 10`,
      [req.params.game]
    );
    res.json(r.rows);
  }));
};
