// Шахматы онлайн с друзьями: приглашения, список партий, ходы через сервер (сервер проверяет каждый ход)
const ChessOnline = (() => {
  const C = Chess;
  const GL = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟\uFE0E' };
  let box = null, back = null, alive = false, view = '', cur = null, sel = -1, targets = [], flipped = false, boardEl, statusEl, wrap;

  const myColor = (g) => (g.white_id === me.id ? 'w' : 'b');
  const oppName = (g) => (g.white_id === me.id ? g.black : g.white);
  const lastMove = (g) => {
    const m = (g.moves || '').split(' ').filter(Boolean).pop();
    return m ? [C.sqIndex(m.slice(0, 2)), C.sqIndex(m.slice(2, 4))] : null;
  };
  const resultText = (g) => {
    if (g.result === '1/2-1/2') return 'ничья';
    const winner = g.result === '1-0' ? g.white_id : g.black_id;
    return (winner === me.id ? 'ты победил(а)' : 'победил(а) ' + (winner === g.white_id ? g.white : g.black)) + (g.reason === 'resign' ? ' (сдача)' : '');
  };
  const fail = (e) => toast(e.message);

  /* ---------- список партий ---------- */
  async function lobby() {
    if (!alive) return;
    view = 'lobby'; cur = null; box.innerHTML = '';
    const head = el('div', 'chess-head');
    const b = el('button', 'icon-btn', '←');
    b.type = 'button';
    b.onclick = () => { alive = false; back(); };
    const add = el('button', 'pbtn primary', '＋ Новая партия');
    add.type = 'button';
    add.onclick = newGame;
    head.append(b, el('div', 'view-title', 'Партии с друзьями'), add);
    const list = el('div', 'chess-list');
    box.append(head, list);
    let games = [];
    try { games = await api('chess/games'); } catch (e) { list.append(el('div', 'list-empty', e.message)); return; }
    if (!alive || view !== 'lobby') return;
    if (!games.length) list.append(el('div', 'list-empty', 'Партий пока нет. Нажми «＋ Новая партия» и позови друга'));
    games.forEach((g) => list.append(row(g)));
  }

  function row(g) {
    const r = el('div', 'chess-row'), info = el('div', 'n'), who = oppName(g);
    const btn = (txt, fn, primary) => {
      const x = el('button', 'pbtn' + (primary ? ' primary' : ''), txt);
      x.type = 'button';
      x.onclick = (e) => { e.stopPropagation(); fn(); };
      return x;
    };
    const del = () => api('chess/games/' + g.id, { method: 'DELETE' }).then(lobby, fail);
    const btns = [];
    if (g.status === 'invite') {
      if (g.inviter_id === me.id) { info.append(el('b', null, who), el('div', 'sub', 'ждём ответа')); btns.push(btn('Отменить', del)); }
      else {
        info.append(el('b', null, who + ' зовёт тебя играть'), el('div', 'sub', 'ты будешь играть ' + (myColor(g) === 'w' ? 'белыми' : 'чёрными')));
        btns.push(btn('Принять', () => api('chess/games/' + g.id + '/accept', { method: 'POST' }).then(() => openGame(g.id), fail), true), btn('Отказаться', del));
      }
    } else if (g.status === 'active') {
      const mineTurn = g.turn === myColor(g);
      info.append(el('b', null, who), el('div', 'sub', mineTurn ? 'твой ход' : 'ход соперника'));
      if (mineTurn) r.classList.add('turn');
      r.onclick = () => openGame(g.id);
    } else {
      info.append(el('b', null, who), el('div', 'sub', resultText(g)));
      btns.push(btn('Убрать', del));
      r.onclick = () => openGame(g.id);
    }
    r.append(info, ...btns);
    return r;
  }

  /* ---------- новая партия ---------- */
  function newGame() {
    view = 'new'; box.innerHTML = '';
    box.append(el('div', 'chess-title', 'Кого позвать играть?'));
    const list = el('div', 'pick-list');
    const friends = users.filter((u) => u.id > 0 && !isSelf(u));
    if (!friends.length) list.append(el('div', 'list-empty', 'Пока некого звать: друзья ещё не зарегистрировались'));
    friends.forEach((u) => {
      const label = el('label', 'pick-row'), rb = document.createElement('input');
      rb.type = 'radio'; rb.name = 'opp'; rb.value = u.id;
      label.append(rb, makeAvatar(u, false), el('span', 'n', u.username + (u.handle ? ' @' + u.handle : '')));
      list.append(label);
    });
    let color = 'r';
    const seg = el('div', 'seg');
    [['w', 'Белыми'], ['b', 'Чёрными'], ['r', 'Случайно']].forEach(([v, t]) => {
      const x = el('button', v === color ? 'on' : '', t);
      x.type = 'button';
      x.onclick = () => { color = v; [...seg.children].forEach((c) => c.classList.toggle('on', c === x)); };
      seg.append(x);
    });
    const go = el('button', 'pbtn primary', 'Позвать');
    go.type = 'button';
    go.onclick = async () => {
      const pick = list.querySelector('input:checked');
      if (!pick) return toast('Выбери друга');
      try { await api('chess/games', { method: 'POST', body: { opponent: Number(pick.value), color } }); lobby(); } catch (e) { fail(e); }
    };
    const cancel = el('button', 'pbtn ghost', 'Назад');
    cancel.type = 'button';
    cancel.onclick = lobby;
    box.append(list, el('div', 'sub', 'Твой цвет'), seg, go, cancel);
  }

  /* ---------- партия ---------- */
  async function openGame(id) {
    try { cur = await api('chess/games/' + id); } catch (e) { fail(e); return lobby(); }
    view = 'board'; sel = -1; targets = []; flipped = myColor(cur) === 'b';
    box.innerHTML = '';
    statusEl = el('div', 'chess-status');
    wrap = el('div', 'chess-wrap');
    boardEl = el('div', 'chess-board');
    wrap.append(boardEl);
    const ctl = el('div', 'chess-ctl');
    const btn = (txt, fn) => { const b = el('button', 'pbtn', txt); b.type = 'button'; b.onclick = fn; ctl.append(b); };
    btn('← К партиям', lobby);
    btn('🔄 Перевернуть', () => { flipped = !flipped; paint(); });
    btn('🏳 Сдаться', async () => {
      if (cur.status !== 'active' || !confirm('Сдаться в этой партии?')) return;
      try { cur = await api('chess/games/' + cur.id + '/resign', { method: 'POST' }); paint(); } catch (e) { fail(e); }
    });
    box.append(el('div', 'sub', 'Играешь ' + (myColor(cur) === 'w' ? 'белыми' : 'чёрными') + ' против ' + oppName(cur)), statusEl, wrap, ctl);
    paint();
  }

  function statusText(s) {
    if (cur.status === 'invite') return 'Партия ещё не началась';
    if (cur.status === 'finished') return cur.result === '1/2-1/2' ? 'Ничья' : 'Партия окончена: ' + resultText(cur);
    return (s.turn === myColor(cur) ? 'Твой ход' : 'Ход соперника: ' + oppName(cur)) + (C.inCheck(s) ? ' · Шах!' : '');
  }

  function paint() {
    const s = C.fromFen(cur.fen), lm = lastMove(cur);
    const kingAt = C.inCheck(s) ? s.b.indexOf(s.turn === 'w' ? 'K' : 'k') : -1;
    boardEl.innerHTML = '';
    for (let k = 0; k < 64; k++) {
      const i = flipped ? 63 - k : k, r = i >> 3, c = i & 7;
      const sq = el('div', 'sq ' + ((r + c) % 2 ? 'dark' : 'light'));
      sq.dataset.i = i;
      if (lm && (i === lm[0] || i === lm[1])) sq.classList.add('last');
      if (i === sel) sq.classList.add('sel');
      if (i === kingAt) sq.classList.add('chk');
      if (targets.includes(i)) sq.classList.add('tgt', s.b[i] ? 'cap' : 'x');
      const p = s.b[i];
      if (p) sq.append(el('span', 'pc ' + (C.isWhite(p) ? 'w' : 'b'), GL[p.toUpperCase()]));
      sq.onclick = () => onSquare(i);
      boardEl.append(sq);
    }
    statusEl.textContent = statusText(s);
  }

  const choosePromo = (color) => new Promise((res) => {
    const ov = el('div', 'promo');
    ['q', 'r', 'b', 'n'].forEach((p) => {
      const b = el('button', 'pc ' + color, GL[p.toUpperCase()]);
      b.type = 'button';
      b.onclick = () => { ov.remove(); res(p); };
      ov.append(b);
    });
    wrap.append(ov);
  });

  async function onSquare(i) {
    if (!cur || cur.status !== 'active') return;
    const s = C.fromFen(cur.fen);
    if (s.turn !== myColor(cur)) return;
    const legal = C.legalMoves(s);
    if (sel >= 0) {
      const ms = legal.filter((m) => m.f === sel && m.t === i);
      if (ms.length) {
        let m = ms[0];
        if (m.p) { const p = await choosePromo(s.turn); m = ms.find((x) => x.p === p) || m; }
        sel = -1; targets = [];
        try {
          cur = await api('chess/games/' + cur.id + '/move', { method: 'POST', body: { from: C.sqName(m.f), to: C.sqName(m.t), promo: m.p || '' } });
        } catch (e) { fail(e); try { cur = await api('chess/games/' + cur.id); } catch { /* оставим как есть */ } }
        return paint();
      }
    }
    const p = s.b[i];
    if (p && C.isWhite(p) === (s.turn === 'w')) { sel = i; targets = legal.filter((m) => m.f === i).map((m) => m.t); } else { sel = -1; targets = []; }
    paint();
  }

  /* ---------- обновления с сервера ---------- */
  // true, если экран онлайн-шахмат открыт и сам обновился
  async function handle(d) {
    if (!alive) return false;
    if (view === 'board' && cur && d.id === cur.id) {
      try { cur = await api('chess/games/' + cur.id); sel = -1; targets = []; paint(); } catch { lobby(); }
      return true;
    }
    if (view === 'lobby') { lobby(); return true; }
    return view === 'new';
  }

  return {
    open(b, onBack) { box = b; back = onBack; alive = true; lobby(); },
    close() { alive = false; },
    handle,
  };
})();

// Сообщение от сервера: что-то изменилось в онлайн-партиях
function onChessUpdate(d) {
  Promise.resolve(ChessOnline.handle(d)).then((handled) => {
    if (!handled && d.by !== me.id) $('tabGamesDot').classList.remove('hidden');
  });
}
// END
