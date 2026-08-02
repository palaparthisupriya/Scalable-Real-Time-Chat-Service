import { WebSocketServer } from 'ws';
import { handleConnection } from './handler.js';

export function createWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ server: httpServer });

  wss.on('connection', (socket, req) => {
    handleConnection(socket, req);
  });

  console.log('WebSocket server attached to HTTP server.');
  return wss;
}
