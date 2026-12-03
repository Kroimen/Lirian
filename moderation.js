// Жалобы на пользователей и панель модератора (кнопка модерации видна только администратору)
const REPORT_REASONS = [['spam', 'Спам'], ['abuse', 'Оскорбления или травля'], ['scam', 'Мошенничество'], ['nsfw', 'Неприемлемый контент'], ['fake', 'Выдаёт себя за другого'], ['other', 'Другое']];
const CONTEXTS = { chat: 'в личном чате', group: 'в группе', post: 'в ленте' };
let rpTarget = null, rpContext = '', adTab = 'reports';

function mkModal(id, html) {
  const m = el('div', 'modal hidden');
  m.id = id;
  m.innerHTML = html;   // здесь только наша разметка, без чужих данных
  document.body.append(m);
  m.addEventListener('click', (e) => { if (e.target === m) m.classList.add('hidden'); });
}

// Открыть окно жалобы: user = { id, username, handle }, context = 'chat' | 'group:5' | 'post:12'
function openReport(u, context) {
  rpTarget = u;
  rpContext = context || '';
  $('rpTitle').textContent = 'Пожаловаться на ' + u.username + (u.handle ? ' (@' + u.handle + ')' : '');
  $('rpText').value = '';
  $('rpErr').textContent = '';
  const box = $('rpReasons');
  box.innerHTML = '';
  REPORT_REASONS.forEach(([v, t]) => {
    const row = el('label', 'pick-row'), rb = document.createElement('input');
    rb.type = 'radio'; rb.name = 'rp'; rb.value = v;
    row.append(rb, el('span', 'n', t));
    box.append(row);
  });
  $('reportModal').classList.remove('hidden');
}

async function sendReport() {
  const pick = $('rpReasons').querySelector('input:checked');
  if (!pick) { $('rpErr').textContent = 'Выбери причину'; return; }
  try {
    await api('reports', { method: 'POST', body: { target: rpTarget.id, reason: pick.value, details: $('rpText').value, context: rpContext } });
    $('reportModal').classList.add('hidden');
    toast('Жалоба отправлена. Спасибо!');
  } catch (e) { $('rpErr').textContent = e.message; }
}

/* ---------- панель модератора ---------- */
const who = (name, handle) => name + (handle ? ' (@' + handle + ')' : '');

function reportCard(r) {
  const card = el('div', 'pack-edit');
  const [kind, num] = (r.context || '').split(':');
  card.append(el('b', null, 'Жалоба на ' + who(r.target, r.target_handle) + (r.target_open > 1 ? ' · всего жалоб: ' + r.target_open : '')));
  card.append(el('div', 'sub', 'От: ' + who(r.reporter, r.reporter_handle) + (CONTEXTS[kind] ? ' · ' + CONTEXTS[kind] + (num ? ' №' + num : '') : '')));
  card.append(el('div', null, '⚠ ' + r.reason_text + (r.details ? ': ' + r.details : '')));
  card.append(el('div', 'sub', fmtDay(toDate(r.created_at)) + ' в ' + fmtTime(toDate(r.created_at))));
  const act = (txt, cls, fn) => { const b = el('button', 'pbtn ' + cls, txt); b.type = 'button'; b.onclick = fn; card.append(b); };
  const resolve = (action, reason) => api('admin/reports/' + r.id + '/resolve', { method: 'POST', body: { action, reason } }).then(() => { renderAdmin(); refreshMe(); }, (e) => { $('adErr').textContent = e.message; });
  if (r.target_banned) card.append(el('div', 'sub', '🚫 Этот пользователь уже заблокирован'));
  else act('🚫 Заблокировать', 'danger', () => { const why = prompt('Причина блокировки (увидит пользователь)', r.reason_text); if (why !== null) resolve('ban', why); });
  act('Отклонить жалобу', '', () => resolve('dismiss'));
  act('Решено без блокировки', 'ghost', () => resolve('resolve'));
  return card;
}

