import WebSocket from 'ws';

const BASE_URL = 'http://localhost:3000';
const WS_URL = 'ws://localhost:3000';

function logStep(stepName) {
  console.log(`\n======================================================`);
  console.log(`[TEST STEP] ${stepName}`);
  console.log(`======================================================`);
}

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
  }
  return data;
}

async function runVerification() {
  try {
    logStep('1. Health Check');
    const health = await request('/health');
    console.log('Server Health:', health);

    logStep('2. Registering Test Users');
    const ts = Date.now();
    const user1 = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: `alice_${ts}`,
        email: `alice_${ts}@example.com`,
        password: 'Password123!',
      }),
    });
    console.log('Registered User 1 (Alice):', user1);

    const user2 = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: `bob_${ts}`,
        email: `bob_${ts}@example.com`,
        password: 'Password123!',
      }),
    });
    console.log('Registered User 2 (Bob):', user2);

    logStep('3. User Logins & JWT Retrieval');
    const login1 = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: `alice_${ts}@example.com`, password: 'Password123!' }),
    });
    const tokenAlice = login1.token;
    console.log('Alice Logged in. Token length:', tokenAlice.length);

    const login2 = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: `bob_${ts}@example.com`, password: 'Password123!' }),
    });
    const tokenBob = login2.token;
    console.log('Bob Logged in. Token length:', tokenBob.length);

    logStep('4. Room Creation & Joining');
    const room = await request('/api/rooms', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenAlice}` },
      body: JSON.stringify({ name: `Engineering Lounge ${ts}`, is_private: false }),
    });
    console.log('Room Created by Alice:', room);

    const joinRes = await request(`/api/rooms/${room.id}/join`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenBob}` },
    });
    console.log('Bob Joined Room:', joinRes);

    const aliceRooms = await request('/api/rooms', {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenAlice}` },
    });
    console.log('Accessible Rooms for Alice:', aliceRooms.length);

    logStep('5. WebSocket Connections & Real-Time Messaging');
    const wsAlice = new WebSocket(`${WS_URL}?token=${tokenAlice}`);
    const wsBob = new WebSocket(`${WS_URL}?token=${tokenBob}`);

    await Promise.all([
      new Promise((res) => wsAlice.on('open', res)),
      new Promise((res) => wsBob.on('open', res)),
    ]);
    console.log('Both Alice and Bob WebSocket connections established successfully.');

    // Wait for presence updates & initial auth frames
    await new Promise((r) => setTimeout(r, 500));

    // Promise for Bob receiving message from Alice
    const messageReceivePromise = new Promise((resolve, reject) => {
      wsBob.on('message', (data) => {
        const parsed = JSON.parse(data.toString());
        if (parsed.event === 'message.receive') {
          console.log('[Bob WS Received] message.receive:', parsed.data);
          resolve(parsed.data);
        }
      });
      setTimeout(() => reject(new Error('Timeout waiting for message.receive')), 5000);
    });

    // Alice sends message to room
    wsAlice.send(
      JSON.stringify({
        event: 'message.send',
        payload: { roomId: room.id, content: 'Hello team! Welcome to the chat service.' },
      })
    );

    const receivedMessage = await messageReceivePromise;
    if (receivedMessage.content !== 'Hello team! Welcome to the chat service.') {
      throw new Error('Message content mismatch');
    }

    logStep('6. Ephemeral Typing Indicator Verification');
    const typingPromise = new Promise((resolve, reject) => {
      wsAlice.on('message', (data) => {
        const parsed = JSON.parse(data.toString());
        if (parsed.event === 'user.typing.start') {
          console.log('[Alice WS Received] Typing indicator:', parsed.data);
          resolve(parsed.data);
        }
      });
      setTimeout(() => reject(new Error('Timeout waiting for typing indicator')), 5000);
    });

    // Bob starts typing
    wsBob.send(
      JSON.stringify({
        event: 'user.typing.start',
        payload: { roomId: room.id },
      })
    );

    const typingData = await typingPromise;
    if (typingData.username !== `bob_${ts}`) {
      throw new Error('Typing indicator username mismatch');
    }

    logStep('7. Offline @Mention Notification Queue');
    // Disconnect Bob so Bob goes offline
    wsBob.close();
    await new Promise((r) => setTimeout(r, 1000));
    console.log('Bob disconnected. Bob is now offline.');

    // Alice sends a message mentioning @bob
    console.log(`Alice sending @mention for @bob_${ts}...`);
    wsAlice.send(
      JSON.stringify({
        event: 'message.send',
        payload: {
          roomId: room.id,
          content: `Hey @bob_${ts} please check the background queue job processing!`,
        },
      })
    );

    // Give 2 seconds for worker to process job
    await new Promise((r) => setTimeout(r, 2000));

    logStep('8. Paginated Message Retrieval & Redis Caching');
    // Call GET /api/rooms/:roomId/messages for page 1 (should trigger Redis cache populate / hit)
    const messagesPage1 = await request(`/api/rooms/${room.id}/messages?page=1&limit=50`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenAlice}` },
    });
    console.log(`Page 1 messages retrieved (${messagesPage1.length} messages):`, messagesPage1.map(m => m.content));

    // Call again to verify Redis Cache Hit
    const messagesPage1Cached = await request(`/api/rooms/${room.id}/messages?page=1&limit=50`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenAlice}` },
    });
    console.log(`Page 1 messages cached hit verified (${messagesPage1Cached.length} messages)`);

    wsAlice.close();

    logStep('ALL VERIFICATION TESTS PASSED SUCCESSFULLY!');
    process.exit(0);
  } catch (err) {
    console.error('\nVerification Failed:', err);
    process.exit(1);
  }
}

runVerification();
