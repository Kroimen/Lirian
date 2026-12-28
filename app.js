const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ничего */ } },
  clear() { try { localStorage.clear(); } catch { /* ничего */ } },
};
let token = store.get('token');
let me = null;
try { me = JSON.parse(store.get('me') || 'null'); } catch { me = null; }
let socket = null, peer = null, users = [], lastDay = '';
const unread = new Map();   // id собеседника -> число непрочитанных
const online = new Set();   // id пользователей в сети

const GRADS = [['#5d33b0', '#9b6dff'], ['#e11d48', '#fb7185'], ['#0891b2', '#22d3ee'],
               ['#ca8a04', '#facc15'], ['#059669', '#34d399'], ['#db2777', '#f472b6']];
const gradient = (id) => `linear-gradient(135deg, ${GRADS[Math.abs(id) % GRADS.length][0]}, ${GRADS[Math.abs(id) % GRADS.length][1]})`;

const toDate = (s) => new Date(s);
const fmtTime = (d) => d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const daysAgo = (d) => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);

function fmtList(d) {
  const n = daysAgo(d);
  if (n <= 0) return fmtTime(d);
  if (n === 1) return 'вчера';
  if (n < 7) return d.toLocaleDateString('ru-RU', { weekday: 'short' });
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}
function fmtDay(d) {
  const n = daysAgo(d);
  if (n <= 0) return 'Сегодня';
  if (n === 1) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

async function api(path, opts = {}) {
  // Без входа запросов к серверу не шлём: иначе ответ 401 выкидывал бы на экран входа и страница перезагружалась бы по кругу
  if (!token) throw new Error('Нужно войти в аккаунт');
  let r;
  try {
    r = await fetch('/api/' + path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new Error('Нет связи с сервером. Проверь интернет и попробуй ещё раз');
  }
  const data = await r.json().catch(() => ({}));
  if (r.status === 403 && data.banned) { alert('Аккаунт заблокирован' + (data.reason ? '\nПричина: ' + data.reason : '')); logout(); }
  if (r.status === 401 && path !== 'login') logout();   // токен устарел или аккаунта больше нет
  if (!r.ok) throw new Error(data.error || 'Ошибка сервера (' + r.status + ')');
  return data;
}

/* ---------- профиль и аватарка ---------- */
function renderMe() {
  $('menu').replaceChildren(makeAvatar(me, false));
  $('profAvatar').replaceChildren(makeAvatar(me, false));
  $('profName').textContent = me.username;
  $('profHandle').textContent = me.handle ? '@' + me.handle : '';
  paintAdmin();
  $('profBio').textContent = me.bio || '';
  $('removePhoto').classList.toggle('hidden', !me.has_avatar);
}
function setMyAvatar(has, v) {
  me.has_avatar = has; me.avatar_v = v;
  store.set('me', JSON.stringify(me));
  renderMe(); renderUsers();
}
async function toSquareJpeg(file, size = 256) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('Не удалось открыть это изображение. Попробуйте JPG или PNG'); }
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
}
function openProfile() { $('profErr').textContent = ''; setTab('profile'); }
function closeProfile() { /* профиль теперь вкладка: остаётся открытым под окнами настроек */ }
$('menu').onclick = openProfile;
$('logoutBtn').onclick = () => { if (confirm('Выйти из аккаунта?')) logout(); };
$('pickPhoto').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (!f) return;
  const err = $('profErr');
  err.style.color = 'var(--text-muted)';
  err.textContent = 'Загружаю…';
  try {
    const blob = await toSquareJpeg(f);
    const r = await fetch('/api/avatar', { method: 'PUT', headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer ' + token }, body: blob });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Ошибка сервера (' + r.status + ')');
    setMyAvatar(true, data.avatar_v);
    err.textContent = '';
  } catch (e) { err.style.color = ''; err.textContent = e.message; }
};
$('removePhoto').onclick = async () => {
  try { const d = await api('avatar', { method: 'DELETE' }); setMyAvatar(false, d.avatar_v); }
  catch (e) { $('profErr').textContent = e.message; }
};
function logout() { store.clear(); location.reload(); }

