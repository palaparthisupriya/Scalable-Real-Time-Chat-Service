import { Router } from 'express';
import { createRoom, getRooms, joinRoom, getMessages } from './room.controller.js';
import { authenticateToken } from './auth.middleware.js';

const router = Router();

router.use(authenticateToken);

router.post('/', createRoom);
router.get('/', getRooms);
router.post('/:roomId/join', joinRoom);
router.get('/:roomId/messages', getMessages);

export default router;
