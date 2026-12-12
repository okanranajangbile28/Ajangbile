import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { Server } from 'http';

// ======================================================
// LOAD ENVIRONMENT VARIABLES
// ======================================================

dotenv.config({ path: './config.env' });

import app from './app';

import {
  startSoroScheduler,
  stopSoroScheduler,
} from './services/soroScheduler';
import {
  startStripeWebhookWorker,
  stopStripeWebhookWorker,
} from './services/stripeWebhookWorker';

// ======================================================
// SERVER STATE
// ======================================================

let server: Server | null = null;
let shuttingDown = false;

const SHUTDOWN_TIMEOUT = 25_000;

// ======================================================
// VALIDATE ENVIRONMENT VARIABLES
// ======================================================

const validateEnvironment = (): void => {
  const requiredVariables = [
    'DATABASE',
    'JWT_SECRET',
    'JWT_EXPIRES_IN',
    'JWT_COOKIE_EXPIRES_IN',
    'SESSION_SECRET',
  ];

  for (const variable of requiredVariables) {
    if (!process.env[variable]?.trim()) {
      throw new Error(`Missing required environment variable: ${variable}`);
    }
  }

  if (
    process.env.DATABASE?.includes('<PASSWORD>') &&
    !process.env.DATABASE_PASSWORD
  ) {
    throw new Error('Missing required environment variable: DATABASE_PASSWORD');
  }

  if ((process.env.JWT_SECRET?.length ?? 0) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters.');
  }

  if ((process.env.SESSION_SECRET?.length ?? 0) < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters.');
  }

  const cookieDays = Number(process.env.JWT_COOKIE_EXPIRES_IN);

  if (!Number.isFinite(cookieDays) || cookieDays <= 0) {
    throw new Error('Invalid JWT_COOKIE_EXPIRES_IN configuration.');
  }
};

// ======================================================
// GRACEFUL SHUTDOWN
// ======================================================

const shutdown = async (reason: string, exitCode = 0): Promise<void> => {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  console.log(`[Server] Shutdown initiated: ${reason}`);

  const forceShutdown = setTimeout(() => {
    console.error('[Server] Shutdown timeout exceeded.');

    server?.closeAllConnections();

    process.exit(1);
  }, SHUTDOWN_TIMEOUT);

  forceShutdown.unref();

  try {
    // Stop accepting new HTTP connections.
    const closeHttpServer = new Promise<void>((resolve, reject) => {
      if (!server || !server.listening) {
        resolve();
        return;
      }

      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });

      server.closeIdleConnections();
    });

    // Wait for HTTP requests and scheduled work.
    await Promise.allSettled([
      closeHttpServer,
      stopSoroScheduler(),
      stopStripeWebhookWorker(),
    ]).then(
      (results) => {
        if (results.some((result) => result.status === 'rejected')) {
          throw new Error('Shutdown operation failed.');
        }
      },
    );

    // Close MongoDB after active operations finish.
    await mongoose.disconnect();

    clearTimeout(forceShutdown);

    console.log('[Server] Shutdown completed.');

    process.exit(exitCode);
  } catch {
    console.error('[Server] Graceful shutdown failed.');

    clearTimeout(forceShutdown);

    process.exit(1);
  }
};

// ======================================================
// PROCESS ERROR HANDLERS
// ======================================================

process.on('uncaughtException', (error) => {
  console.error('[Server] Uncaught exception:', error.name);

  void shutdown('uncaughtException', 1);
});

process.on('unhandledRejection', () => {
  console.error('[Server] Unhandled promise rejection.');

  void shutdown('unhandledRejection', 1);
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

// ======================================================
// START APPLICATION
// ======================================================

const startServer = async (): Promise<void> => {
  try {
    validateEnvironment();

    const database = process.env.DATABASE as string;

    const DB = database.replace(
      '<PASSWORD>',
      () => process.env.DATABASE_PASSWORD ?? '',
    );

    const port = Number(process.env.PORT || 3000);

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('Invalid server port.');
    }

    console.log('[Server] Connecting to MongoDB...');

    await mongoose.connect(DB, {
      serverSelectionTimeoutMS: 15_000,
      connectTimeoutMS: 15_000,
      maxPoolSize: 10,
      minPoolSize: 0,
    });

    if (shuttingDown) {
      await mongoose.disconnect();
      return;
    }

    console.log('[Server] MongoDB connected successfully.');

    await startStripeWebhookWorker();

    server = app.listen(port, '0.0.0.0', () => {
      if (shuttingDown) {
        return;
      }

      console.log(`[Server] Running on port ${port}.`);

      startSoroScheduler();
    });

    server.on('error', () => {
      console.error('[Server] HTTP server error.');

      void shutdown('HTTP server error', 1);
    });
  } catch (error) {
    console.error(
      '[Server] Startup failed:',
      error instanceof Error ? error.name : 'Unknown error',
    );

    void shutdown('Startup failure', 1);
  }
};

// ======================================================
// INITIALIZE SERVER
// ======================================================

void startServer();
