// Тамагочи: питомец живёт в реальном времени, даже когда приложение закрыто
GAMES.tama = {
  title: 'Тамагочи', icon: '🐣', desc: 'Кормить, играть, укладывать спать', unit: 'ч жизни',
  async start(root) {
    const SPECIES = ['🐱', '🐶', '🐰', '🐸', '🐧', '🐥'];
    // сколько единиц в минуту уходит, пока питомец бодрствует или спит
    const RATE = { awake: { hunger: -0.22, fun: -0.16, clean: -0.12, energy: -0.1 }, sleep: { hunger: -0.1, fun: -0.05, clean: -0.05, energy: 0.9 } };
    const saved = await gameLoad('tama');
    if (activeGame !== 'tama') return;
    let s = null;
    try { s = JSON.parse(saved.data || 'null'); } catch { s = null; }
    const clamp = (v) => Math.max(0, Math.min(100, v));
    const self = this;
    const box = el('div', 'game-box tama');
    root.append(box);
    let timer = 0, dirty = false;

    const save = () => { if (!s || !dirty) return; dirty = false; gameSave('tama', s, Math.floor((Date.now() - s.born) / 3600000)); };
    function decay(now) {
      const mins = Math.min((now - s.last) / 60000, 2880), r = s.sleeping ? RATE.sleep : RATE.awake;
      for (const k of Object.keys(r)) s[k] = clamp(s[k] + r[k] * mins);
      s.last = now;
    }

    function chooser() {
      box.innerHTML = '';
      box.append(el('div', 'tama-pet', '🥚'), el('div', 'sub', 'Выбери питомца и дай ему имя'));
      const row = el('div', 'tama-species');
      let pick = SPECIES[0];
      SPECIES.forEach((sp) => {
        const b = el('button', sp === pick ? 'on' : '', sp);
        b.type = 'button';
        b.onclick = () => { pick = sp; [...row.children].forEach((c) => c.classList.toggle('on', c === b)); };
        row.append(b);
      });
      const name = el('input', 'tama-name');
      name.placeholder = 'Имя питомца';
      name.maxLength = 16;
      const go = el('button', 'pbtn primary', 'Начать');
      go.type = 'button';
      go.onclick = () => {
        const now = Date.now();
        s = { name: name.value.trim() || 'Тамагочи', species: pick, born: now, last: now, hunger: 80, fun: 80, energy: 80, clean: 80, sleeping: false };
        dirty = true; save(); screen();
      };
      box.append(row, name, go);
    }

    function screen() {
      box.innerHTML = '';
      const pet = el('div', 'tama-pet'), info = el('div', 'tama-info'), say = el('div', 'sub tama-say');
      const bars = {};
      const barBox = el('div', 'tama-bars');
      [['hunger', '🍖 Сытость'], ['fun', '🎾 Настроение'], ['energy', '⚡ Бодрость'], ['clean', '🛁 Чистота']].forEach(([k, label]) => {
        const row = el('div', 'tama-bar'), fill = el('div', 'fill');
        const track = el('div', 'track');
        track.append(fill);
        row.append(el('span', null, label), track);
        barBox.append(row);
        bars[k] = fill;
      });
      const acts = el('div', 'tama-acts');
      const mk = (txt, fn) => { const b = el('button', 'pbtn', txt); b.type = 'button'; b.onclick = () => { decay(Date.now()); fn(); dirty = true; save(); paint(); }; acts.append(b); return b; };
      const react = (e) => { const f = el('span', 'clk-float', e); f.style.left = (35 + Math.random() * 30) + '%'; box.append(f); setTimeout(() => f.remove(), 800); };
      mk('🍖 Кормить', () => { if (s.sleeping) return react('💤'); s.hunger = clamp(s.hunger + 30); s.clean = clamp(s.clean - 3); react('🍖'); });
      mk('🎾 Играть', () => { if (s.sleeping) return react('💤'); if (s.energy < 10) return react('😩'); s.fun = clamp(s.fun + 30); s.energy = clamp(s.energy - 12); s.hunger = clamp(s.hunger - 6); react('❤️'); });
      const sleepBtn = mk('', () => { s.sleeping = !s.sleeping; react(s.sleeping ? '💤' : '☀️'); });
      mk('🛁 Мыть', () => { if (s.sleeping) return react('💤'); s.clean = clamp(s.clean + 45); react('🫧'); });
      const reset = el('button', 'linkbtn', 'Начать заново с новым питомцем');
      reset.type = 'button';
      reset.onclick = () => { if (confirm('Питомец «' + s.name + '» уйдёт. Начать заново?')) { s = null; dirty = false; chooser(); } };
      box.append(pet, info, say, barBox, acts, reset);

      function paint() {
        const age = Date.now() - s.born, mins = age / 60000;
        const low = Math.min(s.hunger, s.fun, s.energy, s.clean);
        const mood = s.sleeping ? '😴' : low < 15 ? '😭' : low < 40 ? '😟' : low < 70 ? '🙂' : '😄';
        pet.textContent = mins < 5 ? '🥚' : s.species;
        pet.style.fontSize = (64 + Math.min(mins / 1440 * 8, 40)) + 'px';
        pet.dataset.mood = mood;
        info.textContent = s.name + ' · ' + mood + ' · возраст: ' + Math.floor(mins / 1440) + ' д ' + Math.floor(mins % 1440 / 60) + ' ч ' + Math.floor(mins % 60) + ' мин';
        say.textContent = s.sleeping ? 'Спит и набирается сил…' : s.hunger < 30 ? 'Хочет есть 🍖' : s.clean < 30 ? 'Хочется помыться 🛁' : s.fun < 30 ? 'Скучает, поиграй с ним 🎾' : s.energy < 25 ? 'Хочет спать 💤' : 'Всё хорошо!';
        for (const k of Object.keys(bars)) { bars[k].style.width = s[k] + '%'; bars[k].dataset.low = s[k] < 30 ? '1' : ''; }
        sleepBtn.textContent = s.sleeping ? '☀️ Разбудить' : '💤 Спать';
      }
      self.paint = paint;
      decay(Date.now());
      paint();
    }

    if (s) screen(); else chooser();
    timer = setInterval(() => { if (s && self.paint) { decay(Date.now()); self.paint(); dirty = true; } }, 1000);
    const saver = setInterval(save, 30000);
    this.stop = () => { clearInterval(timer); clearInterval(saver); dirty = !!s; save(); };
    this.pause = () => { dirty = !!s; save(); };
  },
};
// END
