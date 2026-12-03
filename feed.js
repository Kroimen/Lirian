// Лента: публикации с фото, лайки, комментарии
let feedLast = 0, feedBusy = false, feedDirty = true, cmCtx = null, postBlob = null;

const postTime = (iso) => { const d = toDate(iso); return fmtDay(d) + ' в ' + fmtTime(d); };

function postCard(p) {
  const card = el('article', 'post');
  const head = el('div', 'post-head');
  head.append(makeAvatar({ id: p.user_id, username: p.username, has_avatar: p.has_avatar, avatar_v: p.avatar_v }, false));
  const who = el('div', 'post-who');
  who.append(el('b', null, p.username), el('span', 'sub', (p.handle ? '@' + p.handle + ' · ' : '') + postTime(p.created_at)));
  head.append(who);
  if (p.user_id !== me.id) {
    const flag = el('button', 'member-x', '🚩');
    flag.title = 'Пожаловаться';
    flag.onclick = () => openReport({ id: p.user_id, username: p.username, handle: p.handle }, 'post:' + p.id);
    head.append(flag);
  }
  if (p.user_id === me.id) {
    const del = el('button', 'member-x', '🗑');
    del.title = 'Удалить публикацию';
    del.onclick = async () => {
      if (!confirm('Удалить публикацию?')) return;
      try { await api('posts/' + p.id, { method: 'DELETE' }); card.remove(); } catch (e) { toast(e.message); }
    };
    head.append(del);
  }
  card.append(head);
  if (p.has_image) {
    const im = el('img', 'post-img');
    im.alt = '';
    authBlob('/api/post-image/' + p.id)
      .then((u) => { im.src = u; im.onclick = () => openLightbox(u); })
      .catch(() => im.replaceWith(el('div', 'list-empty', 'Фото недоступно')));
    card.append(im);
  }
  const acts = el('div', 'post-acts');
  const like = el('button', 'act'), cm = el('button', 'act', '💬 ' + p.comments);
  const paint = () => { like.textContent = (p.liked ? '❤️ ' : '🤍 ') + p.likes; };
  paint();
  like.onclick = async () => {
    try { const d = await api('posts/' + p.id + '/like', { method: 'POST' }); p.liked = d.liked; p.likes = d.likes; paint(); }
    catch (e) { toast(e.message); }
  };
  cm.onclick = () => openComments(p, cm);
  acts.append(like, cm);
  card.append(acts);
  if (p.caption) {
    const c = el('div', 'post-cap');
    c.append(el('b', null, p.username + ' '), document.createTextNode(p.caption));
    card.append(c);
  }
  return card;
}

async function loadFeed(reset) {
  if (feedBusy) return;
  feedBusy = true;
  try {
    if (reset) { feedLast = 0; $('feedList').innerHTML = ''; }
    const rows = await api('posts' + (feedLast ? '?before=' + feedLast : ''));
    rows.forEach((p) => { $('feedList').append(postCard(p)); feedLast = p.id; });
    if (reset && !rows.length) $('feedList').append(el('div', 'list-empty', 'Пока нет ни одной публикации. Будь первым!'));
    $('feedMore').classList.toggle('hidden', rows.length < 10);
    $('feedNew').classList.add('hidden');
    feedDirty = false;
  } catch (e) { toast(e.message); } finally { feedBusy = false; }
}

function openFeedTab() {
  $('tabFeedDot').classList.add('hidden');
  if (feedDirty) loadFeed(true);
}

// Кто-то опубликовал или удалил пост
function onFeedChanged() {
  feedDirty = true;
  if (curTab === 'feed') $('feedNew').classList.remove('hidden');
  else $('tabFeedDot').classList.remove('hidden');
}

/* ---------- комментарии ---------- */
async function renderComments() {
  const { p, btn } = cmCtx, box = $('cmList');
  box.innerHTML = '';
  try {
    const list = await api('posts/' + p.id + '/comments');
    if (!list.length) box.append(el('div', 'list-empty', 'Комментариев пока нет'));
    list.forEach((c) => {
      const row = el('div', 'cm-row'), t = el('div', 'n');
      t.append(el('b', null, c.username + ' '), document.createTextNode(c.text));
      row.append(t);
      if (c.user_id === me.id || p.user_id === me.id) {
        const x = el('button', 'member-x', '✕');
        x.onclick = async () => {
          try { await api('comments/' + c.id, { method: 'DELETE' }); renderComments(); } catch (e) { $('cmErr').textContent = e.message; }
        };
        row.append(x);
      }
      box.append(row);
    });
    p.comments = list.length;
    btn.textContent = '💬 ' + p.comments;
  } catch (e) { $('cmErr').textContent = e.message; }
}

function openComments(p, btn) {
  cmCtx = { p, btn };
  $('cmErr').textContent = '';
  $('cmText').value = '';
  $('commentsModal').classList.remove('hidden');
  renderComments();
}

/* ---------- новая публикация ---------- */
function openPostModal() {
  postBlob = null;
  $('postPreview').classList.add('hidden');
  $('postText').value = '';
  $('postErr').textContent = '';
  $('postModal').classList.remove('hidden');
}

function initFeed() {
  $('newPost').onclick = openPostModal;
  $('feedNew').onclick = () => loadFeed(true);
  $('feedMore').onclick = () => loadFeed(false);
  $('postPick').onclick = () => $('postFile').click();
  $('postFile').onchange = async () => {
    const f = $('postFile').files[0];
    $('postFile').value = '';
    if (!f) return;
    try {
      postBlob = await compressImage(f, 1080);
      $('postPreview').src = URL.createObjectURL(postBlob);
      $('postPreview').classList.remove('hidden');
      $('postErr').textContent = '';
    } catch (e) { $('postErr').textContent = e.message; }
  };
  $('postSend').onclick = async () => {
    const text = $('postText').value.trim(), err = $('postErr');
    err.textContent = '';
    if (!postBlob && !text) { err.textContent = 'Добавь фото или текст'; return; }
    $('postSend').disabled = true;
    try {
      const r = postBlob
        ? await fetch('/api/posts?caption=' + encodeURIComponent(text), { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer ' + token }, body: postBlob })
        : await fetch('/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ caption: text }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Ошибка сервера (' + r.status + ')');
      $('postModal').classList.add('hidden');
      await loadFeed(true);
    } catch (e) { err.textContent = e.message; } finally { $('postSend').disabled = false; }
  };
  $('postCancel').onclick = () => $('postModal').classList.add('hidden');
  $('cmSend').onclick = async () => {
    const text = $('cmText').value.trim();
    if (!text || !cmCtx) return;
    try {
      await api('posts/' + cmCtx.p.id + '/comments', { method: 'POST', body: { text } });
      $('cmText').value = '';
      renderComments();
    } catch (e) { $('cmErr').textContent = e.message; }
  };
  $('cmText').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('cmSend').click(); });
  $('cmClose').onclick = () => $('commentsModal').classList.add('hidden');
  ['postModal', 'commentsModal'].forEach((id) => $(id).addEventListener('click', (e) => { if (e.target.id === id) $(id).classList.add('hidden'); }));
}
// END
