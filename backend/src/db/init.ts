import fs from 'fs';
import path from 'path';
import { PoolClient } from 'pg';
import { closePool, pool } from './index';

export function loadSchemaSql(): string {
  // Works cleanly from both src/db/init.ts (tsx) and dist/src/db/init.js (compiled)
  const candidates = [
    path.resolve(__dirname, 'schema.sql'),
    path.resolve(__dirname, '../../../src/db/schema.sql'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }

  throw new Error(`Could not locate schema.sql. Checked: ${candidates.join(', ')}`);
}

export async function initializeDatabase(client?: PoolClient): Promise<void> {
  const schemaSql = loadSchemaSql();
  const executor = client ?? pool;
  await executor.query(schemaSql);
}

if (require.main === module) {
  initializeDatabase()
    .then(async () => {
      console.log('Database schema initialized successfully.');
      await closePool();
    })
    .catch(async (error: unknown) => {
      console.error('Failed to initialize database schema:', error);
      await closePool();
      process.exit(1);
    });
}
