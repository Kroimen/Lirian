// Кликер: жми на звезду, покупай улучшения, звёзды капают сами
GAMES.clicker = {
  title: 'Кликер', icon: '⭐', desc: 'Жми на звезду и покупай улучшения', unit: 'звёзд',
  async start(root) {
    const UPS = [
      { name: 'Сильный палец', desc: '+1 за клик', base: 15, click: 1 },
      { name: 'Золотой палец', desc: '+10 за клик', base: 400, click: 10 },
      { name: 'Автокликер', desc: '+1 в секунду', base: 60, sec: 1 },
      { name: 'Звёздная ферма', desc: '+12 в секунду', base: 800, sec: 12 },
    ];
    const saved = await gameLoad('clicker');
    if (activeGame !== 'clicker') return;
    let s = { stars: 0, total: 0, up: [0, 0, 0, 0], last: Date.now() };
    try { Object.assign(s, JSON.parse(saved.data || '{}')); } catch { /* новая игра */ }
    const cost = (i) => Math.floor(UPS[i].base * Math.pow(1.15, s.up[i]));
    const perClick = () => 1 + UPS.reduce((a, u, i) => a + (u.click || 0) * s.up[i], 0);
    const perSec = () => UPS.reduce((a, u, i) => a + (u.sec || 0) * s.up[i], 0);
    const fmt = (n) => Math.floor(n).toLocaleString('ru-RU');

    // пока тебя не было, ферма работала (не больше часа)
    const away = Math.min((Date.now() - (s.last || Date.now())) / 1000, 3600) * perSec();
    if (away >= 1) { s.stars += away; s.total += away; toast('Пока тебя не было: +' + fmt(away) + ' ⭐'); }
    let dirty = away >= 1;

    const box = el('div', 'game-box clicker');
    const count = el('div', 'clk-count'), rate = el('div', 'sub');
    const star = el('button', 'clk-star', '⭐');
    star.type = 'button';
    const list = el('div', 'clk-ups');
    box.append(count, rate, star, list);
    root.append(box);

    const rows = UPS.map((u, i) => {
      const row = el('div', 'clk-up'), info = el('div', 'n'), btn = el('button', 'pbtn primary');
      btn.type = 'button';
      info.append(el('b', null, u.name), el('div', 'sub', u.desc));
      const lvl = el('span', 'sub');
      info.append(lvl);
      btn.onclick = () => { if (s.stars >= cost(i)) { s.stars -= cost(i); s.up[i]++; dirty = true; paint(); } };
      row.append(info, btn);
      list.append(row);
      return { btn, lvl };
    });

    function paint() {
      count.textContent = fmt(s.stars) + ' ⭐';
      rate.textContent = '+' + perClick() + ' за клик · +' + perSec() + ' в секунду';
      rows.forEach((r, i) => { r.btn.textContent = fmt(cost(i)) + ' ⭐'; r.btn.disabled = s.stars < cost(i); r.lvl.textContent = ' · куплено: ' + s.up[i]; });
    }
    star.onpointerdown = (e) => {
      e.preventDefault();
      const gain = perClick();
      s.stars += gain; s.total += gain; dirty = true;
      const f = el('span', 'clk-float', '+' + gain);
      f.style.left = (30 + Math.random() * 40) + '%';
      box.append(f);
      setTimeout(() => f.remove(), 700);
      paint();
    };
    const save = () => { if (!dirty) return; dirty = false; s.last = Date.now(); gameSave('clicker', s, s.total); };
    const tick = setInterval(() => { const g = perSec() / 10; if (g) { s.stars += g; s.total += g; dirty = true; paint(); } }, 100);
    const saver = setInterval(save, 5000);
    paint();
    this.stop = () => { clearInterval(tick); clearInterval(saver); dirty = true; save(); };
    this.pause = save;
  },
};
// END
