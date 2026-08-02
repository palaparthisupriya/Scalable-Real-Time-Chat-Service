import { v4 as uuidv4 } from 'uuid';
import { verifyToken } from '../utils/auth.js';
import { isMember, getUserRoomIds } from '../services/room.service.js';
import { createAndSaveMessage } from '../services/message.service.js';
import { setUserOnline, setUserOffline, getUserPresence } from '../services/presence.service.js';
import { addNotificationJob } from '../config/queue.js';
import { pool } from '../config/db.js';

// In-memory socket room tracking
// roomSubscriptions: roomId -> Set of socket instances
const roomSubscriptions = new Map();
// userSockets: userId -> Set of socket instances
const userSockets = new Map();

function sendJson(socket, payload) {
  if (socket.readyState === 1) { // OPEN
    socket.send(JSON.stringify(payload));
  }
}

export function broadcastToRoom(roomId, payload, excludeSocket = null) {
  const sockets = roomSubscriptions.get(roomId);
  if (!sockets) return;

  for (const socket of sockets) {
    if (socket !== excludeSocket && socket.readyState === 1) {
      socket.send(JSON.stringify(payload));
    }
  }
}

export async function broadcastPresenceToUserRooms(userId, username, status) {
  try {
    const roomIds = await getUserRoomIds(userId);
    const eventPayload = {
      event: 'presence.update',
      data: { userId, username, status },
    };

    for (const roomId of roomIds) {
      broadcastToRoom(roomId, eventPayload);
    }
  } catch (err) {
    console.error(`[Presence Broadcast Error] User ${userId}:`, err);
  }
}

export async function handleConnection(socket, req) {
  socket.socketId = uuidv4();

  // Try authenticating via URL query parameters
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token');

  let authenticatedUser = null;
  if (token) {
    authenticatedUser = verifyToken(token);
  }

  if (!authenticatedUser) {
    // Give 3 seconds for initial auth message if token not in query
    let authTimeout = setTimeout(() => {
      if (!socket.user) {
        socket.close(4001, 'Unauthorized: Invalid or missing token');
      }
    }, 3000);

    socket.on('message', async function handleFirstAuthMessage(rawMessage) {
      try {
        const data = JSON.parse(rawMessage.toString());
        if (data.event === 'auth' && data.token) {
          const user = verifyToken(data.token);
          if (user) {
            clearTimeout(authTimeout);
            socket.user = user;
            socket.removeListener('message', handleFirstAuthMessage);
            await setupAuthenticatedSocket(socket);
            sendJson(socket, { event: 'auth.success', data: { userId: user.id, username: user.username } });
          } else {
            socket.close(4001, 'Unauthorized: Invalid token');
          }
        }
      } catch (e) {
        // Ignore unparseable first message
      }
    });

    return;
  }

  socket.user = authenticatedUser;
  await setupAuthenticatedSocket(socket);
  sendJson(socket, { event: 'auth.success', data: { userId: authenticatedUser.id, username: authenticatedUser.username } });
}

