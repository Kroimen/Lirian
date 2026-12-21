// Окно «Оформление профиля»: обложка, фон, рамка аватарки и песня
let myStyle = null, sdTab = 'cover';

async function loadMyStyle() {
  try { myStyle = await api('profile/' + me.id); } catch { myStyle = null; }
  paintMine();
}
function paintMine() {
  if (!myStyle) return;
  paintProfileCard($('pcard'), $('pcover'), $('pSong'), myStyle);
  if ($('stCard')) paintProfileCard($('stCard'), $('stCover'), $('stSong'), myStyle);
}

async function coverBlob(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('Не удалось открыть изображение'); }
  const W = 960, H = 320, k = Math.max(W / bmp.width, H / bmp.height), sw = W / k, sh = H / k;   // обрезаем по центру до 3:1
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  c.getContext('2d').drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, W, H);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
}

const fail = (e) => { $('stdErr').textContent = e.message || String(e); };

// Сохраняем сразу при выборе; рамка нужна и в списках, поэтому обновляем и их
async function saveStyle(patch) {
  const next = { cover_style: myStyle.cover_style, bg: myStyle.bg, frame: myStyle.frame, ...patch };
  await api('profile/style', { method: 'PUT', body: next });
  Object.assign(myStyle, next);
  me.frame = next.frame;
  store.set('me', JSON.stringify(me));
  renderMe(); renderUsers(); paintMine(); renderEditor();
}

function tileGrid(items, isSel, onPick, extra) {
  const grid = el('div', 'wall-grid');
  items.forEach(([id, name, css, node]) => {
    const t = el('div', 'wall-tile' + (isSel(id) ? ' sel' : ''));
    if (css) t.style.background = css;
    if (node) t.append(node);
    t.append(el('span', null, name));
    t.onclick = () => onPick(id).catch(fail);
    grid.append(t);
  });
  if (extra) grid.append(extra);
  return grid;
}