function userRow(u) {
  const row = el('div', 'pick-row'), info = el('span', 'n', who(u.username, u.handle) + (u.is_admin ? ' · админ' : '') + (u.banned ? ' · 🚫 ' + (u.ban_reason || 'заблокирован') : ''));
  row.append(info);
  if (!u.is_admin && u.id !== me.id) {
    const b = el('button', 'pbtn' + (u.banned ? '' : ' danger'), u.banned ? 'Разблокировать' : 'Заблокировать');
    b.type = 'button';
    b.style.cssText = 'width:auto;flex:none;padding:7px 10px';
    b.onclick = async () => {
      try {
        if (u.banned) await api('admin/users/' + u.id + '/unban', { method: 'POST' });
        else { const why = prompt('Причина блокировки (увидит пользователь)', 'Нарушение правил'); if (why === null) return; await api('admin/users/' + u.id + '/ban', { method: 'POST', body: { reason: why } }); }
        renderAdmin();
      } catch (e) { $('adErr').textContent = e.message; }
    };
    row.append(b);
  }
  return row;
}

async function renderAdmin() {
  const body = $('adBody');
  $('adErr').textContent = '';
  document.querySelectorAll('#adminModal .picker-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.ad === adTab));
  $('adSearchWrap').classList.toggle('hidden', adTab !== 'users');
  try {
    const list = adTab === 'reports' ? await api('admin/reports') : await api('admin/users?q=' + encodeURIComponent($('adSearch').value.trim()));
    body.innerHTML = '';
    if (!list.length) body.append(el('div', 'list-empty', adTab === 'reports' ? 'Новых жалоб нет 🎉' : 'Никого не найдено'));
    list.forEach((x) => body.append(adTab === 'reports' ? reportCard(x) : userRow(x)));
  } catch (e) { $('adErr').textContent = e.message; }
}

async function refreshMe() {
  try { me = await api('me'); store.set('me', JSON.stringify(me)); paintAdmin(); } catch { /* ничего */ }
}

function paintAdmin() {
  const b = $('adminBtn');
  if (!b) return;
  b.classList.toggle('hidden', !me.is_admin);
  b.textContent = '🛡 Модерация' + (me.open_reports ? ' (' + me.open_reports + ')' : '');
}

function initModeration() {
  mkModal('reportModal', `<div class="modal-card">
    <div class="prof-name" id="rpTitle"></div>
    <div id="rpReasons" class="pick-list"></div>
    <div class="field" style="width:100%"><textarea id="rpText" rows="3" maxlength="300" placeholder="Расскажи, что случилось (необязательно)"></textarea></div>
    <div id="rpErr" class="prof-err"></div>
    <button id="rpSend" type="button" class="pbtn primary">Отправить жалобу</button>
    <button id="rpCancel" type="button" class="pbtn ghost">Отмена</button></div>`);
  mkModal('adminModal', `<div class="modal-card wall-card">
    <div class="prof-name">🛡 Модерация</div>
    <div class="picker-tabs" style="width:100%"><button type="button" data-ad="reports" class="on">Жалобы</button><button type="button" data-ad="users">Пользователи</button></div>
    <div id="adSearchWrap" class="field hidden" style="width:100%"><input id="adSearch" placeholder="Имя или @юзернейм"></div>
    <div id="adBody" class="pick-list" style="max-height:52vh"></div>
    <div id="adErr" class="prof-err"></div>
    <button id="adClose" type="button" class="pbtn primary">Закрыть</button></div>`);
  $('rpSend').onclick = sendReport;
  $('rpCancel').onclick = () => $('reportModal').classList.add('hidden');
  $('adClose').onclick = () => $('adminModal').classList.add('hidden');
  document.querySelectorAll('#adminModal .picker-tabs button').forEach((b) => { b.onclick = () => { adTab = b.dataset.ad; renderAdmin(); }; });
  let timer = 0;
  $('adSearch').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(renderAdmin, 300); });

  // кнопка «Модерация» в профиле (скрыта у обычных пользователей)
  const adminBtn = el('button', 'pbtn hidden', '🛡 Модерация');
  adminBtn.id = 'adminBtn'; adminBtn.type = 'button';
  adminBtn.onclick = () => { closeProfile(); adTab = 'reports'; $('adSearch').value = ''; $('adminModal').classList.remove('hidden'); renderAdmin(); };
  $('logoutBtn').before(adminBtn);

  // кнопка жалобы в карточке собеседника
  const rb = el('button', 'pbtn danger', '🚩 Пожаловаться');
  rb.type = 'button';
  rb.onclick = () => { $('contactModal').classList.add('hidden'); if (peer) openReport(peer, 'chat'); };
  $('closeContact').before(rb);
}
// END
