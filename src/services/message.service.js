import { pool } from '../config/db.js';
import { redis } from '../config/redis.js';
import { isMember } from './room.service.js';

export async function getPaginatedMessages({ roomId, userId, page = 1, limit = 50 }) {
  // Check membership
  const member = await isMember(userId, roomId);
  if (!member) {
    throw { status: 403, message: 'Forbidden: You are not a member of this room' };
  }

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = parseInt(limit, 10) || 50;
  const cacheKey = `room:${roomId}:messages`;

  // Redis Cache-Aside for Page 1
  if (pageNum === 1 && limitNum <= 50) {
    try {
      const cachedMessages = await redis.lrange(cacheKey, 0, limitNum - 1);
      if (cachedMessages && cachedMessages.length > 0) {
        console.log(`[Cache Hit] Serving room ${roomId} messages from Redis`);
        return cachedMessages.map((msg) => JSON.parse(msg));
      }
    } catch (err) {
      console.error('[Redis Cache Error] Skipping cache read:', err);
    }
  }

  // Cache Miss or Page > 1 -> Fetch from Database
  console.log(`[Cache Miss/DB] Querying DB for room ${roomId} messages (page: ${pageNum})`);
  const offset = (pageNum - 1) * limitNum;

  const result = await pool.query(
    `SELECT m.id, m.room_id, m.sender_id, u.username AS sender_username, m.content, m.created_at
     FROM messages m
     JOIN users u ON m.sender_id = u.id
     WHERE m.room_id = $1
     ORDER BY m.created_at DESC
     LIMIT $2 OFFSET $3`,
    [roomId, limitNum, offset]
  );

  const messages = result.rows;

  // Populate Redis cache if page 1 cache miss
  if (pageNum === 1 && messages.length > 0) {
    try {
      // Clear key and push latest items in reverse (oldest first or newest first)
      await redis.del(cacheKey);
      const pipeline = redis.pipeline();
      // Since messages are ordered DESC, LPUSH in reverse order so head is newest
      for (let i = messages.length - 1; i >= 0; i--) {
        pipeline.lpush(cacheKey, JSON.stringify(messages[i]));
      }
      pipeline.ltrim(cacheKey, 0, 49);
      await pipeline.exec();
    } catch (err) {
      console.error('[Redis Cache Error] Failed to populate cache:', err);
    }
  }

  return messages;
}

export async function createAndSaveMessage({ roomId, senderId, content }) {
  // Save to DB
  const res = await pool.query(
    `INSERT INTO messages (room_id, sender_id, content)
     VALUES ($1, $2, $3)
     RETURNING id, room_id, sender_id, content, created_at`,
    [roomId, senderId, content]
  );

  const message = res.rows[0];

  // Fetch sender username for payload
  const userRes = await pool.query('SELECT username FROM users WHERE id = $1', [senderId]);
  message.sender_username = userRes.rows[0]?.username || 'Unknown';

  // Cache Write-Through into Redis
  const cacheKey = `room:${roomId}:messages`;
  try {
    await redis.lpush(cacheKey, JSON.stringify(message));
    await redis.ltrim(cacheKey, 0, 49);
  } catch (err) {
    console.error('[Redis Cache Error] Failed to write-through message:', err);
  }

  return message;
}
