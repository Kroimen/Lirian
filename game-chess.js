// Шахматы: против компьютера (три уровня) или вдвоём на одном телефоне. Партия сохраняется и продолжается на любом устройстве
GAMES.chess = {
  title: 'Шахматы', icon: '♞', desc: 'С компьютером или вдвоём на одном телефоне', unit: 'побед',
  async start(root) {
    const C = Chess;
    const saved = await gameLoad('chess');
    if (activeGame !== 'chess') return;
    let wins = Number(saved.score) || 0, g = null;
    try { g = JSON.parse(saved.data || 'null'); } catch { g = null; }
    const GL = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟\uFE0E' };
    const glyph = (p) => GL[p.toUpperCase()];
    const box = el('div', 'game-box');
    root.append(box);
    let s, hist, mode, level, human, last, flipped, sel, targets, busy, dead = false;
    const over = () => C.status(s) !== 'ongoing';
    const save = () => { g = { fen: C.toFen(s), hist: hist.slice(-80), mode, level, human, last, flipped }; gameSave('chess', g, wins); };

    /* ---------- меню ---------- */
    function menu() {
      box.innerHTML = '';
      let m = 'ai', lv = 2, col = 'w';
      const seg = (items, cur, set) => {
        const row = el('div', 'seg');
        items.forEach(([val, label]) => {
          const b = el('button', val === cur ? 'on' : '', label);
          b.type = 'button';
          b.onclick = () => { set(val); [...row.children].forEach((c) => c.classList.toggle('on', c === b)); };
          row.append(b);
        });
        return row;
      };
      box.append(el('div', 'chess-title', '♞ Шахматы'));
      const online = el('button', 'pbtn primary', '👥 Играть с другом онлайн');
      online.type = 'button';
      online.onclick = () => ChessOnline.open(box, menu);
      box.append(online);
      if (g && g.fen && C.status(C.fromFen(g.fen)) === 'ongoing') {
        const cont = el('button', 'pbtn primary', 'Продолжить партию');
        cont.type = 'button';
        cont.onclick = () => begin(g);
        box.append(cont);
      }
      box.append(el('div', 'sub', 'Новая партия'), seg([['ai', 'С компьютером'], ['two', 'Вдвоём']], m, (v) => { m = v; }),
        el('div', 'sub', 'Сложность компьютера'), seg([[1, 'Лёгкий'], [2, 'Средний'], [3, 'Сложный']], lv, (v) => { lv = v; }),
        el('div', 'sub', 'Твой цвет (против компьютера)'), seg([['w', 'Белые'], ['b', 'Чёрные']], col, (v) => { col = v; }));
      const go = el('button', 'pbtn primary', 'Играть');
      go.type = 'button';
      go.onclick = () => begin({ fen: C.START, hist: [], mode: m, level: lv, human: col, last: null, flipped: m === 'ai' && col === 'b' });
      box.append(go);
    }

    /* ---------- партия ---------- */
    let wrap, boardEl, statusEl;
    function begin(d) {
      s = C.fromFen(d.fen); hist = d.hist || []; mode = d.mode; level = d.level; human = d.human; last = d.last || null; flipped = !!d.flipped;
      sel = -1; targets = []; busy = false;
      box.innerHTML = '';
      statusEl = el('div', 'chess-status');
      wrap = el('div', 'chess-wrap');
      boardEl = el('div', 'chess-board');
      wrap.append(boardEl);
      const ctl = el('div', 'chess-ctl');
      const btn = (txt, fn) => { const b = el('button', 'pbtn', txt); b.type = 'button'; b.onclick = fn; ctl.append(b); };
      btn('↩ Отменить ход', undo);
      btn('🔄 Перевернуть', () => { flipped = !flipped; paint(); save(); });
      btn('☰ В меню', () => { if (!over() && !confirm('Партия сохранится, её можно будет продолжить. Выйти в меню?')) return; busy = false; menu(); });
      box.append(statusEl, wrap, ctl);
      paint();
      if (!over() && mode === 'ai' && s.turn !== human) aiMove();
    }

    function statusText() {
      const st = C.status(s);
      if (st === 'checkmate') {
        const w = s.turn === 'w' ? 'b' : 'w';
        return 'Мат! Победили ' + (w === 'w' ? 'белые' : 'чёрные') + (mode === 'ai' ? (w === human ? ': это ты! 🎉' : ': компьютер') : '');
      }
      if (st === 'stalemate') return 'Пат: ничья';
      if (st === 'draw50') return 'Ничья по правилу 50 ходов';
      if (st === 'insufficient') return 'Ничья: не хватает фигур для мата';
      if (busy) return 'Компьютер думает…';
      const who = mode === 'ai' ? (s.turn === human ? 'Твой ход' : 'Ход компьютера') : (s.turn === 'w' ? 'Ход белых' : 'Ход чёрных');
      return who + (C.inCheck(s) ? ' · Шах!' : '');
    }

    function paint() {
      boardEl.innerHTML = '';
      const kingAt = C.inCheck(s) ? s.b.indexOf(s.turn === 'w' ? 'K' : 'k') : -1;
      for (let k = 0; k < 64; k++) {
        const i = flipped ? 63 - k : k, r = i >> 3, c = i & 7;
        const sq = el('div', 'sq ' + ((r + c) % 2 ? 'dark' : 'light'));
        sq.dataset.i = i;
        if (last && (i === last[0] || i === last[1])) sq.classList.add('last');
        if (i === sel) sq.classList.add('sel');
        if (i === kingAt) sq.classList.add('chk');
        if (targets.includes(i)) sq.classList.add('tgt', s.b[i] ? 'cap' : 'x');
        const p = s.b[i];
        if (p) sq.append(el('span', 'pc ' + (C.isWhite(p) ? 'w' : 'b'), glyph(p)));
        sq.onclick = () => onSquare(i);
        boardEl.append(sq);
      }
      statusEl.textContent = statusText();
    }

    const choosePromo = (color) => new Promise((res) => {
      const ov = el('div', 'promo');
      ['q', 'r', 'b', 'n'].forEach((p) => {
        const b = el('button', 'pc ' + color, glyph(p));
        b.type = 'button';
        b.onclick = () => { ov.remove(); res(p); };
        ov.append(b);
      });
      wrap.append(ov);
    });

    async function onSquare(i) {
      if (busy || over() || (mode === 'ai' && s.turn !== human)) return;
      const legal = C.legalMoves(s);
      if (sel >= 0) {
        const ms = legal.filter((m) => m.f === sel && m.t === i);
        if (ms.length) {
          let m = ms[0];
          if (m.p) { const p = await choosePromo(s.turn); m = ms.find((x) => x.p === p) || m; }
          return doMove(m);
        }
      }
      const p = s.b[i];
      if (p && C.isWhite(p) === (s.turn === 'w')) { sel = i; targets = legal.filter((m) => m.f === i).map((m) => m.t); } else { sel = -1; targets = []; }
      paint();
    }

    function doMove(m) {
      hist.push(C.toFen(s));
      s = C.make(s, m);
      last = [m.f, m.t]; sel = -1; targets = [];
      const st = C.status(s);
      if (st === 'checkmate' && mode === 'ai' && s.turn !== human) wins++;
      paint();
      save();
      if (st === 'ongoing' && mode === 'ai' && s.turn !== human) aiMove();
    }

    function aiMove() {
      busy = true;
      paint();
      setTimeout(() => {
        if (dead) return;
        const m = C.search(s, level === 3 ? 3 : level === 2 ? 2 : 1, level === 1 ? 60 : level === 2 ? 10 : 0);
        busy = false;
        if (m) doMove(m); else paint();
      }, 80);
    }

    function undo() {
      if (busy || !hist.length) return;
      do { s = C.fromFen(hist.pop()); } while (mode === 'ai' && hist.length && s.turn !== human);
      last = null; sel = -1; targets = [];
      paint(); save();
    }

    menu();
    this.stop = () => { dead = true; ChessOnline.close(); if (s) save(); };
    this.pause = () => { if (s) save(); };
    this.debug = () => ({ fen: s ? C.toFen(s) : null, busy, wins });
  },
};
// END
