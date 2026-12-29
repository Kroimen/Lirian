// Темы оформления: свои цвета интерфейса, сохранённые темы, обмен по коду и каталог
const crypto = require('crypto');
const { cleanName } = require('./names');

// Какие цвета можно менять (имена совпадают с CSS-переменными страницы, см. theme-presets.js)
const KEYS = ['primary', 'primary-glow', 'primary-bright', 'primary-dim', 'bg', 'panel-solid', 'surface-c', 'text', 'text-muted', 'text-dim',
  'danger', 'online', 'bubble-out', 'bubble-out-2', 'bubble-out-text', 'board-light', 'board-dark'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // без похожих знаков: 0/O, 1/I
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

// Принимаем только цвета вида #rrggbb из списка, больше ничего (это защита от подмены чужого кода в стилях)
function cleanColors(o) {
  const out = {};
  if (o && typeof o === 'object') for (const k of KEYS) if (HEX.test(String(o[k] || ''))) out[k] = String(o[k]).toLowerCase();
  return out;
}
const parse = (row) => ({ ...row, colors: (() => { try { return cleanColors(JSON.parse(row.colors)); } catch { return {}; } })() });

module.exports = function ({ app, q, auth, wrap }) {
  const idOf = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };

  // Включённая у тебя тема: хранится в аккаунте, поэтому одинакова на всех устройствах
  app.put('/api/theme', auth, wrap(async (req, res) => {
    const colors = cleanColors((req.body || {}).colors);
    await q('INSERT INTO profile_extra (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [req.user.id]);
    await q('UPDATE profile_extra SET theme = $1 WHERE user_id = $2', [Object.keys(colors).length ? JSON.stringify(colors) : '', req.user.id]);
    res.json({ colors });
  }));

  app.get('/api/themes/mine', auth, wrap(async (req, res) => {
    const r = await q('SELECT id, name, colors, code, shared FROM themes WHERE owner_id = $1 ORDER BY id DESC', [req.user.id]);
    res.json(r.rows.map(parse));
  }));

  async function insertTheme(owner, name, colors) {
    for (let i = 0; i < 5; i++) {
      try {
        const r = await q('INSERT INTO themes (owner_id, name, colors, code) VALUES ($1, $2, $3, $4) RETURNING id, name, colors, code, shared',
          [owner, name, JSON.stringify(colors), newCode()]);
        return parse(r.rows[0]);
      } catch (e) { if (e.code !== '23505') throw e; }   // код уже занят: пробуем другой
    }
    throw new Error('не удалось придумать код темы');
  }
  async function tooMany(uid) {
    return (await q('SELECT count(*)::int AS n FROM themes WHERE owner_id = $1', [uid])).rows[0].n >= 20;
  }

  app.post('/api/themes', auth, wrap(async (req, res) => {
    const b = req.body || {};
    const name = cleanName(b.name, '').slice(0, 30);
    const colors = cleanColors(b.colors);
    if (!name) return res.status(400).json({ error: 'Назови тему' });
    if (!Object.keys(colors).length) return res.status(400).json({ error: 'Сначала поменяй хотя бы один цвет' });
    if (await tooMany(req.user.id)) return res.status(400).json({ error: 'Можно хранить не больше 20 тем. Удали ненужные' });
    res.json(await insertTheme(req.user.id, name, colors));
  }));

  app.delete('/api/themes/:id', auth, wrap(async (req, res) => {
    await q('DELETE FROM themes WHERE id = $1 AND owner_id = $2', [idOf(req.params.id), req.user.id]);
    res.json({ ok: true });
  }));

  // Показывать ли тему в общем каталоге (по коду её всё равно можно отправить кому угодно)
  app.put('/api/themes/:id/shared', auth, wrap(async (req, res) => {
    const on = !!(req.body || {}).shared;
    const r = await q('UPDATE themes SET shared = $1 WHERE id = $2 AND owner_id = $3', [on, idOf(req.params.id), req.user.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Тема не найдена' });
    res.json({ shared: on });
  }));

  app.get('/api/themes/catalog', auth, wrap(async (req, res) => {
    const r = await q(
      `SELECT t.id, t.name, t.colors, u.username AS owner, u.handle AS owner_handle
       FROM themes t JOIN users u ON u.id = t.owner_id WHERE t.shared AND NOT u.banned ORDER BY t.id DESC LIMIT 50`
    );
    res.json(r.rows.map(parse));
  }));

  // Взять чужую тему себе: по коду (любая) или по номеру из каталога (только выложенная). Получается своя копия
  app.post('/api/themes/import', auth, wrap(async (req, res) => {
    const b = req.body || {};
    const code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    let src;
    if (code) src = (await q('SELECT name, colors FROM themes WHERE code = $1', [code])).rows[0];
    else src = (await q('SELECT name, colors FROM themes WHERE id = $1 AND shared', [idOf(b.id)])).rows[0];
    if (!src) return res.status(404).json({ error: 'Тема с таким кодом не найдена' });
    if (await tooMany(req.user.id)) return res.status(400).json({ error: 'Можно хранить не больше 20 тем. Удали ненужные' });
    res.json(await insertTheme(req.user.id, src.name, cleanColors(JSON.parse(src.colors))));
  }));
};
