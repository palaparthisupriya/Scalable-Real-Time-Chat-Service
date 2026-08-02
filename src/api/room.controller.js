import * as roomService from '../services/room.service.js';
import * as messageService from '../services/message.service.js';

export async function createRoom(req, res) {
  try {
    const { name, is_private } = req.body;
    const userId = req.user.id;
    const room = await roomService.createRoom({ name, is_private, userId });
    return res.status(201).json(room);
  } catch (err) {
    console.error('Create Room Error:', err);
    return res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  }
}

export async function getRooms(req, res) {
  try {
    const userId = req.user.id;
    const rooms = await roomService.getRoomsForUser(userId);
    return res.status(200).json(rooms);
  } catch (err) {
    console.error('Get Rooms Error:', err);
    return res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  }
}

export async function joinRoom(req, res) {
  try {
    const { roomId } = req.params;
    const userId = req.user.id;
    const result = await roomService.joinRoom({ roomId, userId });
    return res.status(200).json(result);
  } catch (err) {
    console.error('Join Room Error:', err);
    return res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  }
}

export async function getMessages(req, res) {
  try {
    const { roomId } = req.params;
    const { page, limit } = req.query;
    const userId = req.user.id;

    const messages = await messageService.getPaginatedMessages({
      roomId,
      userId,
      page,
      limit,
    });

    return res.status(200).json(messages);
  } catch (err) {
    console.error('Get Messages Error:', err);
    return res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  }
}
