// Панель эмодзи, стикеров и GIF; свои стикер-паки; коллекция GIF
const blobCache = new Map();
let pickerTab = 'emoji', myPacks = [], curPack = 0, myGifs = [], stTab = 'catalog', stPack = 0;

// Приватные картинки качаем с токеном и показываем через blob-ссылку
function authBlob(path) {
  if (!blobCache.has(path)) {
    blobCache.set(path, fetch(path, { headers: { Authorization: 'Bearer ' + token } })
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
      .then((b) => URL.createObjectURL(b))
      .catch((e) => { blobCache.delete(path); throw e; }));
  }
  return blobCache.get(path);
}
const loadMyPacks = async () => { myPacks = await api('stickers/mine'); };
const loadGifs = async () => { myGifs = await api('gifs'); };
const authHead = (type) => ({ 'Content-Type': type, Authorization: 'Bearer ' + token });

/* ---------- нижняя панель ---------- */
function renderPicker() {
  document.querySelectorAll('#picker .picker-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === pickerTab));
  const body = $('pickerBody');
  body.innerHTML = '';
  if (pickerTab === 'emoji') renderEmoji(body);
  else if (pickerTab === 'stickers') renderStickers(body);
  else renderGifs(body);
}

function renderEmoji(body) {
  const recent = (store.get('recentEmoji') || '').split(' ').filter(Boolean);
  const groups = recent.length ? [['Недавние', recent.join(' ')], ...EMOJI] : EMOJI;
  groups.forEach(([title, list]) => {
    body.append(el('div', 'picker-label', title));
    const grid = el('div', 'emoji-grid');
    list.split(' ').forEach((e) => {
      const b = el('button', null, e);
      b.type = 'button';
      b.onclick = () => insertEmoji(e);
      grid.append(b);
    });
    body.append(grid);
  });
}

function insertEmoji(e) {
  const t = $('text');
  const s = t.selectionStart == null ? t.value.length : t.selectionStart;
  const en = t.selectionEnd == null ? s : t.selectionEnd;
  t.value = t.value.slice(0, s) + e + t.value.slice(en);
  t.selectionStart = t.selectionEnd = s + e.length;
  t.dispatchEvent(new Event('input'));
  store.set('recentEmoji', [e, ...(store.get('recentEmoji') || '').split(' ').filter((x) => x && x !== e)].slice(0, 24).join(' '));
}

function renderStickers(body) {
  const bar = el('div', 'pack-row');
  myPacks.forEach((p) => {
    const b = el('button', p.id === curPack ? 'on' : '');
    b.type = 'button';
    b.title = p.name;
    if (p.sticker_ids.length) { const im = el('img'); im.src = '/api/sticker/' + p.sticker_ids[0]; b.append(im); } else b.textContent = p.name[0];
    b.onclick = () => { curPack = p.id; renderPicker(); };
    bar.append(b);
  });
  const more = el('button', 'pack-add', '＋');
  more.type = 'button';
  more.title = 'Каталог и мои паки';
  more.onclick = openStickerModal;
  bar.append(more);
  body.append(bar);
  const pack = myPacks.find((p) => p.id === curPack) || myPacks[0];
  if (!pack) { body.append(el('div', 'list-empty', 'Стикеров пока нет. Нажми ＋: там можно создать свой пак или взять чужой из каталога')); return; }
  curPack = pack.id;
  if (!pack.sticker_ids.length) { body.append(el('div', 'list-empty', 'В паке «' + pack.name + '» пока пусто')); return; }
  const grid = el('div', 'stk-grid');
  pack.sticker_ids.forEach((id) => {
    const im = el('img');
    im.src = '/api/sticker/' + id;
    im.loading = 'lazy';
    im.onclick = async () => {
      if (!peer) return;
      try { await api('stickers/' + id + '/send/' + peer.id, { method: 'POST' }); } catch (e) { toast(e.message); }
    };
    grid.append(im);
  });
  body.append(grid);
}

function renderGifs(body) {
  const add = el('button', 'pbtn', '＋ Добавить GIF');
  add.type = 'button';
  add.onclick = () => $('gifFile').click();
  body.append(add);
  if (!myGifs.length) body.append(el('div', 'list-empty', 'Здесь будут твои GIF. Загрузи файл .gif из галереи, и его можно будет отправить в любой чат'));
  const grid = el('div', 'gif-grid');
  myGifs.forEach((g) => {
    const cell = el('div', 'gif-cell');
    const im = el('img');
    authBlob('/api/gif-thumb/' + g.id).then((u) => { im.src = u; }).catch(() => {});
    im.onclick = async () => {
      if (!peer) return;
      try { await api('gifs/' + g.id + '/send/' + peer.id, { method: 'POST' }); } catch (e) { toast(e.message); }
    };
    const x = el('button', 'x', '✕');
    x.type = 'button';
    x.onclick = async (ev) => {
      ev.stopPropagation();
      if (!confirm('Убрать GIF из коллекции?')) return;
      try { await api('gifs/' + g.id, { method: 'DELETE' }); await loadGifs(); renderPicker(); } catch (e) { toast(e.message); }
    };
    cell.append(im, x);
    grid.append(cell);
  });
  body.append(grid);
}

async function addGifs(files) {
  for (const f of files) {
    try {
      if (f.type !== 'image/gif') throw new Error('«' + f.name + '»: нужен файл GIF');
      if (f.size > 3 * 1024 * 1024) throw new Error('GIF «' + f.name + '» больше 3 МБ');
      const thumb = await compressImage(f, 200);   // превью: первый кадр
      let r = await fetch('/api/gifs', { method: 'POST', headers: authHead('image/gif'), body: f });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Ошибка сервера (' + r.status + ')');
      r = await fetch('/api/gifs/' + d.id + '/thumb', { method: 'PUT', headers: authHead('image/jpeg'), body: thumb });
      if (!r.ok) throw new Error('Не удалось сохранить превью');
    } catch (e) { toast(e.message); }
  }
  await loadGifs();
  renderPicker();
}

/* ---------- каталог и свои паки ---------- */
async function toSticker(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('Не удалось открыть «' + file.name + '»'); }
  const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const webp = await new Promise((r) => c.toBlob(r, 'image/webp', 0.9));
  return webp || new Promise((r) => c.toBlob(r, 'image/png'));
}

