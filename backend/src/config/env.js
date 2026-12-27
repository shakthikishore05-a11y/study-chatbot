import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

const port = Number.parseInt(process.env.PORT ?? '5000', 10);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const mongoUri = process.env.MONGODB_URI?.trim() ?? '';
const supabaseUrl = process.env.SUPABASE_URL?.trim() ?? '';
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY?.trim() ?? '';
const sessionSecret = process.env.SESSION_SECRET?.trim()
  || (nodeEnv === 'production' ? '' : 'nova-local-development-cookie-signing-secret');

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}
if (nodeEnv === 'production' && (!supabaseUrl || !supabaseSecretKey)) {
  throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set in production.');
}
if (!sessionSecret || (nodeEnv === 'production' && sessionSecret.length < 32)) {
  throw new Error('SESSION_SECRET must contain at least 32 characters in production.');
}

export const config = Object.freeze({
  apiKey: process.env.GEMINI_API_KEY?.trim() ?? '',
  model: process.env.GEMINI_MODEL?.trim() || 'gemini-helium',
  mongoUri,
  supabaseUrl,
  supabaseSecretKey,
  sessionSecret,
  port,
  nodeEnv,
  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
});
