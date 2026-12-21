// Создание таблиц и столбцов при запуске сервера (повторный запуск безопасен)
module.exports = async function initDb(q) {
  await q(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL
  )`);
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar BYTEA');
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_v INTEGER NOT NULL DEFAULT 0');
  await q(`CREATE TABLE IF NOT EXISTS messages (
    id SERIAL PRIMARY KEY,
    from_id INTEGER NOT NULL,
    to_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q('ALTER TABLE messages ADD COLUMN IF NOT EXISTS image BYTEA');
  await q("ALTER TABLE users ADD COLUMN IF NOT EXISTS wallpaper TEXT NOT NULL DEFAULT ''");
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS wallpaper_img BYTEA');
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS wallpaper_v INTEGER NOT NULL DEFAULT 0');
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS token_v INTEGER NOT NULL DEFAULT 0');
  // Юзернейм (handle): уникальный, латиница в нижнем регистре. Имя профиля (username) больше не обязано быть уникальным
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS handle TEXT');
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS banned BOOLEAN NOT NULL DEFAULT false');
  await q("ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_reason TEXT NOT NULL DEFAULT ''");
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false');
  await q(`CREATE TABLE IF NOT EXISTS reports (
    id SERIAL PRIMARY KEY, reporter_id INTEGER NOT NULL, target_id INTEGER NOT NULL, reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '', context TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), resolved_by INTEGER, resolved_at TIMESTAMPTZ
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, id)');
  await q(`CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, type TEXT NOT NULL, actor_id INTEGER, post_id INTEGER,
    data TEXT NOT NULL DEFAULT '', seen BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications (user_id, id)');
  await q(`CREATE TABLE IF NOT EXISTS profile_extra (
    user_id INTEGER PRIMARY KEY, cover BYTEA, cover_v INTEGER NOT NULL DEFAULT 0, cover_style TEXT NOT NULL DEFAULT '',
    bg TEXT NOT NULL DEFAULT '', frame TEXT NOT NULL DEFAULT '',
    song_title TEXT NOT NULL DEFAULT '', song_artist TEXT NOT NULL DEFAULT '', song_url TEXT NOT NULL DEFAULT '',
    song_audio BYTEA, song_mime TEXT, song_v INTEGER NOT NULL DEFAULT 0
  )`);
  // Первый администратор: пока админов нет, переменная ADMIN_HANDLE назначает его по юзернейму (потом её лучше убрать)
  if (process.env.ADMIN_HANDLE) {
    await q('UPDATE users SET is_admin = true WHERE handle = $1 AND NOT EXISTS (SELECT 1 FROM users WHERE is_admin)', [process.env.ADMIN_HANDLE.trim().replace(/^@/, '').toLowerCase()]);
  }
  await q('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_username_key');
  await q('CREATE UNIQUE INDEX IF NOT EXISTS users_handle_key ON users (handle)');
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT');
  await q('ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL');
  await q('CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (email)');
  await q(`CREATE TABLE IF NOT EXISTS login_codes (
    email TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_pair ON messages (from_id, to_id, id)');
  await q('ALTER TABLE messages ADD COLUMN IF NOT EXISTS group_id INTEGER');
  await q('ALTER TABLE messages ADD COLUMN IF NOT EXISTS sticker_id INTEGER');
  await q('ALTER TABLE messages ADD COLUMN IF NOT EXISTS image_type TEXT');
  await q(`CREATE TABLE IF NOT EXISTS sticker_packs (
    id SERIAL PRIMARY KEY, owner_id INTEGER NOT NULL, name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q(`CREATE TABLE IF NOT EXISTS stickers (
    id SERIAL PRIMARY KEY, pack_id INTEGER NOT NULL, image BYTEA NOT NULL, mime TEXT NOT NULL, pos INTEGER NOT NULL DEFAULT 0
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_stickers_pack ON stickers (pack_id, id)');
  await q(`CREATE TABLE IF NOT EXISTS user_packs (
    user_id INTEGER NOT NULL, pack_id INTEGER NOT NULL, added_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, pack_id)
  )`);
  await q(`CREATE TABLE IF NOT EXISTS user_gifs (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, gif BYTEA NOT NULL, thumb BYTEA, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_gifs_user ON user_gifs (user_id, id)');
  await q(`CREATE TABLE IF NOT EXISTS posts (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, caption TEXT NOT NULL DEFAULT '', image BYTEA, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q('CREATE TABLE IF NOT EXISTS post_likes (post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (post_id, user_id))');
  await q(`CREATE TABLE IF NOT EXISTS post_comments (
    id SERIAL PRIMARY KEY, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, text TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_comments_post ON post_comments (post_id, id)');
  await q(`CREATE TABLE IF NOT EXISTS chess_games (
    id SERIAL PRIMARY KEY, white_id INTEGER NOT NULL, black_id INTEGER NOT NULL, inviter_id INTEGER NOT NULL,
    fen TEXT NOT NULL, moves TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'invite',
    result TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_chess_white ON chess_games (white_id)');
  await q('CREATE INDEX IF NOT EXISTS idx_chess_black ON chess_games (black_id)');
  await q(`CREATE TABLE IF NOT EXISTS game_saves (
    user_id INTEGER NOT NULL, game TEXT NOT NULL, data TEXT NOT NULL DEFAULT '', score BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, game)
  )`);
  await q("ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT ''");
  await q(`CREATE TABLE IF NOT EXISTS chat_groups (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    owner_id INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q(`CREATE TABLE IF NOT EXISTS group_members (
    group_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, user_id)
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_group_msgs ON messages (group_id, id)');
};
