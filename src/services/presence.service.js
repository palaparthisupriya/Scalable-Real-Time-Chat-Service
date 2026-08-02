import { redis } from '../config/redis.js';

export async function setUserOnline(userId, socketId) {
  const presenceKey = `user:presence:${userId}`;
  const socketSetKey = `user:sockets:${userId}`;

  try {
    await redis.sadd(socketSetKey, socketId);
    await redis.set(presenceKey, 'online');
    return 'online';
  } catch (err) {
    console.error(`[Presence] Error setting user ${userId} online:`, err);
    return 'online';
  }
}

export async function setUserOffline(userId, socketId) {
  const presenceKey = `user:presence:${userId}`;
  const socketSetKey = `user:sockets:${userId}`;

  try {
    await redis.srem(socketSetKey, socketId);
    const count = await redis.scard(socketSetKey);
    if (count === 0) {
      await redis.set(presenceKey, 'offline');
      return 'offline';
    }
    return 'online';
  } catch (err) {
    console.error(`[Presence] Error setting user ${userId} offline:`, err);
    return 'offline';
  }
}

export async function getUserPresence(userId) {
  try {
    const status = await redis.get(`user:presence:${userId}`);
    return status || 'offline';
  } catch (err) {
    console.error(`[Presence] Error getting presence for user ${userId}:`, err);
    return 'offline';
  }
}
