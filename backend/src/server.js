import dotenv from 'dotenv';
dotenv.config();

import { connectDB, closeDB } from './config/db.js';
import { validateProductionSecurityConfig } from './config/security.js';
import { createApp } from './app.js';
import { seedInitialData } from './utils/seed.js';
import { initializeVectorStore } from './services/vectorStore.service.js';
import { reconcileInterruptedTasks, shutdownTaskQueue } from './agent/taskQueue.js';

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0';

async function startServer() {
  try {
    // 0. Fail closed in production if mandatory security config is missing
    validateProductionSecurityConfig();

    // 1. Establish database connection
    await connectDB();

    // 1b. Reconcile any interrupted in-process tasks from a prior restart
    await reconcileInterruptedTasks();

    // 2. Initialize MongoDB Atlas Vector Search collection and index
    await initializeVectorStore();

    // 3. Seed initial data if empty
    await seedInitialData();

    // 4. Create Express app
    const app = createApp();

    // 5. Start HTTP listener
    const server = app.listen(PORT, HOST, () => {
      console.log('====================================================');
      console.log(`🛡️  SecureRAG AI Backend running on ${HOST}:${PORT}`);
      console.log(`📡 Health Check: http://localhost:${PORT}/api/health`);
      console.log(`🌐 Client Origin: ${process.env.CLIENT_ORIGIN || 'http://localhost:5173'}`);
      console.log('====================================================');
    });

    // Graceful shutdown handling
    const shutdown = async (signal) => {
      console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);
      shutdownTaskQueue();
      server.close(async () => {
        console.log('[Server] HTTP server closed.');
        try {
          await closeDB();
          console.log('[Server] MongoDB connection closed.');
        } catch (dbErr) {
          console.error('[Server] Error closing database connection:', dbErr);
        }
        process.exit(0);
      });

      // Force shutdown after timeout if open connections hang
      setTimeout(() => {
        console.error('[Server] Forced shutdown due to timeout.');
        process.exit(1);
      }, 10000).unref();
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('❌ Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