/* ---------- старт ---------- */
function loadSocketIo() {
  return new Promise((resolve, reject) => {
    if (window.io) return resolve();
    const s = document.createElement('script');
    s.src = '/socket.io/socket.io.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('не загрузился socket.io, обновите страницу'));
    document.head.append(s);
  });
}

async function start() {
  $('auth').classList.add('hidden');
  $('app').classList.remove('hidden');
  showTabs();
  await loadSocketIo();
  socket = io({ auth: { token } });
  socket.on('connect_error', (err) => { if (err.message === 'unauthorized') logout(); });
  socket.on('message', onMessage);
  socket.on('online', (ids) => { online.clear(); ids.forEach((i) => online.add(i)); renderUsers(); updateHeader(); });
  socket.on('presence', ({ id, online: on }) => { on ? online.add(id) : online.delete(id); renderUsers(); updateHeader(); });
  socket.on('users-changed', loadUsers);
  socket.on('groups-changed', loadUsers);
  socket.on('chess-update', (d) => onChessUpdate(d));
  socket.on('reports-changed', refreshMe);
  socket.on('notify', onNotify);
  socket.on('feed-changed', ({ by }) => { if (by !== me.id) onFeedChanged(); });
  socket.on('wallpaper-changed', async () => {
    try { me = await api('me'); store.set('me', JSON.stringify(me)); applyWallpaper(); } catch { /* ничего */ }
  });
  socket.on('avatar-changed', ({ id, has, v }) => {
    if (id === me.id) { setMyAvatar(has, v); return; }
    const u = users.find((x) => x.id === id);
    if (!u) return;
    u.has_avatar = has; u.avatar_v = v;
    if (peer && peer.id === id) { peer = u; updateHeader(); }
    renderUsers();
  });
  try { me = await api('me'); store.set('me', JSON.stringify(me)); renderMe(); applyWallpaper(); checkHandle(); loadMyStyle(); refreshNotifCount(); } catch { /* при 401 api() сам разлогинит */ }
  try { await loadUsers(); } catch { logout(); }
}

async function loadUsers() {
  users = await api('users');
  if (peer) {
    const fresh = users.find((x) => x.id === peer.id);
    if (fresh) { peer = fresh; updateHeader(); }
    else closeChat();   // группу или аккаунт собеседника удалили, либо нас убрали из группы
  }
  renderUsers();
}

/* ---------- список чатов ---------- */
const isSelf = (u) => u.id === me.id;
const displayName = (u) => (isSelf(u) ? 'Избранное' : u.username);
const noteAvatar = () => el('div', 'avatar fav', '★');

function makeAvatar(u, withStatus) {
  const a = el('div', 'avatar');
  let layer;
  if (u.has_avatar) layer = 'center / cover url(/api/avatar/' + u.id + '?v=' + (u.avatar_v || 0) + ')';
  else { layer = gradient(u.id); a.textContent = (Array.from(u.username || '?')[0] || '?').toUpperCase(); }
  applyFrame(a, layer, u.frame);   // рамка, если выбрана
  if (withStatus && online.has(u.id)) a.append(el('span', 'status'));
  return a;
}

