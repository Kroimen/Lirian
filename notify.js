// Уведомления: лайки, комментарии и жалобы. Пишутся в базу и сразу «пингуют» получателя по сокету
module.exports = function ({ q, io }) {
  // userId — кому, actor — кто сделал (для жалоб на тебя автор не указывается), post — номер поста
  async function push(userId, type, { actor = null, post = null, data = '' } = {}) {
    if (!userId || userId === actor) return;
    try {
      await q('INSERT INTO notifications (user_id, type, actor_id, post_id, data) VALUES ($1, $2, $3, $4, $5)',
        [userId, type, actor, post, String(data).slice(0, 200)]);
      io.to('user:' + userId).emit('notify', { type });
    } catch (e) { console.error('уведомление не сохранилось:', e.message); }
  }
  // Убрать уведомление, если действие отменили (например, сняли лайк)
  async function drop(type, actor, post) {
    try { await q('DELETE FROM notifications WHERE type = $1 AND actor_id = $2 AND post_id = $3', [type, actor, post]); } catch (e) { console.error(e.message); }
  }
  return { push, drop };
};