async function setupAuthenticatedSocket(socket) {
  const userId = socket.user.id;
  const username = socket.user.username;

  // Track socket per user
  if (!userSockets.has(userId)) {
    userSockets.set(userId, new Set());
  }
  userSockets.get(userId).add(socket);

  // Set Online in Redis
  const presenceStatus = await setUserOnline(userId, socket.socketId);

  // Subscribe socket to all rooms user is a member of
  const roomIds = await getUserRoomIds(userId);
  for (const roomId of roomIds) {
    if (!roomSubscriptions.has(roomId)) {
      roomSubscriptions.set(roomId, new Set());
    }
    roomSubscriptions.get(roomId).add(socket);
  }

  // Broadcast presence online to user rooms
  await broadcastPresenceToUserRooms(userId, username, 'online');

  console.log(`[WS] User ${username} (${userId}) connected (Socket: ${socket.socketId})`);

  socket.on('message', async (rawMessage) => {
    try {
      const parsed = JSON.parse(rawMessage.toString());
      const { event, payload, data } = parsed;
      const eventData = payload || data || {};

      switch (event) {
        case 'message.send':
          await handleMessageSend(socket, eventData);
          break;
        case 'user.typing.start':
          handleTyping(socket, eventData, 'user.typing.start');
          break;
        case 'user.typing.stop':
          handleTyping(socket, eventData, 'user.typing.stop');
          break;
        case 'room.join':
          await handleRoomJoin(socket, eventData);
          break;
        default:
          console.log(`[WS] Unhandled event: ${event}`);
      }
    } catch (err) {
      console.error('[WS Error] Error handling message:', err);
      sendJson(socket, { event: 'error', data: { message: err.message || 'Invalid format' } });
    }
  });

  socket.on('close', async () => {
    console.log(`[WS] Socket closed for ${username} (${socket.socketId})`);

    // Remove from user sockets map
    const sockets = userSockets.get(userId);
    if (sockets) {
      sockets.delete(socket);
      if (sockets.size === 0) {
        userSockets.delete(userId);
      }
    }

    // Remove from room subscriptions
    for (const [roomId, roomSockets] of roomSubscriptions.entries()) {
      roomSockets.delete(socket);
    }

    // Set Offline in Redis if all sockets closed
    const currentStatus = await setUserOffline(userId, socket.socketId);
    if (currentStatus === 'offline') {
      await broadcastPresenceToUserRooms(userId, username, 'offline');
    }
  });
}

async function handleMessageSend(socket, { roomId, content }) {
  if (!roomId || !content) {
    return sendJson(socket, { event: 'error', data: { message: 'roomId and content are required' } });
  }

  const userId = socket.user.id;
  const username = socket.user.username;

  // Verify membership
  const member = await isMember(userId, roomId);
  if (!member) {
    return sendJson(socket, { event: 'error', data: { message: 'Forbidden: Not a room member' } });
  }

  // Save to DB & Write-Through to Redis Cache
  const savedMessage = await createAndSaveMessage({ roomId, senderId: userId, content });

  // Ensure current socket's room subscription is active
  if (!roomSubscriptions.has(roomId)) {
    roomSubscriptions.set(roomId, new Set());
  }
  roomSubscriptions.get(roomId).add(socket);

  // Broadcast message.receive event to all connected clients in the room
  const messageEvent = {
    event: 'message.receive',
    data: savedMessage,
  };
  broadcastToRoom(roomId, messageEvent);

  // Check for @mentions (regex matching @username)
  const mentionMatches = content.match(/@([a-zA-Z0-9_]+)/g);
  if (mentionMatches && mentionMatches.length > 0) {
    const mentionedUsernames = [...new Set(mentionMatches.map((m) => m.slice(1)))];
    for (const mentionedName of mentionedUsernames) {
      if (mentionedName === username) continue; // Skip self-mentions

      // Query database for mentioned user
      const userRes = await pool.query('SELECT id, username, email FROM users WHERE username = $1', [mentionedName]);
      if (userRes.rows.length > 0) {
        const targetUser = userRes.rows[0];
        const status = await getUserPresence(targetUser.id);

        if (status === 'offline') {
          // Push job to message queue for offline notification
          await addNotificationJob({
            recipientId: targetUser.id,
            recipientUsername: targetUser.username,
            recipientEmail: targetUser.email,
            senderId: userId,
            senderUsername: username,
            roomId,
            messageExcerpt: content.slice(0, 100),
            createdAt: new Date().toISOString(),
          });
        }
      }
    }
  }
}

function handleTyping(socket, { roomId }, eventName) {
  if (!roomId) return;
  const userId = socket.user.id;
  const username = socket.user.username;

  broadcastToRoom(
    roomId,
    {
      event: eventName,
      data: { roomId, userId, username },
    },
    socket // Exclude sender
  );
}

async function handleRoomJoin(socket, { roomId }) {
  if (!roomId) return;
  const userId = socket.user.id;
  const member = await isMember(userId, roomId);
  if (member) {
    if (!roomSubscriptions.has(roomId)) {
      roomSubscriptions.set(roomId, new Set());
    }
    roomSubscriptions.get(roomId).add(socket);
  }
}
