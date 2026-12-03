// Отправка сообщений: личные чаты и группы (у групп в клиенте отрицательный id: -номер группы)
// opts: stickerId — отправить стикер, imageType — тип картинки (по умолчанию JPEG, для GIF 'image/gif')
module.exports = function ({ q, io }) {
  async function send(from, to, text, image, opts = {}) {
    const sticker = opts.stickerId || null;
    const type = image ? opts.imageType || 'image/jpeg' : null;
    let row, rooms;
    if (to < 0) {
      const gid = -to;
      const members = await q('SELECT user_id FROM group_members WHERE group_id = $1', [gid]);
      if (!members.rows.some((m) => m.user_id === from)) return null;
      const r = await q(
        `INSERT INTO messages (from_id, to_id, group_id, text, image, image_type, sticker_id) VALUES ($1, 0, $2, $3, $4, $5, $6)
         RETURNING id, from_id, -group_id AS to_id, group_id, text, created_at, (image IS NOT NULL) AS has_image, sticker_id`,
        [from, gid, text, image, type, sticker]
      );
      row = r.rows[0];
      row.from_name = (await q('SELECT username FROM users WHERE id = $1', [from])).rows[0].username;
      rooms = members.rows.map((m) => 'user:' + m.user_id);
    } else {
      if (to < 1 || !(await q('SELECT 1 FROM users WHERE id = $1 AND NOT banned', [to])).rowCount) return null;
      const r = await q(
        `INSERT INTO messages (from_id, to_id, text, image, image_type, sticker_id) VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, from_id, to_id, NULL::int AS group_id, text, created_at, (image IS NOT NULL) AS has_image, sticker_id`,
        [from, to, text, image, type, sticker]
      );
      row = r.rows[0];
      rooms = ['user:' + to, 'user:' + from];
    }
    io.to(rooms).emit('message', row);
    return row;
  }
  return { send };
};
