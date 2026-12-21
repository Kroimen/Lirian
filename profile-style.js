// Оформление профиля: градиенты, рамки аватарок, обложка и песня
const GRADIENTS = [
  ['', 'Обычный', ''],
  ['aurora', 'Аврора', 'linear-gradient(135deg, #2a1769, #7c3aed 55%, #22d3ee)'],
  ['sunset', 'Закат', 'linear-gradient(135deg, #3b1a78, #c2410c 60%, #fbbf24)'],
  ['ocean', 'Океан', 'linear-gradient(135deg, #0b1f4d, #0e7490 60%, #67e8f9)'],
  ['rose', 'Роза', 'linear-gradient(135deg, #3d0a24, #be123c 60%, #fb7185)'],
  ['forest', 'Лес', 'linear-gradient(135deg, #052e1c, #15803d 60%, #bef264)'],
  ['candy', 'Конфета', 'linear-gradient(135deg, #7c3aed, #ec4899 55%, #fbbf24)'],
  ['night', 'Ночь', 'linear-gradient(160deg, #0b0620, #1e1b4b 60%, #4338ca)'],
  ['mint', 'Мята', 'linear-gradient(135deg, #134e4a, #14b8a6 60%, #ccfbf1)'],
  ['ember', 'Уголь', 'linear-gradient(135deg, #18181b, #7f1d1d 60%, #f97316)'],
  ['lilac', 'Сирень', 'linear-gradient(135deg, #4c1d95, #a78bfa 60%, #f5d0fe)'],
  ['steel', 'Сталь', 'linear-gradient(135deg, #1f2937, #475569 60%, #94a3b8)'],
];
// Рамки аватарок: [название, цвет рамки, свечение]
const FRAMES = {
  gold: ['Золото', 'linear-gradient(135deg, #fff3b0, #d4a017 50%, #fff3b0)', '0 0 10px rgba(255, 210, 63, 0.55)'],
  neon: ['Неон', 'linear-gradient(135deg, #ff2bd6, #7c3aed 50%, #22d3ee)', '0 0 12px rgba(192, 132, 252, 0.8)'],
  rainbow: ['Радуга', 'conic-gradient(#ff5f6d, #ffc371, #fff56d, #6dff8b, #6dd5ff, #b06dff, #ff5f6d)', ''],
  fire: ['Огонь', 'linear-gradient(135deg, #ff512f, #f09819)', '0 0 10px rgba(255, 120, 40, 0.7)'],
  ice: ['Лёд', 'linear-gradient(135deg, #a1c4fd, #c2ffd8)', '0 0 10px rgba(161, 196, 253, 0.6)'],
  sakura: ['Сакура', 'linear-gradient(135deg, #ffafbd, #ffc3a0)', '0 0 8px rgba(255, 175, 189, 0.6)'],
  rose: ['Алая роза', 'linear-gradient(135deg, #e11d48, #7f1d1d)', '0 0 10px rgba(225, 29, 72, 0.6)'],
  white: ['Белая', 'linear-gradient(135deg, #ffffff, #d4d4d8)', ''],
};
const gradCss = (id) => (GRADIENTS.find((g) => g[0] === id) || [])[2] || '';
const TINT = 'linear-gradient(rgba(10, 6, 28, 0.35), rgba(10, 6, 28, 0.35))';   // чуть затемняем, чтобы текст читался

// Рамка вокруг аватарки: layer — сама аватарка (картинка или цвет), рамка рисуется «границей» вокруг неё
function applyFrame(a, layer, frame) {
  const f = FRAMES[frame];
  if (!f) { a.style.background = layer; return; }
  a.style.border = '3px solid transparent';
  a.style.background = layer + ' padding-box, ' + f[1] + ' border-box';
  if (f[2]) a.style.boxShadow = f[2];
}

const coverCss = (d) => (d.has_cover ? 'center / cover url(/api/profile/cover/' + d.id + '?v=' + (d.cover_v || 0) + ')' : gradCss(d.cover_style) || '');

// Рисует оформление в карточке: фон, обложку и песню. d — ответ /api/profile/:id
function paintProfileCard(card, cover, songBox, d) {
  card.style.background = d.bg ? TINT + ', ' + gradCss(d.bg) : '';
  cover.style.background = coverCss(d);
  renderSong(songBox, d);
}

/* ---------- песня ---------- */
let profAudio = null;
function stopSong() {
  if (profAudio) { profAudio.pause(); profAudio = null; }
  document.querySelectorAll('.psong .play').forEach((b) => { b.textContent = '▶'; });
}
async function toggleSong(d, btn) {
  const key = d.id + ':' + d.song_v;
  if (profAudio && profAudio.key === key) { if (profAudio.paused) profAudio.play(); else profAudio.pause(); return; }
  stopSong();
  btn.textContent = '…';
  try {
    const a = new Audio(await authBlob('/api/profile/song-audio/' + d.id + '?v=' + d.song_v));
    a.key = key;
    a.onplay = () => { btn.textContent = '⏸'; };
    a.onpause = () => { btn.textContent = '▶'; };
    a.onended = () => { btn.textContent = '▶'; };
    profAudio = a;
    await a.play();
  } catch { btn.textContent = '▶'; toast('Не удалось включить песню'); }
}
function renderSong(box, d) {
  box.innerHTML = '';
  if (!d.song_title && !d.song_url && !d.has_audio) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const t = el('div', 'n');
  t.append(el('b', null, d.song_title || 'Песня'), el('div', 'sub', d.song_artist || ''));
  box.append(el('span', 'note', '♪'), t);
  if (d.has_audio) {
    const b = el('button', 'play', '▶');
    b.type = 'button';
    b.title = 'Включить';
    b.onclick = () => toggleSong(d, b);
    box.append(b);
  }
  if (/^https?:\/\//i.test(d.song_url || '')) {
    const a = el('a', 'link', '↗');
    a.href = d.song_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = 'Открыть ссылку';
    box.append(a);
  }
}
// END
