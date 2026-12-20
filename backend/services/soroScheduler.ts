import cron, { ScheduledTask } from 'node-cron';
import { syncSoroRss } from './soroRssService';
import { logSafeError } from '../utils/safeLog';

// ======================================================
// SCHEDULER STATE
// ======================================================

let scheduledTask: ScheduledTask | null = null;
let activeSync: Promise<void> | null = null;
let stopping = false;

// ======================================================
// SAFE SORO SYNCHRONIZATION
// ======================================================

const runSync = (source: 'initial' | 'scheduled'): Promise<void> => {
  if (stopping) {
    return Promise.resolve();
  }

  if (activeSync) {
    console.log('[Soro] Synchronization already running. Skipping.');

    return activeSync;
  }

  activeSync = Promise.resolve()
    .then(async () => {
      const result = await syncSoroRss();
      console.log('[Soro] Sync completed.', {
        imported: result.imported,
        skipped: result.skipped,
        failed: result.failed,
      });
    })
    .catch((error: unknown) => {
      logSafeError(
        source === 'initial'
          ? 'soroScheduler.initial_sync_failed'
          : 'soroScheduler.scheduled_sync_failed',
        error,
      );
    })
    .finally(() => {
      activeSync = null;
    });

  return activeSync;
};

// ======================================================
// START SCHEDULER
// ======================================================

export const startSoroScheduler = (): void => {
  if (scheduledTask || stopping) {
    return;
  }

  scheduledTask = cron.schedule(
    '0 * * * *',
    async () => {
      await runSync('scheduled');
    },
    {
      name: 'soro-rss-sync',
      timezone: 'Africa/Lagos',
      noOverlap: true,
    },
  );

  console.log('[Soro] Automatic scheduler started.');
  console.log('[Soro] RSS synchronization runs hourly.');

  // Synchronize once when the backend starts.
  void runSync('initial');
};

// ======================================================
// STOP SCHEDULER
// ======================================================

export const stopSoroScheduler = async (): Promise<void> => {
  stopping = true;

  if (scheduledTask) {
    await scheduledTask.stop();
    await scheduledTask.destroy();

    scheduledTask = null;
  }

  if (activeSync) {
    console.log('[Soro] Waiting for active synchronization to finish.');

    await activeSync;
  }

  console.log('[Soro] Scheduler stopped.');
};