function renderUsers() {
  const q = $('search').value.trim().toLowerCase();
  const box = $('chatList');
  box.innerHTML = '';
  const list = users.filter((u) => (displayName(u) + ' ' + (u.handle || '')).toLowerCase().includes(q.replace(/^@/, '')))
    .sort((a, b) => isSelf(b) - isSelf(a));   // «Избранное» всегда сверху
  if (!list.length) box.append(el('div', 'list-empty', 'Никого не найдено'));
  list.forEach((u) => {
    const item = el('div', 'chat-item' + (peer && peer.id === u.id ? ' active' : ''));
    const info = el('div', 'chat-info');
    const top = el('div', 'chat-top');
    top.append(el('div', 'chat-name', displayName(u)));
    if (u.last_at) top.append(el('div', 'chat-time', fmtList(toDate(u.last_at))));
    const bottom = el('div', 'chat-bottom');
    const prev = el('div', 'chat-preview');
    if (u.last_text || u.last_image || u.last_sticker) {
      const who = u.is_group ? (u.last_from === me.id ? 'Вы' : u.last_name) : (u.last_from === me.id && !isSelf(u) ? 'Вы' : '');
      if (who) prev.append(el('span', 'you', who + ' · '));
      prev.append(document.createTextNode((u.last_image ? '📷 ' : '') + (u.last_sticker ? '🖼 Стикер' : u.last_text || (u.last_image ? 'Фото' : ''))));
    } else prev.textContent = isSelf(u) ? 'Заметки, ссылки и фото для себя' : 'Нет сообщений';
    bottom.append(prev);
    if (unread.get(u.id)) bottom.append(el('div', 'badge', String(unread.get(u.id))));
    info.append(top, bottom);
    item.append(isSelf(u) ? noteAvatar() : makeAvatar(u, true), info);
    item.onclick = () => openChat(u);
    box.append(item);
  });
  if (users.length === 1 && !q) box.append(el('div', 'list-empty', 'Пока здесь больше никого нет. Пригласи друга создать аккаунт'));
  updateTabBadge();
}
$('search').addEventListener('input', renderUsers);

/* ---------- чат ---------- */
function closeChat() {
  peer = null;
  $('app').classList.remove('in-chat');
  $('chatView').classList.add('hidden');
  $('placeholder').classList.remove('hidden');
}

function updateHeader() {
  if (!peer) return;
  document.querySelector('.header-info').classList.toggle('clickable', !isSelf(peer));
  $('headAvatar').replaceChildren(isSelf(peer) ? noteAvatar() : makeAvatar(peer, true));
  $('headName').textContent = displayName(peer);
  if (peer.is_group) {
    $('headStatus').textContent = plural(peer.members || 0);
    $('headStatus').classList.add('off');
    return;
  }
  if (isSelf(peer)) {
    $('headStatus').textContent = 'видишь только ты';
    $('headStatus').classList.add('off');
    return;
  }
  const on = online.has(peer.id);
  $('headStatus').textContent = on ? 'в сети' : 'не в сети';
  $('headStatus').classList.toggle('off', !on);
}

async function openChat(u) {
  peer = u;
  $('picker').classList.add('hidden');
  unread.delete(u.id);
  lastDay = '';
  $('placeholder').classList.add('hidden');
  $('chatView').classList.remove('hidden');
  $('app').classList.add('in-chat');
  $('messages').innerHTML = '';
  updateHeader();
  renderUsers();
  try {
    const msgs = await api('messages/' + u.id);
    if (peer && peer.id === u.id) {
      msgs.forEach(addMessage);
      if (!msgs.length && isSelf(u)) $('messages').append(el('div', 'empty-note', 'Здесь можно хранить заметки, ссылки и фото для себя. Видишь их только ты'));
    }
  } catch (e) { /* оставим пустой чат */ }
  if (window.matchMedia('(min-width: 761px)').matches) $('text').focus();
}
$('back').onclick = () => { $('app').classList.remove('in-chat'); peer = null; renderUsers(); };

