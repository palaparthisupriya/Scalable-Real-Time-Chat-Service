import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import { initDb } from './config/db.js';
import authRoutes from './api/auth.routes.js';
import roomRoutes from './api/room.routes.js';
import { createWebSocketServer } from './websockets/server.js';
import './workers/notificationWorker.js'; // Start background worker in app or process

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

const server = http.createServer(app);

// Attach WebSockets
createWebSocketServer(server);

// Start Server
async function startServer() {
  try {
    await initDb();
    server.listen(PORT, () => {
      console.log(`\n=================================================`);
      console.log(`Real-Time Chat Service listening on port ${PORT}`);
      console.log(`REST API: http://localhost:${PORT}/api`);
      console.log(`WebSocket: ws://localhost:${PORT}`);
      console.log(`=================================================\n`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

// Graceful Shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(() => {
    console.log('HTTP and WebSocket server closed.');
    process.exit(0);
  });
});

startServer();
