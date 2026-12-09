// Русские шашки: обязательное взятие (в любую сторону), длинная дамка, превращение прямо во время взятия,
// побитые фигуры снимаются после хода (нельзя бить одну и ту же дважды). Плюс компьютерный соперник.
// Доска: 64 клетки, индекс 0 = a8, 63 = h1. Играют на тёмных клетках ((ряд + столбец) нечётное).
// Фигуры: w, b (простые белые и чёрные), W, B (дамки), пустая клетка = ''
(function (root) {
  const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const FILES = 'abcdefgh';
  const sqName = (i) => FILES[i & 7] + (8 - (i >> 3));
  const sqIndex = (n) => FILES.indexOf(n[0]) + (8 - Number(n[1])) * 8;
  const owner = (p) => (p === 'w' || p === 'W' ? 'w' : p === 'b' || p === 'B' ? 'b' : '');
  const isKing = (p) => p === 'W' || p === 'B';
  const inb = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

  function start() {
    const b = Array(64).fill('');
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) { if (r < 3) b[r * 8 + c] = 'b'; else if (r > 4) b[r * 8 + c] = 'w'; }
    return { b, turn: 'w', quiet: 0 };   // quiet: сколько полуходов подряд двигались только дамки без взятий
  }
  const toStr = (s) => s.b.map((p) => p || '.').join('') + ' ' + s.turn + ' ' + s.quiet;
  function fromStr(str) {
    const [b, t, q] = String(str).trim().split(' ');
    return { b: Array.from(b).map((c) => (c === '.' ? '' : c)), turn: t || 'w', quiet: Number(q) || 0 };
  }

  // Все полные цепочки взятий фигурой с клетки from. Бить можно во все стороны, цепочку нужно довести до конца
  function chains(b, from) {
    const piece = b[from], me = owner(piece);
    const free = (i) => b[i] === '' || i === from;   // стартовая клетка уже свободна, побитые фигуры ещё стоят и мешают
    function walk(pos, king, path, caps) {
      const out = [], r0 = pos >> 3, c0 = pos & 7;
      for (const [dr, dc] of DIRS) {
        if (!king) {
          const lr = r0 + 2 * dr, lc = c0 + 2 * dc;
          if (!inb(lr, lc)) continue;
          const mid = (r0 + dr) * 8 + (c0 + dc), land = lr * 8 + lc;
          if (!b[mid] || owner(b[mid]) === me || caps.includes(mid) || !free(land)) continue;
          const promo = (me === 'w' && lr === 0) || (me === 'b' && lr === 7);   // дошла до края: дальше бьёт как дамка
          out.push(...walk(land, promo, path.concat(land), caps.concat(mid)));
        } else {
          let r = r0 + dr, c = c0 + dc;
          while (inb(r, c) && free(r * 8 + c)) { r += dr; c += dc; }
          if (!inb(r, c)) continue;
          const mid = r * 8 + c;
          if (!b[mid] || owner(b[mid]) === me || caps.includes(mid)) continue;
          const lands = [];
          r += dr; c += dc;
          while (inb(r, c) && free(r * 8 + c)) { lands.push(r * 8 + c); r += dr; c += dc; }
          if (!lands.length) continue;
          const subs = lands.map((l) => walk(l, true, path.concat(l), caps.concat(mid)));
          // если с какого-то поля можно бить дальше, остановиться на поле без продолжения нельзя
          const cont = subs.filter((sq) => sq.some((m) => m.caps.length > caps.length + 1));
          (cont.length ? cont : subs).forEach((sq) => out.push(...sq));
        }
      }
      return out.length ? out : [{ path, caps, king }];
    }
    return walk(from, isKing(piece), [from], []).filter((m) => m.caps.length > 0);
  }

  function simple(b, from) {
    const p = b[from], me = owner(p), out = [], r0 = from >> 3, c0 = from & 7;
    for (const [dr, dc] of DIRS) {
      if (!isKing(p) && dr !== (me === 'w' ? -1 : 1)) continue;   // простые ходят только вперёд
      let r = r0 + dr, c = c0 + dc;
      while (inb(r, c) && !b[r * 8 + c]) {
        const to = r * 8 + c;
        out.push({ from, to, path: [from, to], caps: [], king: isKing(p) || (me === 'w' ? r === 0 : r === 7) });
        if (!isKing(p)) break;
        r += dr; c += dc;
      }
    }
    return out;
  }

  // Ход: { from, to, path: [клетки по порядку], caps: [побитые клетки], king: станет ли дамкой }. Взятие обязательно
  function legalMoves(s) {
    const caps = [];
    for (let i = 0; i < 64; i++) {
      if (owner(s.b[i]) !== s.turn) continue;
      for (const ch of chains(s.b, i)) caps.push({ from: i, to: ch.path[ch.path.length - 1], path: ch.path, caps: ch.caps, king: ch.king });
    }
    if (caps.length) return caps;
    const out = [];
    for (let i = 0; i < 64; i++) if (owner(s.b[i]) === s.turn) out.push(...simple(s.b, i));
    return out;
  }

  function make(s, m) {
    const b = s.b.slice(), p = b[m.from];
    for (const i of m.caps) b[i] = '';
    b[m.from] = '';
    b[m.to] = m.king ? p.toUpperCase() : p;
    return { b, turn: s.turn === 'w' ? 'b' : 'w', quiet: m.caps.length || !isKing(p) ? 0 : s.quiet + 1 };
  }

  // 'ongoing' | 'loss' (проиграл тот, чей ход: нет фигур или ходов) | 'draw' (15 ходов дамками без взятий)
  function status(s) {
    if (!legalMoves(s).length) return 'loss';
    return s.quiet >= 30 ? 'draw' : 'ongoing';
  }

  /* ---------- компьютерный соперник ---------- */
  function evaluate(s) {
    let sc = 0;
    for (let i = 0; i < 64; i++) {
      const p = s.b[i];
      if (!p) continue;
      const r = i >> 3, c = i & 7, w = owner(p) === 'w', centre = 3.5 - Math.max(Math.abs(c - 3.5), Math.abs(r - 3.5));
      let v;
      if (isKing(p)) v = 330 + centre * 3;
      else { const adv = w ? 7 - r : r; v = 100 + adv * 4 + (adv === 0 ? 8 : 0) + centre; }
      sc += w ? v : -v;
    }
    return s.turn === 'w' ? sc : -sc;
  }
  const TIMEOUT = {};
  let deadline = Infinity, nodes = 0;
  function negamax(s, depth, alpha, beta, ply) {
    if ((++nodes & 1023) === 0 && Date.now() > deadline) throw TIMEOUT;   // время на ход вышло
    const moves = legalMoves(s);
    if (!moves.length) return -100000 + ply;
    if (s.quiet >= 30) return 0;
    if (depth <= 0 && (!moves[0].caps.length || ply > 24)) return evaluate(s);   // взятие обязательно, поэтому доигрываем размены
    moves.sort((a, b) => b.caps.length - a.caps.length);
    let best = -Infinity;
    for (const m of moves) {
      const sc = -negamax(make(s, m), depth - 1, -beta, -alpha, ply + 1);
      if (sc > best) best = sc;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }
  function pick(s, moves, depth, noise) {
    let best = null, bestScore = -Infinity;
    for (const m of moves) {
      const sc = -negamax(make(s, m), depth - 1, -Infinity, Infinity, 1) + (noise ? Math.random() * noise : 0);
      if (sc > bestScore) { bestScore = sc; best = m; }
    }
    return best;
  }
  // Лучший ход на заданную глубину; noise > 0 добавляет случайность (лёгкий уровень).
  // Если задан ms, глубина растёт по шагам, пока не кончится время, и берётся результат последней полной глубины:
  // так компьютер отвечает примерно за одно и то же время и на слабом телефоне
  function search(s, depth, noise, ms) {
    const moves = legalMoves(s);
    if (!moves.length) return null;
    moves.sort((a, b) => b.caps.length - a.caps.length);
    if (!ms) return pick(s, moves, depth, noise);
    deadline = Date.now() + ms;
    let best = moves[0];
    try {
      for (let d = 1; d <= depth; d++) best = pick(s, moves, d, noise);
    } catch (e) {
      if (e !== TIMEOUT) throw e;
    } finally { deadline = Infinity; }
    return best;
  }

  const moveStr = (m) => m.path.map(sqName).join(m.caps.length ? ':' : '-');
  const api = { start, toStr, fromStr, legalMoves, make, status, search, sqName, sqIndex, owner, isKing, moveStr };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Checkers = api;
})(typeof window !== 'undefined' ? window : globalThis);
// END
