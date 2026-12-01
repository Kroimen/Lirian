// Имена как в Telegram: юзернейм (@handle) уникален и пишется только латиницей, имя профиля может быть на любом языке
const RESERVED = ['admin', 'administrator', 'support', 'moderator', 'system', 'root', 'staff', 'official'];

// Возвращает юзернейм в нижнем регистре или '' если он не подходит.
// Правила: 5–32 символа, латиница, цифры и _, начинается с буквы, без двойного _ и без _ в конце.
// Проверка идёт по исходной строке, чтобы похожие на латиницу символы других алфавитов не проходили
function normHandle(v) {
  const raw = String(v == null ? '' : v).trim().replace(/^@/, '');
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(raw)) return '';
  const h = raw.toLowerCase();
  if (h.includes('__') || h.endsWith('_') || RESERVED.includes(h)) return '';
  return h;
}

// Имя профиля: любые языки, эмодзи и символы, но без невидимых и управляющих знаков, до 32 символов
function cleanName(v, fallback) {
  let n = String(v == null ? '' : v).normalize('NFC')
    .replace(/[\u0000-\u001F\u007F-\u009F\u00AD\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  n = Array.from(n).slice(0, 32).join('');
  return n || fallback || '';
}

// Пока у старого аккаунта нет юзернейма, его прежнее имя нельзя занять чужим юзернеймом
async function legacyClash(q, handle, exceptId) {
  const r = await q('SELECT 1 FROM users WHERE handle IS NULL AND lower(username) = $1 AND id <> $2', [handle, exceptId || 0]);
  return r.rowCount > 0;
}

const HANDLE_HELP = 'Юзернейм: 5–32 символа, только латиница, цифры и _, начинается с буквы';
module.exports = { normHandle, cleanName, legacyClash, HANDLE_HELP };
