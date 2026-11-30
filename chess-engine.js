// Шахматный движок: правила (рокировка, взятие на проходе, превращение, мат и пат) и компьютерный соперник.
// Доска: 64 клетки, индекс 0 = a8, 63 = h1. Фигуры: PNBRQK (белые) и pnbrqk (чёрные), пустая клетка = ''
(function (root) {
  const FILES = 'abcdefgh';
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]], ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const sqName = (i) => FILES[i & 7] + (8 - (i >> 3));
  const sqIndex = (n) => FILES.indexOf(n[0]) + (8 - Number(n[1])) * 8;
  const isWhite = (p) => p !== '' && p === p.toUpperCase();

  function fromFen(fen) {
    const [pos, turn, cast, ep, half, full] = fen.trim().split(/\s+/);
    const b = [];
    for (const ch of pos) {
      if (ch === '/') continue;
      if (ch >= '1' && ch <= '8') for (let k = 0; k < Number(ch); k++) b.push(''); else b.push(ch);
    }
    return { b, turn: turn || 'w', cast: !cast || cast === '-' ? '' : cast, ep: ep && ep !== '-' ? sqIndex(ep) : -1, half: Number(half) || 0, full: Number(full) || 1 };
  }

  function toFen(s) {
    let out = '';
    for (let r = 0; r < 8; r++) {
      let e = 0;
      for (let c = 0; c < 8; c++) {
        const p = s.b[r * 8 + c];
        if (!p) e++; else { if (e) { out += e; e = 0; } out += p; }
      }
      if (e) out += e;
      if (r < 7) out += '/';
    }
    return out + ' ' + s.turn + ' ' + (s.cast || '-') + ' ' + (s.ep >= 0 ? sqName(s.ep) : '-') + ' ' + s.half + ' ' + s.full;
  }

  // Бьёт ли сторона `by` клетку sq
  function attacked(b, sq, by) {
    const r = sq >> 3, c = sq & 7, W = by === 'w';
    const pr = W ? r + 1 : r - 1, pawn = W ? 'P' : 'p';
    for (const dc of [-1, 1]) {
      const cc = c + dc;
      if (pr >= 0 && pr < 8 && cc >= 0 && cc < 8 && b[pr * 8 + cc] === pawn) return true;
    }
    const kn = W ? 'N' : 'n', kg = W ? 'K' : 'k';
    for (const [dr, dc] of KN) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === kn) return true; }
    for (const [dr, dc] of KG) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === kg) return true; }
    const sl = (dirs, a, q) => {
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const p = b[rr * 8 + cc];
          if (p) { if (p === a || p === q) return true; break; }
          rr += dr; cc += dc;
        }
      }
      return false;
    };
    return sl(DIAG, W ? 'B' : 'b', W ? 'Q' : 'q') || sl(ORTH, W ? 'R' : 'r', W ? 'Q' : 'q');
  }

  const kingSq = (b, color) => b.indexOf(color === 'w' ? 'K' : 'k');
  const inCheckB = (b, color) => { const k = kingSq(b, color); return k >= 0 && attacked(b, k, color === 'w' ? 'b' : 'w'); };
  const inCheck = (s, color) => inCheckB(s.b, color || s.turn);

  // Все ходы без проверки, не оставляет ли ход своего короля под шахом
  function pseudoMoves(s) {
    const { b, turn } = s, W = turn === 'w', moves = [];
    const mine = (p) => p !== '' && isWhite(p) === W, theirs = (p) => p !== '' && isWhite(p) !== W;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!mine(p)) continue;
      const r = i >> 3, c = i & 7, t = p.toLowerCase();
      if (t === 'p') {
        const dir = W ? -1 : 1, start = W ? 6 : 1, last = W ? 0 : 7, r1 = r + dir;
        const add = (to, extra) => {
          if ((to >> 3) === last) for (const pr of ['q', 'r', 'b', 'n']) moves.push({ f: i, t: to, p: pr, ...extra });
          else moves.push({ f: i, t: to, ...extra });
        };
        if (r1 >= 0 && r1 < 8 && !b[r1 * 8 + c]) {
          add(r1 * 8 + c);
          if (r === start && !b[(r + 2 * dir) * 8 + c]) moves.push({ f: i, t: (r + 2 * dir) * 8 + c });
        }
        for (const dc of [-1, 1]) {
          const cc = c + dc;
          if (cc < 0 || cc > 7 || r1 < 0 || r1 > 7) continue;
          const to = r1 * 8 + cc;
          if (theirs(b[to])) add(to);
          else if (to === s.ep && !b[to]) moves.push({ f: i, t: to, e: true });
        }
      } else if (t === 'n' || t === 'k') {
        for (const [dr, dc] of t === 'n' ? KN : KG) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
          if (!mine(b[rr * 8 + cc])) moves.push({ f: i, t: rr * 8 + cc });
        }
        if (t === 'k') {
          const opp = W ? 'b' : 'w', home = W ? 60 : 4;
          if (i === home && !attacked(b, home, opp)) {
            const K = W ? 'K' : 'k', Q = W ? 'Q' : 'q', R = W ? 'R' : 'r';
            if (s.cast.includes(K) && b[home + 3] === R && !b[home + 1] && !b[home + 2] && !attacked(b, home + 1, opp) && !attacked(b, home + 2, opp)) moves.push({ f: i, t: home + 2, k: 'K' });
            if (s.cast.includes(Q) && b[home - 4] === R && !b[home - 1] && !b[home - 2] && !b[home - 3] && !attacked(b, home - 1, opp) && !attacked(b, home - 2, opp)) moves.push({ f: i, t: home - 2, k: 'Q' });
          }
        }
      } else {
        const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : DIAG.concat(ORTH);
        for (const [dr, dc] of dirs) {
          let rr = r + dr, cc = c + dc;
          while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
            const q = b[rr * 8 + cc];
            if (q) { if (theirs(q)) moves.push({ f: i, t: rr * 8 + cc }); break; }
            moves.push({ f: i, t: rr * 8 + cc });
            rr += dr; cc += dc;
          }
        }
      }
    }
    return moves;
  }

  function make(s, m) {
    const b = s.b.slice(), p = b[m.f], W = s.turn === 'w';
    const cap = b[m.t];
    b[m.t] = m.p ? (W ? m.p.toUpperCase() : m.p) : p;
    b[m.f] = '';
    if (m.e) b[m.t + (W ? 8 : -8)] = '';
    if (m.k === 'K') { b[m.t - 1] = b[m.t + 1]; b[m.t + 1] = ''; }
    if (m.k === 'Q') { b[m.t + 1] = b[m.t - 2]; b[m.t - 2] = ''; }
    let cast = s.cast;
    const drop = (x) => { cast = cast.split(x).join(''); };
    if (p === 'K') { drop('K'); drop('Q'); }
    if (p === 'k') { drop('k'); drop('q'); }
    for (const sq of [m.f, m.t]) { if (sq === 63) drop('K'); if (sq === 56) drop('Q'); if (sq === 7) drop('k'); if (sq === 0) drop('q'); }
    const pawn = p === 'P' || p === 'p';
    return {
      b, turn: W ? 'b' : 'w', cast,
      ep: pawn && Math.abs(m.t - m.f) === 16 ? (m.f + m.t) / 2 : -1,
      half: pawn || cap || m.e ? 0 : s.half + 1,
      full: s.full + (W ? 0 : 1),
    };
  }

  function legalMoves(s) {
    return pseudoMoves(s).filter((m) => !inCheckB(make(s, m).b, s.turn));
  }

  function insufficient(b) {
    const rest = b.filter((p) => p && p.toLowerCase() !== 'k');
    if (!rest.length) return true;
    return rest.length === 1 && 'bn'.includes(rest[0].toLowerCase());
  }

  // 'ongoing' | 'checkmate' | 'stalemate' | 'draw50' | 'insufficient'
  function status(s) {
    if (!legalMoves(s).length) return inCheck(s) ? 'checkmate' : 'stalemate';
    if (s.half >= 100) return 'draw50';
    if (insufficient(s.b)) return 'insufficient';
    return 'ongoing';
  }

  /* ---------- компьютерный соперник ---------- */
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  function evaluate(s) {
    let sc = 0;
    for (let i = 0; i < 64; i++) {
      const p = s.b[i];
      if (!p) continue;
      const t = p.toLowerCase(), r = i >> 3, c = i & 7;
      let v = VAL[t];
      const centre = 3.5 - Math.max(Math.abs(c - 3.5), Math.abs(r - 3.5)) / 1;
      if (t === 'n' || t === 'b') v += centre * 8;
      if (t === 'p') { const adv = isWhite(p) ? 6 - r : r - 1; v += adv * 6 + (c > 1 && c < 6 ? centre * 2 : 0); }
      if (t === 'k') v -= (isWhite(p) ? 0 : 0);
      sc += isWhite(p) ? v : -v;
    }
    return s.turn === 'w' ? sc : -sc;
  }
  const order = (s, ms) => ms.map((m) => {
    const cap = s.b[m.t] || (m.e ? 'p' : '');
    return [m, (cap ? 10 * VAL[cap.toLowerCase()] - VAL[s.b[m.f].toLowerCase()] / 10 : 0) + (m.p ? 800 : 0)];
  }).sort((a, b) => b[1] - a[1]).map((x) => x[0]);

  let nodes = 0;
  function quiesce(s, alpha, beta, depth) {
    nodes++;
    const stand = evaluate(s);
    if (depth === 0) return stand;
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    const caps = order(s, pseudoMoves(s).filter((m) => s.b[m.t] || m.e));
    for (const m of caps) {
      const n = make(s, m);
      if (inCheckB(n.b, s.turn)) continue;
      const sc = -quiesce(n, -beta, -alpha, depth - 1);
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }
  function negamax(s, depth, alpha, beta, ply) {
    if (depth === 0) return quiesce(s, alpha, beta, 4);
    nodes++;
    let any = false;
    for (const m of order(s, pseudoMoves(s))) {
      const n = make(s, m);
      if (inCheckB(n.b, s.turn)) continue;
      any = true;
      const sc = -negamax(n, depth - 1, -beta, -alpha, ply + 1);
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    if (!any) return inCheck(s) ? -100000 + ply : 0;
    return alpha;
  }
  // Лучший ход на заданную глубину; noise > 0 добавляет случайность (для лёгкого уровня)
  function search(s, depth, noise) {
    const moves = order(s, legalMoves(s));
    if (!moves.length) return null;
    let best = null, bestScore = -Infinity;
    nodes = 0;
    for (const m of moves) {
      const sc = -negamax(make(s, m), depth - 1, -Infinity, Infinity, 1) + (noise ? Math.random() * noise : 0);
      if (sc > bestScore) { bestScore = sc; best = m; }
    }
    return best;
  }

  const moveStr = (m) => sqName(m.f) + sqName(m.t) + (m.p || '');
  const api = { START, fromFen, toFen, legalMoves, make, inCheck, status, search, sqName, sqIndex, moveStr, isWhite };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Chess = api;
})(typeof window !== 'undefined' ? window : globalThis);
// END
