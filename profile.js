// Профиль: изменить имя и «о себе», удалить аккаунт, карточка собеседника
function initProfile() {
  const hide = (id) => $(id).classList.add('hidden');
  ['editModal', 'delModal', 'contactModal'].forEach((id) =>
    $(id).addEventListener('click', (e) => { if (e.target.id === id) hide(id); }));

  $('editProfile').onclick = () => {
    closeProfile();
    $('eName').value = me.username;
    $('eBio').value = me.bio || '';
    $('eErr').textContent = '';
    $('editModal').classList.remove('hidden');
  };
  $('closeEdit').onclick = () => hide('editModal');
  $('saveEdit').onclick = async () => {
    $('eErr').textContent = '';
    try {
      const d = await api('me', { method: 'PUT', body: { username: $('eName').value.trim(), bio: $('eBio').value } });
      me.username = d.username;
      me.bio = d.bio;
      store.set('me', JSON.stringify(me));
      renderMe();
      renderUsers();
      hide('editModal');
    } catch (e) { $('eErr').textContent = e.message; }
  };

  $('deleteAcc').onclick = () => {
    closeProfile();
    $('dName').value = '';
    $('dPass').value = '';
    $('dErr').textContent = '';
    $('dHint').textContent = 'Введи своё имя «' + me.username + '», чтобы подтвердить удаление.';
    $('dPassWrap').classList.toggle('hidden', !me.has_password);
    $('delModal').classList.remove('hidden');
  };
  $('closeDel').onclick = () => hide('delModal');
  $('confirmDel').onclick = async () => {
    $('dErr').textContent = '';
    try {
      await api('me', { method: 'DELETE', body: { confirm: $('dName').value.trim(), password: $('dPass').value } });
      store.clear();
      location.reload();
    } catch (e) { $('dErr').textContent = e.message; }
  };

  $('closeContact').onclick = () => hide('contactModal');
}

// Нажали на шапку личного чата: показываем профиль собеседника
function openContact() {
  if (!peer || peer.id < 0 || isSelf(peer)) return;
  $('cAvatar').replaceChildren(makeAvatar(peer, true));
  $('cName').textContent = peer.username;
  $('cStatus').textContent = online.has(peer.id) ? 'в сети' : 'не в сети';
  $('cBio').textContent = peer.bio || 'Пока ничего о себе не рассказал(а)';
  $('contactModal').classList.remove('hidden');
}
// END
