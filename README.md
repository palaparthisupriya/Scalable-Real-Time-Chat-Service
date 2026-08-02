# Scalable Real-Time Chat Service

A highly scalable, containerized real-time chat service supporting direct messaging, group rooms, presence tracking, message caching, and asynchronous offline notification processing.

## Tech Stack
- **Node.js (ES Modules)**: Express REST API + `ws` WebSocket Server
- **PostgreSQL**: Relational database for users, rooms, memberships, and messages with composite SQL index `(room_id, created_at DESC)`
- **Redis**: High-speed in-memory store for user presence tracking and top 50 recent message caching
- **BullMQ**: Asynchronous message queue for processing offline `@mention` notifications
- **Docker Compose**: Containerized setup for PostgreSQL, Redis, Application Server, and Worker Process

## Architecture & Features
- **User Authentication**: Secure password hashing (`bcryptjs`) & JSON Web Tokens (JWT).
- **Room Management**: Public and private room creation, user affiliation, and member listing.
- **WebSocket Gateway**: JWT handshake authentication, socket-to-user mapping, dynamic room subscriptions.
- **Real-Time Events**:
  - `message.send` & `message.receive`: Persists message, updates Redis cache, checks for `@mentions`, and broadcasts in real-time.
  - `user.typing.start` / `user.typing.stop`: Transient typing indicators.
  - `presence.update`: Broadcasts online/offline updates across member rooms.
- **Asynchronous Worker**: Decouples offline notification emails from the main server loop.
- **Postman API Collection**: Included in `chat_api.json`.

## Quick Start

### 1. Environment Configuration
Create a `.env` file from `.env.example`:
```env
PORT=3000
JWT_SECRET=super_secret_jwt_key_chat_service_2026
POSTGRES_HOST=localhost
POSTGRES_PORT=54322
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=chat_db
REDIS_HOST=localhost
REDIS_PORT=6379
```

### 2. Run Infrastructure with Docker Compose
```bash
docker compose up -d postgres redis
```

### 3. Install & Start Application
```bash
npm install
npm start
```

### 4. Run Automated Test Suite
```bash
npm test
```
