// Игры: список, запуск, сохранения (синхронизируются между устройствами) и рейтинг друзей
const GAMES = {};   // каждая игра регистрируется сама: GAMES.имя = { title, icon, desc, unit, start(root), stop() }
let activeGame = null;
const gameBest = {};

async function gameLoad(name) {
  try { return await api('games/' + name); } catch { return { data: '', score: '0' }; }
}
function gameSave(name, data, score) {
  return api('games/' + name, { method: 'PUT', body: { data: typeof data === 'string' ? data : JSON.stringify(data), score: Math.floor(score || 0) } }).catch(() => {});
}

function stopGame() {
  if (activeGame && GAMES[activeGame] && GAMES[activeGame].stop) GAMES[activeGame].stop();
  activeGame = null;
  $('gameRoot').innerHTML = '';
}

async function showGamesHub() {
  stopGame();
  $('gameStage').classList.add('hidden');
  $('gamesHub').classList.remove('hidden');
  const grid = $('gamesGrid');
  grid.innerHTML = '';
  Object.entries(GAMES).forEach(([id, g]) => {
    const card = el('div', 'game-card');
    const best = el('div', 'best', gameBest[id] ? '🏆 ' + gameBest[id] : '');
    card.append(el('div', 'ic', g.icon), el('div', 't', g.title), el('div', 'd', g.desc), best);
    card.onclick = () => openGame(id);
    grid.append(card);
    gameLoad(id).then((r) => { gameBest[id] = Number(r.score) || 0; best.textContent = gameBest[id] ? '🏆 ' + gameBest[id] : ''; });
  });
}

function openGame(id) {
  stopGame();
  activeGame = id;
  $('gamesHub').classList.add('hidden');
  $('gameStage').classList.remove('hidden');
  $('gameTitle').textContent = GAMES[id].icon + ' ' + GAMES[id].title;
  GAMES[id].start($('gameRoot'));
}

async function showTop() {
  if (!activeGame) return;
  const g = GAMES[activeGame];
  $('topTitle').textContent = '🏆 ' + g.title + ': рейтинг друзей';
  const box = $('topList');
  box.innerHTML = '';
  $('topModal').classList.remove('hidden');
  try {
    const rows = await api('games/' + activeGame + '/top');
    if (!rows.length) box.append(el('div', 'list-empty', 'Пока никого нет. Стань первым!'));
    rows.forEach((r, i) => {
      const row = el('div', 'pick-row');
      row.append(el('span', 'n', (i + 1) + '. ' + r.username + (r.username === me.username ? ' (ты)' : '')), el('b', null, r.score + (g.unit ? ' ' + g.unit : '')));
      box.append(row);
    });
  } catch (e) { box.append(el('div', 'list-empty', e.message)); }
}

function initGames() {
  $('gameBack').onclick = showGamesHub;
  $('gameTop').onclick = showTop;
  $('topClose').onclick = () => $('topModal').classList.add('hidden');
  $('topModal').addEventListener('click', (e) => { if (e.target.id === 'topModal') $('topModal').classList.add('hidden'); });
  // Свернули страницу: прогресс игр сохраняется при stop(), поэтому на всякий случай останавливаем активную игру
  document.addEventListener('visibilitychange', () => { if (document.hidden && activeGame && GAMES[activeGame].pause) GAMES[activeGame].pause(); });
}
// END
