// Шашки (русские): с компьютером (три уровня) или вдвоём на одном телефоне. Партия сохраняется и продолжается на любом устройстве
GAMES.checkers = {
  title: 'Шашки', icon: '⚪', desc: 'Русские шашки: с компьютером или вдвоём', unit: 'побед',
  async start(root) {
    const K = Checkers;
    const saved = await gameLoad('checkers');
    if (activeGame !== 'checkers') return;
    let wins = Number(saved.score) || 0, g = null;
    try { g = JSON.parse(saved.data || 'null'); } catch { g = null; }
    const box = el('div', 'game-box');
    root.append(box);
    let s, hist, mode, level, human, last, flipped, prefix, moves, busy, boardEl, statusEl, dead = false;
    const startsWith = (path, pre) => pre.every((x, i) => path[i] === x);
    const over = () => K.status(s) !== 'ongoing';
    const save = () => { g = { st: K.toStr(s), hist: hist.slice(-60), mode, level, human, last, flipped }; gameSave('checkers', g, wins); };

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
      box.append(el('div', 'chess-title', '⚪ Шашки'));
      if (g && g.st && K.status(K.fromStr(g.st)) === 'ongoing') {
        const cont = el('button', 'pbtn primary', 'Продолжить партию');
        cont.type = 'button';
        cont.onclick = () => begin(g);
        box.append(cont);
      }
      box.append(el('div', 'sub', 'Новая партия'), seg([['ai', 'С компьютером'], ['two', 'Вдвоём']], m, (v) => { m = v; }),
        el('div', 'sub', 'Сложность компьютера'), seg([[1, 'Лёгкий'], [2, 'Средний'], [3, 'Сложный']], lv, (v) => { lv = v; }),
        el('div', 'sub', 'Твой цвет (белые ходят первыми)'), seg([['w', 'Белые'], ['b', 'Чёрные']], col, (v) => { col = v; }));
      const go = el('button', 'pbtn primary', 'Играть');
      go.type = 'button';
      go.onclick = () => begin({ st: K.toStr(K.start()), hist: [], mode: m, level: lv, human: col, last: null, flipped: m === 'ai' && col === 'b' });
      box.append(go);
    }

    /* ---------- партия ---------- */
    function begin(d) {
      s = K.fromStr(d.st); hist = d.hist || []; mode = d.mode; level = d.level; human = d.human; last = d.last || null; flipped = !!d.flipped;
      prefix = []; busy = false; moves = K.legalMoves(s);
      box.innerHTML = '';
      statusEl = el('div', 'chess-status');
      boardEl = el('div', 'chess-board');
      const wrap = el('div', 'chess-wrap');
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
      const st = K.status(s);
      if (st === 'loss') {
        const w = s.turn === 'w' ? 'b' : 'w';
        return 'Победили ' + (w === 'w' ? 'белые' : 'чёрные') + (mode === 'ai' ? (w === human ? ': это ты! 🎉' : ': компьютер') : '');
      }
      if (st === 'draw') return 'Ничья: 15 ходов дамками без взятий';
      if (busy) return 'Компьютер думает…';
      const who = mode === 'ai' ? (s.turn === human ? 'Твой ход' : 'Ход компьютера') : (s.turn === 'w' ? 'Ход белых' : 'Ход чёрных');
      return who + (moves.length && moves[0].caps.length ? ' · бить обязательно!' : '');
    }

    function paint() {
      boardEl.innerHTML = '';
      const cands = prefix.length ? moves.filter((m) => startsWith(m.path, prefix)) : [];
      const next = new Set(cands.map((m) => m.path[prefix.length]).filter((x) => x !== undefined));
      const must = !prefix.length && moves.length && moves[0].caps.length ? new Set(moves.map((m) => m.from)) : new Set();
      for (let k = 0; k < 64; k++) {
        const i = flipped ? 63 - k : k, r = i >> 3, c = i & 7;
        const sq = el('div', 'sq ' + ((r + c) % 2 ? 'dark' : 'light'));
        if (last && (i === last[0] || i === last[1])) sq.classList.add('last');
        if (prefix[0] === i) sq.classList.add('sel');
        else if (prefix.includes(i)) sq.classList.add('via');
        if (next.has(i)) sq.classList.add('tgt', 'x');
        if (must.has(i)) sq.classList.add('must');
        const p = s.b[i];
        if (p) sq.append(el('span', 'ck ' + K.owner(p) + (K.isKing(p) ? ' k' : '')));
        sq.onclick = () => onSquare(i);
        boardEl.append(sq);
      }
      statusEl.textContent = statusText();
    }

    // Ход из нескольких взятий выбирается по клеткам: нажимаешь шашку, затем каждое поле, куда она прыгает
    function onSquare(i) {
      if (busy || over() || (mode === 'ai' && s.turn !== human)) return;
      if (prefix.length) {
        const cands = moves.filter((m) => startsWith(m.path, prefix));
        if (cands.some((m) => m.path[prefix.length] === i)) {
          prefix = prefix.concat(i);
          const done = moves.find((m) => m.path.length === prefix.length && startsWith(m.path, prefix));
          if (done) return doMove(done);
          return paint();
        }
      }
      prefix = moves.some((m) => m.from === i) ? [i] : [];
      paint();
    }

    function doMove(m) {
      hist.push(K.toStr(s));
      s = K.make(s, m);
      last = [m.from, m.to]; prefix = []; moves = K.legalMoves(s);
      if (K.status(s) === 'loss' && mode === 'ai' && s.turn !== human) wins++;
      paint();
      save();
      if (!over() && mode === 'ai' && s.turn !== human) aiMove();
    }

    function aiMove() {
      busy = true;
      paint();
      setTimeout(() => {
        if (dead) return;
        const m = level === 3 ? K.search(s, 12, 0, 1500) : level === 2 ? K.search(s, 5, 4, 800) : K.search(s, 1, 60);
        busy = false;
        if (m) doMove(m); else paint();
      }, 120);
    }

    function undo() {
      if (busy || !hist.length) return;
      do { s = K.fromStr(hist.pop()); } while (mode === 'ai' && hist.length && s.turn !== human);
      last = null; prefix = []; moves = K.legalMoves(s);
      paint(); save();
    }

    menu();
    this.stop = () => { dead = true; if (s) save(); };
    this.pause = () => { if (s) save(); };
    this.debug = () => ({ st: s ? K.toStr(s) : null, busy, wins });
  },
};
// END