function addMessage(m) {
  const d = toDate(m.created_at);
  const day = d.toDateString();
  const box = $('messages');
  const hint = box.querySelector('.empty-note');
  if (hint) hint.remove();
  if (day !== lastDay) { box.append(el('div', 'date-pill', fmtDay(d))); lastDay = day; }
  const out = m.from_id === me.id;
  const msg = el('div', 'message ' + (out ? 'out' : 'in') + (m.sticker_id ? ' sticker' : ''));
  const bubble = el('div', 'bubble');
  const meta = el('div', 'bubble-meta');
  meta.append(el('span', null, fmtTime(d)));
  if (out) meta.append(el('span', 'checks', '✓'));
  if (m.group_id && !out) {
    const who = el('div', 'sender', m.from_name || '');
    who.style.color = GRADS[Math.abs(m.from_id) % GRADS.length][1];
    bubble.append(who);
  }
  if (m.sticker_id) {
    const st = el('img', 'msg-sticker');
    st.alt = 'Стикер';
    st.src = '/api/sticker/' + m.sticker_id;
    st.onload = () => { box.scrollTop = box.scrollHeight; };
    st.onerror = () => st.replaceWith(el('div', 'bubble-text', '🖼 Стикер недоступен'));
    bubble.append(st);
  }
  if (m.has_image) {
    const img = el('img', 'msg-img');
    img.alt = 'Фото';
    img.style.minHeight = '140px';
    img.onload = () => { img.style.minHeight = ''; box.scrollTop = box.scrollHeight; };
    photoUrl(m.id)
      .then((u) => { img.src = u; img.onclick = () => openLightbox(u); })
      .catch(() => img.replaceWith(el('div', 'bubble-text', '📷 Фото недоступно')));
    bubble.append(img);
  }
  if (m.text) bubble.append(el('div', 'bubble-text', m.text));
  bubble.append(meta);
  msg.append(bubble);
  box.append(msg);
  box.scrollTop = box.scrollHeight;
}

function onMessage(m) {
  const otherId = m.group_id ? m.to_id : (m.from_id === me.id ? m.to_id : m.from_id);
  const u = users.find((x) => x.id === otherId);
  if (u) {
    u.last_text = m.text; u.last_from = m.from_id; u.last_at = m.created_at; u.last_image = m.has_image; u.last_sticker = m.sticker_id; u.last_name = m.from_name;
    users.sort((a, b) => (b.last_at || '').localeCompare(a.last_at || '') || a.username.localeCompare(b.username));
  } else { loadUsers(); }
  if (peer && peer.id === otherId) addMessage(m);
  else if (m.from_id !== me.id) unread.set(otherId, (unread.get(otherId) || 0) + 1);
  renderUsers();
}

/* ---------- фото ---------- */
function openLightbox(url) { $('lightImg').src = url; $('lightbox').classList.remove('hidden'); }
$('lightbox').onclick = () => { $('lightbox').classList.add('hidden'); $('lightImg').src = ''; };
$('attach').onclick = () => { if (peer) $('photoFile').click(); };
$('photoFile').onchange = async () => {
  const files = [...$('photoFile').files].slice(0, 10);
  $('photoFile').value = '';
  if (!files.length || !peer) return;
  const to = peer.id;
  $('attach').disabled = true;
  try {
    for (const f of files) {
      const caption = $('text').value.trim();
      const blob = await compressImage(f);
      const r = await fetch('/api/photo/' + to + '?caption=' + encodeURIComponent(caption), {
        method: 'POST', headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer ' + token }, body: blob,
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Ошибка сервера (' + r.status + ')'); }
      $('text').value = '';
      $('text').style.height = 'auto';
    }
  } catch (e) { toast(e.message); }
  $('attach').disabled = false;
};

/* ---------- отправка ---------- */
function send() {
  const text = $('text').value.trim();
  if (!text || !peer || !socket) return;
  socket.emit('message', { to: peer.id, text });
  $('text').value = '';
  $('text').style.height = 'auto';
  $('text').focus();
}
$('send').onclick = send;
$('text').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
});
$('text').addEventListener('input', (e) => {
  e.target.style.height = 'auto';
  e.target.style.height = Math.min(e.target.scrollHeight, 110) + 'px';
});

initWallpapers();
initSecurity();
initAuth();
initGroups();
initProfile();
initPicker();
initModeration();
initStyleEditor();
initNotifs();
initTabs();
initFeed();
initGames();
$('ver').textContent = 'версия 24 · готово';
if (token && me) start();
// END
