import { createApp } from './app';
import { env } from './config/env';
import { closePool } from './db';
import { initializeDatabase } from './db/init';
import { startOrderSimulator, stopOrderSimulator } from './services/orderSimulator';

async function start(): Promise<void> {
  try {
    await initializeDatabase();
    console.log('Database schema verified.');
  } catch (error) {
    console.warn(
      'Warning: Could not initialize database on startup (is PostgreSQL running?):',
      error instanceof Error ? error.message : error
    );
  }

  startOrderSimulator();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`Twiggy Genie backend listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    stopOrderSimulator();
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
