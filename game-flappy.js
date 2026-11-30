// Флэпи: тапай, чтобы птичка летела между труб (всё нарисовано кодом, без чужих картинок)
GAMES.flappy = {
  title: 'Флэпи', icon: '🐤', desc: 'Тапай и пролетай между труб', unit: 'очков',
  async start(root) {
    const saved = await gameLoad('flappy');
    if (activeGame !== 'flappy') return;
    let best = Number(saved.score) || 0;
    const W = 320, H = 480, G = 1100, FLAP = -340, SPEED = 120, GAP = 140, PW = 52, GROUND = 60;
    const box = el('div', 'game-box');
    const cv = el('canvas', 'flappy-cv');
    cv.width = W; cv.height = H;
    box.append(cv, el('div', 'sub', 'Тапни по полю или нажми пробел'));
    root.append(box);
    const ctx = cv.getContext('2d');
    let bird, pipes, score, state, spawn, deadAt, raf = 0, prev = 0, ground = 0;

    const reset = () => { bird = { y: H / 2, v: 0 }; pipes = []; score = 0; spawn = 0.6; state = 'ready'; };
    const die = () => {
      if (state === 'dead') return;
      state = 'dead'; deadAt = performance.now();
      if (score > best) best = score;
      if (score > 0) gameSave('flappy', '', score);
    };
    const flap = () => {
      if (state === 'dead') { if (performance.now() - deadAt > 500) reset(); return; }
      if (state === 'ready') state = 'play';
      bird.v = FLAP;
    };
    function update(dt) {
      if (state === 'ready') { bird.y = H / 2 + Math.sin(performance.now() / 200) * 6; ground = (ground + SPEED * dt) % 24; return; }
      if (state !== 'play') return;
      ground = (ground + SPEED * dt) % 24;
      bird.v += G * dt; bird.y += bird.v * dt;
      spawn -= dt;
      if (spawn <= 0) { spawn = 1.55; pipes.push({ x: W, top: 60 + Math.random() * (H - GROUND - GAP - 120), passed: false }); }
      pipes.forEach((p) => { p.x -= SPEED * dt; });
      pipes = pipes.filter((p) => p.x > -PW);
      for (const p of pipes) {
        if (!p.passed && p.x + PW < 80) { p.passed = true; score++; }
        if (80 + 12 > p.x && 80 - 12 < p.x + PW && (bird.y - 12 < p.top || bird.y + 12 > p.top + GAP)) die();
      }
      if (bird.y + 12 > H - GROUND || bird.y < -30) die();
    }
    function draw() {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#2a1769'); sky.addColorStop(1, '#8a4fd8');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      pipes.forEach((p) => {
        ctx.fillStyle = '#3ecf6a';
        ctx.fillRect(p.x, 0, PW, p.top); ctx.fillRect(p.x, p.top + GAP, PW, H);
        ctx.fillStyle = '#2a9d4f';
        ctx.fillRect(p.x - 3, p.top - 16, PW + 6, 16); ctx.fillRect(p.x - 3, p.top + GAP, PW + 6, 16);
      });
      ctx.fillStyle = '#c9a15a'; ctx.fillRect(0, H - GROUND, W, GROUND);
      ctx.fillStyle = '#a8803f';
      for (let x = -ground; x < W; x += 24) ctx.fillRect(x, H - GROUND, 12, 8);
      ctx.save(); ctx.translate(80, bird.y); ctx.rotate(Math.max(-0.5, Math.min(1.2, bird.v / 500)));
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.fill();
      ctx.fillStyle = '#f0a500'; ctx.beginPath(); ctx.ellipse(-3, 3, 7, 4, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff7a29'; ctx.beginPath(); ctx.moveTo(10, -1); ctx.lineTo(20, 3); ctx.lineTo(10, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(5, -5, 4, 0, 7); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(6, -5, 2, 0, 7); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2a1769'; ctx.lineWidth = 4; ctx.font = 'bold 40px system-ui'; ctx.textAlign = 'center';
      ctx.strokeText(String(score), W / 2, 60); ctx.fillText(String(score), W / 2, 60);
      ctx.font = 'bold 18px system-ui';
      if (state === 'ready') { ctx.strokeText('Тапни, чтобы начать', W / 2, H / 2 + 70); ctx.fillText('Тапни, чтобы начать', W / 2, H / 2 + 70); }
      if (state === 'dead') {
        ctx.fillStyle = 'rgba(8,5,20,.65)'; ctx.fillRect(40, H / 2 - 80, W - 80, 150);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 24px system-ui'; ctx.fillText('Конец игры', W / 2, H / 2 - 40);
        ctx.font = '18px system-ui'; ctx.fillText('Очки: ' + score, W / 2, H / 2 - 5);
        ctx.fillText('Рекорд: ' + best, W / 2, H / 2 + 25); ctx.fillText('Тапни, чтобы ещё раз', W / 2, H / 2 + 55);
      }
    }
    function loop(t) {
      const dt = Math.min(0.033, (t - (prev || t)) / 1000);
      prev = t;
      update(dt); draw();
      raf = requestAnimationFrame(loop);
    }
    const key = (e) => { if (e.code === 'Space') { e.preventDefault(); flap(); } };
    cv.onpointerdown = (e) => { e.preventDefault(); flap(); };
    document.addEventListener('keydown', key);
    reset();
    raf = requestAnimationFrame(loop);
    this.stop = () => { cancelAnimationFrame(raf); document.removeEventListener('keydown', key); };
    this.pause = () => { if (state === 'play') die(); };
    // для проверок: текущее состояние игры
    this.debug = () => ({ state, score, best });
  },
};
// END
