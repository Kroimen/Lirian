// Профиль: изменить имя и «о себе», удалить аккаунт, карточка собеседника
function initProfile() {
  const hide = (id) => $(id).classList.add('hidden');
  ['editModal', 'delModal', 'contactModal'].forEach((id) =>
    $(id).addEventListener('click', (e) => { if (e.target.id === id) hide(id); }));

  $('editProfile').onclick = () => {
    closeProfile();
    $('eName').value = me.username;
    $('eHandle').value = me.handle || '';
    $('eBio').value = me.bio || '';
    $('eErr').textContent = '';
    $('editModal').classList.remove('hidden');
  };
  $('closeEdit').onclick = () => hide('editModal');
  $('saveEdit').onclick = async () => {
    $('eErr').textContent = '';
    try {
      const d = await api('me', { method: 'PUT', body: { username: $('eName').value, bio: $('eBio').value } });
      me.username = d.username;
      me.bio = d.bio;
      store.set('me', JSON.stringify(me));
      renderMe(); renderUsers();
      const h = $('eHandle').value.trim().replace(/^@/, '');
      if (h && h.toLowerCase() !== me.handle) {
        const r = await api('me/handle', { method: 'PUT', body: { handle: h } });
        me.handle = r.handle;
        store.set('me', JSON.stringify(me));
        renderMe();
      }
      hide('editModal');
    } catch (e) { $('eErr').textContent = e.message; }
  };

  $('deleteAcc').onclick = () => {
    closeProfile();
    $('dName').value = '';
    $('dPass').value = '';
    $('dErr').textContent = '';
    $('dHint').textContent = 'Введи свой юзернейм «' + (me.handle || me.username) + '», чтобы подтвердить удаление.';
    $('dPassWrap').classList.toggle('hidden', !me.has_password);
    $('delModal').classList.remove('hidden');
  };
  $('closeDel').onclick = () => hide('delModal');
  $('confirmDel').onclick = async () => {
    $('dErr').textContent = '';
    try {
      const typed = $('dName').value.trim().replace(/^@/, '');
      await api('me', { method: 'DELETE', body: { confirm: me.handle ? typed.toLowerCase() : typed, password: $('dPass').value } });
      store.clear();
      location.reload();
    } catch (e) { $('dErr').textContent = e.message; }
  };

  $('closeContact').onclick = () => { hide('contactModal'); stopSong(); };

  // Старым аккаунтам нужно выбрать юзернейм (окно нельзя закрыть, пока он не задан)
  $('hSave').onclick = async () => {
    $('hErr').textContent = '';
    try {
      const d = await api('me/handle', { method: 'PUT', body: { handle: $('hName').value } });
      me.handle = d.handle;
      store.set('me', JSON.stringify(me));
      renderMe();
      hide('handleModal');
    } catch (e) { $('hErr').textContent = e.message; }
  };
  $('hName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('hSave').click(); });
  $('hLogout').onclick = () => { if (confirm('Выйти из аккаунта?')) logout(); };
}

// Транслитерация имени в предложение для юзернейма (русские буквы в латиницу)
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const translit = (s) => Array.from(String(s).toLowerCase()).map((c) => (TR[c] !== undefined ? TR[c] : c)).join('')
  .replace(/[^a-z0-9_]/g, '').replace(/^[^a-z]+/, '').slice(0, 32);

function checkHandle() {
  if (me.handle) return;
  const t = translit(me.username);
  $('hName').value = t.length >= 5 ? t : '';
  $('hErr').textContent = '';
  $('handleModal').classList.remove('hidden');
}

// Нажали на шапку личного чата: показываем профиль собеседника
function openContact() {
  if (!peer || peer.id < 0 || isSelf(peer)) return;
  $('cAvatar').replaceChildren(makeAvatar(peer, true));
  $('cName').textContent = peer.username;
  $('cHandle').textContent = peer.handle ? '@' + peer.handle : '';
  $('cStatus').textContent = online.has(peer.id) ? 'в сети' : 'не в сети';
  $('cBio').textContent = peer.bio || 'Пока ничего о себе не рассказал(а)';
  paintProfileCard($('cCard'), $('cCover'), $('cSong'), {});   // сначала чистый вид, потом подгружаем оформление
  api('profile/' + peer.id).then((d) => paintProfileCard($('cCard'), $('cCover'), $('cSong'), d)).catch(() => {});
  $('contactModal').classList.remove('hidden');
}
// END
