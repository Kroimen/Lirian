// Вкладка «Уведомления»: лайки, комментарии и жалобы
const REASON_NAMES = Object.fromEntries(REPORT_REASONS);

function paintNotifBadge(n) {
  const b = $('tabNotifBadge');
  b.textContent = n > 99 ? '99+' : String(n);
  b.classList.toggle('hidden', !n);
}

async function refreshNotifCount() {
  try { paintNotifBadge((await api('notifications/count')).n); } catch { /* значок просто не обновится */ }
}

function notifRow(n) {
  const row = el('div', 'notif' + (n.seen ? '' : ' new'));
  const person = n.actor ? n.actor + (n.actor_handle ? ' (@' + n.actor_handle + ')' : '') : '';
  const reason = REASON_NAMES[n.data] || n.data;
  const t = el('div', 't');
  let icon;
  if (n.type === 'like' || n.type === 'comment') {
    icon = makeAvatar({ id: n.actor_id, username: n.actor || '?', has_avatar: n.actor_has_avatar, avatar_v: n.actor_avatar_v }, false);
    t.append(el('b', null, n.actor || 'Пользователь'),
      document.createTextNode(n.type === 'like' ? ' поставил(а) лайк твоей публикации' : ' прокомментировал(а) твою публикацию: «' + n.data + '»'));
    row.onclick = () => setTab('feed');
  } else if (n.type === 'report_sent') {
    icon = el('div', 'notif-ic', '🚩');
    t.append(document.createTextNode('Ты подал(а) жалобу на '), el('b', null, person), document.createTextNode(': ' + reason));
  } else {
    icon = el('div', 'notif-ic', '🚩');
    t.append(document.createTextNode('На тебя подали жалобу: ' + reason + '. Её рассмотрит модератор'));
  }
  const d = toDate(n.created_at);
  t.append(el('div', 'sub', fmtDay(d) + ' в ' + fmtTime(d)));
  row.append(icon, t);
  return row;
}

async function openNotifs() {
  const box = $('notifList');
  try {
    const list = await api('notifications');
    box.innerHTML = '';
    if (!list.length) box.append(el('div', 'list-empty', 'Пока ничего нет. Здесь появятся лайки, комментарии и жалобы'));
    list.forEach((n) => box.append(notifRow(n)));
    // всё показано, значит прочитано; подсветка новых остаётся до следующего открытия
    if (list.some((n) => !n.seen)) { await api('notifications/seen', { method: 'POST' }); paintNotifBadge(0); }
  } catch (e) { box.innerHTML = ''; box.append(el('div', 'list-empty', e.message)); }
}

// Пришло новое уведомление
function onNotify() {
  if (curTab === 'notifs') openNotifs(); else refreshNotifCount();
}

function initNotifs() {
  $('notifClear').onclick = async () => {
    if (!confirm('Удалить все уведомления?')) return;
    try { await api('notifications', { method: 'DELETE' }); openNotifs(); } catch (e) { toast(e.message); }
  };
  refreshNotifCount();
}
// END
