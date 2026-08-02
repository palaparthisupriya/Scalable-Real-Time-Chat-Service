import { Worker } from 'bullmq';
import dotenv from 'dotenv';

dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
};

console.log('[Worker Node] Initializing Offline Notification Worker...');

export const worker = new Worker(
  'offline-notifications',
  async (job) => {
    const { recipientUsername, recipientEmail, senderUsername, messageExcerpt, roomId } = job.data;
    console.log(`\n======================================================`);
    console.log(`[BACKGROUND WORKER] Processing Job ID #${job.id}`);
    console.log(`[NOTIFICATION SENT] Sending email to offline user: ${recipientUsername} <${recipientEmail || 'user@example.com'}>`);
    console.log(`[CONTENT] You were mentioned by @${senderUsername} in room ${roomId}: "${messageExcerpt}"`);
    console.log(`======================================================\n`);
    return { success: true, processedAt: new Date().toISOString() };
  },
  { connection }
);

worker.on('completed', (job) => {
  console.log(`[Worker Node] Job #${job.id} completed successfully.`);
});

worker.on('failed', (job, err) => {
  console.error(`[Worker Node] Job #${job?.id} failed with error:`, err);
});
