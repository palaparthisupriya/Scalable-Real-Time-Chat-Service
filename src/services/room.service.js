import { pool } from '../config/db.js';

export async function createRoom({ name, is_private = false, userId }) {
  if (!name) {
    throw { status: 400, message: 'Room name is required' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const roomRes = await client.query(
      `INSERT INTO rooms (name, created_by, is_private)
       VALUES ($1, $2, $3)
       RETURNING id, name, created_by, is_private, created_at`,
      [name, userId, is_private]
    );

    const room = roomRes.rows[0];

    // Automatically add creator to room_members
    await client.query(
      `INSERT INTO room_members (room_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [room.id, userId]
    );

    await client.query('COMMIT');
    return room;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getRoomsForUser(userId) {
  const query = `
    SELECT DISTINCT r.id, r.name, r.created_by, r.is_private, r.created_at
    FROM rooms r
    LEFT JOIN room_members rm ON r.id = rm.room_id
    WHERE r.is_private = FALSE OR rm.user_id = $1
    ORDER BY r.created_at DESC
  `;
  const result = await pool.query(query, [userId]);
  return result.rows;
}

export async function joinRoom({ roomId, userId }) {
  // Check if room exists
  const roomRes = await pool.query('SELECT id, is_private FROM rooms WHERE id = $1', [roomId]);
  if (roomRes.rows.length === 0) {
    throw { status: 404, message: 'Room not found' };
  }

  await pool.query(
    `INSERT INTO room_members (room_id, user_id)
     VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [roomId, userId]
  );

  return { message: 'Successfully joined room', roomId, userId };
}

export async function isMember(userId, roomId) {
  const result = await pool.query(
    'SELECT 1 FROM room_members WHERE room_id = $1 AND user_id = $2',
    [roomId, userId]
  );
  return result.rows.length > 0;
}

export async function getUserRoomIds(userId) {
  const result = await pool.query('SELECT room_id FROM room_members WHERE user_id = $1', [userId]);
  return result.rows.map(r => r.room_id);
}
