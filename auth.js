// Вход: по паролю (по умолчанию) или по коду из письма. Режим выбирает сервер (AUTH_MODE)
function initAuth() {
  const err = $('err');
  let email = '';
  const show = (msg, muted) => { err.style.color = muted ? 'var(--text-muted)' : ''; err.textContent = msg; };

  async function post(path, body) {
    let r;
    try {
      r = await fetch('/api/auth/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch { return { ok: false, data: { error: 'Нет связи с сервером. Проверь интернет' } }; }
    return { ok: r.ok, data: await r.json().catch(() => ({})) };
  }

  function done(data) {
    token = data.token; me = data.user;
    store.set('token', token);
    store.set('me', JSON.stringify(me));
    start();
  }

  /* ---- по паролю ---- */
  async function passAuth(kind) {
    const name = $('username').value.trim(), pass = $('password').value;
    if (!name || !pass) { show('Введи юзернейм и пароль'); return; }
    $('login').disabled = true; $('register').disabled = true;
    const slow = setTimeout(() => show('Сервер просыпается, это может занять до минуты…', true), 3000);
    show('Отправляю запрос…', true);
    const { ok, data } = await post(kind, { handle: name, name: $('regName').value.trim(), password: pass });
    clearTimeout(slow);
    $('login').disabled = false; $('register').disabled = false;
    if (!ok) { show((data.error || 'Ошибка сервера') + (data.reason ? ': ' + data.reason : '')); return; }
    done(data);
  }
  $('login').onclick = () => { $('regNameWrap').classList.add('hidden'); $('register').textContent = 'Создать аккаунт'; passAuth('login'); };
  // «Создать аккаунт»: первое нажатие открывает поле для имени профиля, второе регистрирует
  $('register').onclick = () => {
    if ($('regNameWrap').classList.contains('hidden')) {
      $('regNameWrap').classList.remove('hidden');
      $('register').textContent = 'Зарегистрироваться';
      show('Юзернейм: латиница, 5–32 символа. Имя в профиле может быть любым', true);
      return;
    }
    passAuth('register');
  };
  $('password').addEventListener('keydown', (e) => { if (e.key === 'Enter') passAuth('login'); });

  /* ---- по почте ---- */
  function step(n) {
    $('stepEmail').classList.toggle('hidden', n !== 1);
    $('stepCode').classList.toggle('hidden', n !== 2);
    $('getCode').classList.toggle('hidden', n !== 1);
    $('verify').classList.toggle('hidden', n !== 2);
    $('backBtn').classList.toggle('hidden', n !== 2);
    $('resend').classList.toggle('hidden', n !== 2);
    show('');
  }
  async function sendCode() {
    email = $('email').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { show('Введи правильный адрес почты'); return; }
    $('getCode').disabled = true; $('resend').disabled = true;
    show('Отправляю код…', true);
    const { ok, data } = await post('request', { email });
    $('getCode').disabled = false; $('resend').disabled = false;
    if (!ok) { show(data.error || 'Ошибка сервера'); return; }
    $('codeHint').textContent = 'Код отправлен на ' + email + '. Если письма нет, загляни в «Спам».';
    step(2);
    $('code').value = '';
    $('code').focus();
  }
  async function verify() {
    const code = $('code').value.replace(/\D/g, '');
    if (code.length !== 6) { show('Введи 6 цифр из письма'); return; }
    $('verify').disabled = true;
    show('Проверяю…', true);
    const { ok, data } = await post('verify', { email, code, handle: $('newHandle').value.trim(), name: $('newName').value.trim() });
    $('verify').disabled = false;
    if (data.needUsername) { $('nameField').classList.remove('hidden'); $('newHandle').focus(); show(data.error || ''); return; }
    if (!ok) { show((data.error || 'Ошибка сервера') + (data.reason ? ': ' + data.reason : '')); return; }
    done(data);
  }
  $('getCode').onclick = sendCode;
  $('resend').onclick = sendCode;
  $('verify').onclick = verify;
  $('backBtn').onclick = () => step(1);
  $('email').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendCode(); });
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') verify(); });
  $('newName').addEventListener('keydown', (e) => { if (e.key === 'Enter') verify(); });

  /* ---- какой режим включён на сервере ---- */
  function setMode(mode) {
    $('emailForm').classList.toggle('hidden', mode !== 'email');
    $('passForm').classList.toggle('hidden', mode === 'email');
    $('openPass').classList.toggle('hidden', mode === 'email');
  }
  setMode('password');
  fetch('/api/auth/mode').then((r) => r.json()).then((d) => setMode(d.mode)).catch(() => {});
}
// END