function renderEditor() {
  const body = $('stdBody');
  $('stdErr').textContent = '';
  body.innerHTML = '';
  document.querySelectorAll('#styleModal .picker-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.sd === sdTab));
  const gradItems = GRADIENTS.map(([id, name, css]) => [id, name, css]);
  if (sdTab === 'cover') {
    const add = el('div', 'wall-tile wall-add' + (myStyle.has_cover ? ' sel' : ''), '＋');
    add.append(el('span', null, 'Своё фото'));
    add.onclick = () => $('coverFile').click();
    body.append(tileGrid(gradItems.map(([id, n, c]) => [id, id ? n : 'Без обложки', c]), (id) => !myStyle.has_cover && myStyle.cover_style === id,
      async (id) => {
        if (myStyle.has_cover) { await api('profile/cover', { method: 'DELETE' }); myStyle.has_cover = false; }
        await saveStyle({ cover_style: id });
      }, add));
  } else if (sdTab === 'bg') {
    body.append(tileGrid(gradItems, (id) => myStyle.bg === id, (id) => saveStyle({ bg: id })));
  } else if (sdTab === 'frame') {
    const items = [['', 'Без рамки', '', null], ...Object.entries(FRAMES).map(([id, f]) => [id, f[0], '', null])];
    items.forEach((it) => {
      const av = makeAvatar({ ...me, frame: it[0] }, false);
      av.style.cssText += ';width:56px;height:56px;margin:12px auto 0;font-size:22px';
      it[3] = av;
    });
    body.append(tileGrid(items, (id) => (myStyle.frame || '') === id, (id) => saveStyle({ frame: id })));
  } else {
    const f = (label, id, val, ph) => { const w = el('div', 'field'); w.style.width = '100%'; const i = el('input'); i.id = id; i.value = val || ''; i.placeholder = ph; i.maxLength = 300; w.append(i); body.append(el('div', 'sub', label), w); };
    f('Название песни', 'sgTitle', myStyle.song_title, 'Например: Bohemian Rhapsody');
    f('Исполнитель', 'sgArtist', myStyle.song_artist, 'Например: Queen');
    f('Ссылка (по желанию)', 'sgUrl', myStyle.song_url, 'https://…');
    const btn = (txt, cls, fn) => { const b = el('button', 'pbtn ' + cls, txt); b.type = 'button'; b.onclick = () => fn().catch(fail); body.append(b); };
    btn('Сохранить песню', 'primary', async () => {
      const d = await api('profile/song', { method: 'PUT', body: { title: $('sgTitle').value, artist: $('sgArtist').value, url: $('sgUrl').value } });
      Object.assign(myStyle, d); paintMine(); renderEditor();
    });
    btn('🎵 ' + (myStyle.has_audio ? 'Заменить запись' : 'Загрузить запись (до 2,5 МБ)'), '', async () => { $('songFile').click(); });
    if (myStyle.has_audio) btn('Убрать запись', '', async () => { await api('profile/song?audio=1', { method: 'DELETE' }); myStyle.has_audio = false; myStyle.song_v++; paintMine(); renderEditor(); });
    if (myStyle.song_title || myStyle.song_url || myStyle.has_audio) btn('Убрать песню', 'danger', async () => { await api('profile/song', { method: 'DELETE' }); Object.assign(myStyle, { song_title: '', song_artist: '', song_url: '', has_audio: false, song_v: myStyle.song_v + 1 }); paintMine(); renderEditor(); });
    body.append(el('div', 'sub', 'Загружай только то, чем можно делиться. Запись услышат все, кто откроет твой профиль.'));
  }
}

function openStyleEditor() {
  if (!myStyle) { toast('Оформление ещё загружается, попробуй через секунду'); loadMyStyle(); return; }
  $('stName').textContent = me.username;
  $('stAvatar').replaceChildren(makeAvatar(me, false));
  sdTab = 'cover';
  paintMine();
  renderEditor();
  $('styleModal').classList.remove('hidden');
}

function initStyleEditor() {
  mkModal('styleModal', `<div class="modal-card wall-card">
    <div class="prof-name">🎨 Оформление профиля</div>
    <div class="pcard mini" id="stCard"><div class="pcover" id="stCover"></div><div class="prof-avatar" id="stAvatar"></div><div class="prof-name" id="stName"></div><div class="psong hidden" id="stSong"></div></div>
    <div class="picker-tabs" style="width:100%"><button type="button" data-sd="cover" class="on">Обложка</button><button type="button" data-sd="bg">Фон</button><button type="button" data-sd="frame">Рамка</button><button type="button" data-sd="song">Песня</button></div>
    <div id="stdBody" class="std-body"></div>
    <div id="stdErr" class="prof-err"></div>
    <button id="stdClose" type="button" class="pbtn primary">Готово</button>
    <input type="file" id="coverFile" accept="image/*" class="hidden"><input type="file" id="songFile" accept="audio/*" class="hidden"></div>`);
  document.querySelectorAll('#styleModal .picker-tabs button').forEach((b) => { b.onclick = () => { sdTab = b.dataset.sd; renderEditor(); }; });
  $('stdClose').onclick = () => { $('styleModal').classList.add('hidden'); stopSong(); };
  $('coverFile').onchange = async () => {
    const f = $('coverFile').files[0];
    $('coverFile').value = '';
    if (!f) return;
    try {
      const blob = await coverBlob(f);
      const r = await fetch('/api/profile/cover', { method: 'PUT', headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer ' + token }, body: blob });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Ошибка сервера (' + r.status + ')');
      Object.assign(myStyle, { has_cover: true, cover_v: d.cover_v });
      paintMine(); renderEditor();
    } catch (e) { fail(e); }
  };
  $('songFile').onchange = async () => {
    const f = $('songFile').files[0];
    $('songFile').value = '';
    if (!f) return;
    if (f.size > 2.5 * 1024 * 1024) { fail(new Error('Файл больше 2,5 МБ. Выбери запись покороче')); return; }
    try {
      const r = await fetch('/api/profile/song-audio', { method: 'PUT', headers: { 'Content-Type': f.type && f.type.startsWith('audio/') ? f.type : 'audio/mpeg', Authorization: 'Bearer ' + token }, body: f });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Ошибка сервера (' + r.status + ')');
      Object.assign(myStyle, { has_audio: true, song_v: d.song_v });
      paintMine(); renderEditor();
    } catch (e) { fail(e); }
  };
  // кнопка в профиле
  const btn = el('button', 'pbtn primary', '🎨 Оформление профиля');
  btn.type = 'button';
  btn.onclick = openStyleEditor;
  $('editProfile').before(btn);
  // в карточке собеседника тоже показываем обложку, фон и песню
  const card = $('contactModal').firstElementChild;
  card.id = 'cCard';
  const cover = el('div', 'pcover'); cover.id = 'cCover';
  card.prepend(cover);
  const song = el('div', 'psong hidden'); song.id = 'cSong';
  $('cBio').after(song);
}
// END
