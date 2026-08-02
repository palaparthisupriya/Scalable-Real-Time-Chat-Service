import { Queue } from 'bullmq';
import dotenv from 'dotenv';

dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
};

export const notificationQueue = new Queue('offline-notifications', { connection });

export async function addNotificationJob(payload) {
  try {
    await notificationQueue.add('mention-notification', payload, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 1000,
      },
      removeOnComplete: true,
    });
    console.log(`[Queue] Added mention notification job for user: ${payload.recipientUsername || payload.recipientId}`);
  } catch (err) {
    console.error('[Queue] Failed to add notification job:', err);
  }
}