const openStickerModal = () => { stTab = 'catalog'; renderSt(); $('stickerModal').classList.remove('hidden'); };

async function renderSt() {
  const body = $('stBody'), err = $('stErr');
  err.textContent = '';
  document.querySelectorAll('#stickerModal .picker-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.st === stTab));
  try {
    body.innerHTML = '';
    if (stTab === 'catalog') {
      const list = await api('stickers/catalog');
      if (!list.length) body.append(el('div', 'list-empty', 'В каталоге пока пусто. Создай первый пак во вкладке «Мои паки»'));
      list.forEach((p) => {
        const row = el('div', 'pack-card');
        const im = el('img'); im.src = '/api/sticker/' + p.cover;
        const info = el('div', 'n');
        info.append(el('b', null, p.name), el('div', 'sub', 'от ' + p.owner + ' · ' + p.n));
        const b = el('button', 'pbtn' + (p.installed ? '' : ' primary'), p.installed ? 'Убрать' : 'Добавить');
        b.type = 'button';
        b.onclick = async () => {
          try { await api('sticker-packs/' + p.id + '/install', { method: p.installed ? 'DELETE' : 'POST' }); await loadMyPacks(); renderSt(); renderPickerIfOpen(); }
          catch (e) { err.textContent = e.message; }
        };
        row.append(im, info, b);
        body.append(row);
      });
    } else {
      await loadMyPacks();
      const create = el('button', 'pbtn primary', '＋ Создать пак');
      create.type = 'button';
      create.onclick = async () => {
        const name = (prompt('Название пака') || '').trim();
        if (!name) return;
        try { await api('sticker-packs', { method: 'POST', body: { name } }); await loadMyPacks(); renderSt(); renderPickerIfOpen(); }
        catch (e) { err.textContent = e.message; }
      };
      body.append(create);
      myPacks.filter((p) => p.owner_id === me.id).forEach((p) => {
        const card = el('div', 'pack-edit');
        card.append(el('b', null, p.name + ' · ' + p.sticker_ids.length));
        const grid = el('div', 'stk-grid small');
        p.sticker_ids.forEach((sid) => {
          const cell = el('div', 'gif-cell');
          const im = el('img'); im.src = '/api/sticker/' + sid;
          const x = el('button', 'x', '✕');
          x.type = 'button';
          x.onclick = async () => {
            try { await api('stickers/' + sid, { method: 'DELETE' }); await loadMyPacks(); renderSt(); renderPickerIfOpen(); } catch (e) { err.textContent = e.message; }
          };
          cell.append(im, x);
          grid.append(cell);
        });
        const add = el('button', 'pbtn', '＋ Добавить стикеры');
        add.type = 'button';
        add.onclick = () => { stPack = p.id; $('stickerFile').click(); };
        const del = el('button', 'pbtn danger', 'Удалить пак');
        del.type = 'button';
        del.onclick = async () => {
          if (!confirm('Удалить пак «' + p.name + '» у всех?')) return;
          try { await api('sticker-packs/' + p.id, { method: 'DELETE' }); await loadMyPacks(); renderSt(); renderPickerIfOpen(); } catch (e) { err.textContent = e.message; }
        };
        card.append(grid, add, del);
        body.append(card);
      });
    }
  } catch (e) { err.textContent = e.message; }
}

function renderPickerIfOpen() { if (!$('picker').classList.contains('hidden')) renderPicker(); }

async function uploadStickers(files) {
  const err = $('stErr');
  for (const f of files) {
    try {
      err.textContent = 'Загружаю «' + f.name + '»…';
      const blob = await toSticker(f);
      const r = await fetch('/api/sticker-packs/' + stPack + '/stickers', { method: 'POST', headers: authHead(blob.type), body: blob });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Ошибка сервера (' + r.status + ')'); }
    } catch (e) { err.textContent = e.message; await loadMyPacks(); renderSt(); return; }
  }
  await loadMyPacks();
  renderSt();
  renderPickerIfOpen();
}

function initPicker() {
  $('emojiBtn').onclick = async () => {
    const p = $('picker');
    if (!p.classList.contains('hidden')) { p.classList.add('hidden'); return; }
    p.classList.remove('hidden');
    renderPicker();
    try { await Promise.all([loadMyPacks(), loadGifs()]); renderPicker(); } catch { /* панель останется с эмодзи */ }
  };
  document.querySelectorAll('#picker .picker-tabs button').forEach((b) => { b.onclick = () => { pickerTab = b.dataset.tab; renderPicker(); }; });
  $('gifFile').onchange = () => { const f = [...$('gifFile').files]; $('gifFile').value = ''; addGifs(f); };
  document.querySelectorAll('#stickerModal .picker-tabs button').forEach((b) => { b.onclick = () => { stTab = b.dataset.st; renderSt(); }; });
  $('stickerFile').onchange = () => { const f = [...$('stickerFile').files]; $('stickerFile').value = ''; uploadStickers(f); };
  $('closeSt').onclick = () => $('stickerModal').classList.add('hidden');
  $('stickerModal').addEventListener('click', (e) => { if (e.target.id === 'stickerModal') $('stickerModal').classList.add('hidden'); });
}
// END
