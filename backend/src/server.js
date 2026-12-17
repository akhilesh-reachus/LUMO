import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';

const app = createApp();
let server;

async function startServer() {
  try {
    await connectDatabase();
    logger.info('MongoDB connection verified');

    server = app.listen(env.PORT, () => {
      logger.info('Backend server started', {
        port: env.PORT,
        nodeEnv: env.NODE_ENV,
      });
    });
  } catch (error) {
    logger.error('Failed to start backend server', { message: error.message });
    await disconnectDatabase();
    process.exit(1);
  }
}

async function shutdown(signal) {
  logger.info('Graceful shutdown initiated', { signal });
  if (server) {
    server.close(async () => {
      await disconnectDatabase();
      logger.info('HTTP server and database connections closed');
      process.exit(0);
    });
  } else {
    await disconnectDatabase();
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
