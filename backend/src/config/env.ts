import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

const envCandidates = [
  path.resolve(__dirname, '../../.env'),
  path.resolve(__dirname, '../../../.env'),
];
const envPath = envCandidates.find((p) => fs.existsSync(p));
if (envPath) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

function getEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const rawPort = Number(process.env.PORT ?? 8000);
if (!Number.isInteger(rawPort) || rawPort <= 0 || rawPort > 65535) {
  throw new Error(`Invalid PORT environment variable: ${process.env.PORT}`);
}

export const env = {
  port: rawPort,
  databaseUrl: getEnv(
    'DATABASE_URL',
    'postgresql://postgres:postgres@localhost:5432/twiggy_genie'
  ),
  jwtSecret: getEnv('JWT_SECRET', 'dev-only-insecure-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
  geminiModel: (process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite',
  frontendOrigin: (process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173').trim(),
};

if (
  process.env.NODE_ENV === 'production' &&
  env.jwtSecret === 'dev-only-insecure-secret-change-me'
) {
  throw new Error('JWT_SECRET must be explicitly set in production');
}
