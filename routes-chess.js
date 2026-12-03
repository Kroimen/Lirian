// Шахматы онлайн с друзьями: приглашения, партии, ходы. Каждый ход проверяет сервер тем же движком, что и страница
const Chess = require('./chess-engine');

module.exports = function ({ app, io, q, auth, wrap }) {
  const idOf = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
  const COLS = 'g.id, g.white_id, g.black_id, g.inviter_id, g.status, g.fen, g.moves, g.result, g.reason, g.updated_at, w.username AS white, b.username AS black';
  const FROM = 'FROM chess_games g JOIN users w ON w.id = g.white_id JOIN users b ON b.id = g.black_id';
  const shape = (g) => ({ ...g, turn: g.fen.split(' ')[1] });
  const fetchGame = async (id) => {
    const r = await q(`SELECT ${COLS} ${FROM} WHERE g.id = $1`, [id]);
    return r.rows[0] ? shape(r.rows[0]) : null;
  };
  const mine = (g, uid) => !!g && (g.white_id === uid || g.black_id === uid);
  const ping = (g, by) => io.to(['user:' + g.white_id, 'user:' + g.black_id]).emit('chess-update', { id: g.id, by });
  const notFound = (res) => res.status(404).json({ error: 'Партия не найдена' });

  app.get('/api/chess/games', auth, wrap(async (req, res) => {
    const r = await q(`SELECT ${COLS} ${FROM} WHERE g.white_id = $1 OR g.black_id = $1 ORDER BY g.updated_at DESC LIMIT 30`, [req.user.id]);
    res.json(r.rows.map((g) => { const o = shape(g); delete o.moves; return o; }));
  }));

  app.get('/api/chess/games/:id', auth, wrap(async (req, res) => {
    const g = await fetchGame(idOf(req.params.id));
    if (!mine(g, req.user.id)) return notFound(res);
    res.json(g);
  }));

  // Пригласить друга: color = 'w' | 'b' | любое другое значение (случайно)
  app.post('/api/chess/games', auth, wrap(async (req, res) => {
    const me = req.user.id, b = req.body || {};
    const opp = idOf(b.opponent);
    if (!opp || opp === me) return res.status(400).json({ error: 'Выбери друга' });
    if (!(await q('SELECT 1 FROM users WHERE id = $1 AND NOT banned', [opp])).rowCount) return res.status(404).json({ error: 'Пользователь не найден' });
    const n = (await q("SELECT count(*)::int AS n FROM chess_games WHERE (white_id = $1 OR black_id = $1) AND status IN ('invite', 'active')", [me])).rows[0].n;
    if (n >= 10) return res.status(400).json({ error: 'Одновременно можно вести не больше 10 партий' });
    const dup = await q(
      "SELECT 1 FROM chess_games WHERE status IN ('invite', 'active') AND ((white_id = $1 AND black_id = $2) OR (white_id = $2 AND black_id = $1))",
      [me, opp]
    );
    if (dup.rowCount) return res.status(400).json({ error: 'С этим другом партия уже идёт или ждёт ответа' });
    const iWhite = b.color === 'w' ? true : b.color === 'b' ? false : Math.random() < 0.5;
    const r = await q(
      'INSERT INTO chess_games (white_id, black_id, inviter_id, fen) VALUES ($1, $2, $3, $4) RETURNING id',
      [iWhite ? me : opp, iWhite ? opp : me, me, Chess.START]
    );
    const g = await fetchGame(r.rows[0].id);
    ping(g, me);
    res.json(g);
  }));

  app.post('/api/chess/games/:id/accept', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    const r = await q(
      "UPDATE chess_games SET status = 'active', updated_at = now() WHERE id = $1 AND status = 'invite' AND inviter_id <> $2 AND (white_id = $2 OR black_id = $2) RETURNING id",
      [id, req.user.id]
    );
    if (!r.rowCount) return notFound(res);
    const g = await fetchGame(id);
    ping(g, req.user.id);
    res.json(g);
  }));

  // Отказаться от приглашения, отменить своё приглашение или убрать завершённую партию из списка
  app.delete('/api/chess/games/:id', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    const r = await q(
      "DELETE FROM chess_games WHERE id = $1 AND (white_id = $2 OR black_id = $2) AND status IN ('invite', 'finished') RETURNING white_id, black_id",
      [id, req.user.id]
    );
    if (!r.rowCount) return res.status(400).json({ error: 'Идущую партию можно только сдать' });
    ping({ id, ...r.rows[0] }, req.user.id);
    res.json({ ok: true });
  }));

  app.post('/api/chess/games/:id/resign', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id);
    const r = await q(
      `UPDATE chess_games SET status = 'finished', result = CASE WHEN white_id = $2 THEN '0-1' ELSE '1-0' END, reason = 'resign', updated_at = now()
       WHERE id = $1 AND status = 'active' AND (white_id = $2 OR black_id = $2) RETURNING id`,
      [id, req.user.id]
    );
    if (!r.rowCount) return notFound(res);
    const g = await fetchGame(id);
    ping(g, req.user.id);
    res.json(g);
  }));

  app.post('/api/chess/games/:id/move', auth, wrap(async (req, res) => {
    const id = idOf(req.params.id), me = req.user.id, b = req.body || {};
    const g = await fetchGame(id);
    if (!mine(g, me)) return notFound(res);
    if (g.status !== 'active') return res.status(400).json({ error: 'Партия не идёт' });
    const s = Chess.fromFen(g.fen);
    if ((s.turn === 'w' ? g.white_id : g.black_id) !== me) return res.status(400).json({ error: 'Сейчас ход соперника' });
    const sq = /^[a-h][1-8]$/;
    if (!sq.test(String(b.from)) || !sq.test(String(b.to))) return res.status(400).json({ error: 'Неверный ход' });
    const from = Chess.sqIndex(b.from), to = Chess.sqIndex(b.to), promo = String(b.promo || '');
    const mv = Chess.legalMoves(s).find((m) => m.f === from && m.t === to && (m.p || '') === promo);
    if (!mv) return res.status(400).json({ error: 'Так ходить нельзя' });
    const n = Chess.make(s, mv), st = Chess.status(n);
    let status = 'active', result = '', reason = '';
    if (st === 'checkmate') { status = 'finished'; result = s.turn === 'w' ? '1-0' : '0-1'; reason = 'mate'; }
    else if (st !== 'ongoing') { status = 'finished'; result = '1/2-1/2'; reason = st; }
    const moves = (g.moves ? g.moves + ' ' : '') + Chess.moveStr(mv);
    const r = await q(
      "UPDATE chess_games SET fen = $1, moves = $2, status = $3, result = $4, reason = $5, updated_at = now() WHERE id = $6 AND fen = $7 AND status = 'active' RETURNING id",
      [Chess.toFen(n), moves, status, result, reason, id, g.fen]
    );
    if (!r.rowCount) return res.status(409).json({ error: 'Позиция уже изменилась, обнови партию' });
    const fresh = await fetchGame(id);
    ping(fresh, me);
    res.json(fresh);
  }));
};
