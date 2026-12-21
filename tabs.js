// Вкладки: Лента, Чаты, Игры
let curTab = 'chats';

function showTabs() {
  $('tabbar').classList.remove('hidden');
  document.body.classList.add('has-tabs');
}

function setTab(t) {
  stopSong();
  curTab = t;
  $('app').dataset.tab = t;
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  if (t !== 'games') stopGame();
  if (t === 'feed') openFeedTab();
  if (t === 'games') { $('tabGamesDot').classList.add('hidden'); showGamesHub(); }
  if (t === 'notifs') openNotifs();
  if (t === 'profile') renderMe();
}

// Число непрочитанных чатов на значке вкладки «Чаты»
function updateTabBadge() {
  let n = 0;
  unread.forEach((v) => { n += v; });
  const b = $('tabChatsBadge');
  b.textContent = n > 99 ? '99+' : String(n);
  b.classList.toggle('hidden', !n);
}

function initTabs() {
  document.querySelectorAll('#tabbar button').forEach((b) => { b.onclick = () => setTab(b.dataset.tab); });
  // В открытом чате на телефоне панель вкладок прячется, как в Telegram
  new MutationObserver(() => document.body.classList.toggle('chat-open', $('app').classList.contains('in-chat')))
    .observe($('app'), { attributes: true, attributeFilter: ['class'] });
  $('app').dataset.tab = 'chats';
}
// END
