// Безопасность: смена пароля и выход на всех устройствах
function initSecurity() {
  $('openPass').onclick = () => {
    closeProfile();
    $('passErr').textContent = '';
    ['pCur', 'pNew', 'pNew2'].forEach((i) => { $(i).value = ''; });
    $('passModal').classList.remove('hidden');
  };
  $('closePass').onclick = () => $('passModal').classList.add('hidden');
  $('passModal').addEventListener('click', (e) => { if (e.target.id === 'passModal') $('passModal').classList.add('hidden'); });
  $('savePass').onclick = async () => {
    const err = $('passErr');
    const next = $('pNew').value;
    if (next.length < 8) { err.textContent = 'Новый пароль: от 8 символов'; return; }
    if (next !== $('pNew2').value) { err.textContent = 'Пароли не совпадают'; return; }
    err.textContent = '';
    try {
      const d = await api('password', { method: 'PUT', body: { current: $('pCur').value, next } });
      store.set('token', d.token);
      location.reload();
    } catch (e) { err.textContent = e.message; }
  };
  $('logoutAll').onclick = async () => {
    if (!confirm('Выйти на всех устройствах, кроме этого?')) return;
    try {
      const d = await api('logout-all', { method: 'POST' });
      store.set('token', d.token);
      location.reload();
    } catch (e) { $('profErr').textContent = e.message; }
  };
}
// END
