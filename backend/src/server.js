import { randomUUID } from 'node:crypto';
import { createApp } from './app.js';
import { config } from './config/env.js';
import { connectSupabase, createSupabaseClient } from './config/supabase.js';

async function startServer() {
  const supabaseClient = createSupabaseClient({
    url: config.supabaseUrl,
    secretKey: config.supabaseSecretKey,
  });
  const conversationRepository = await connectSupabase(supabaseClient, randomUUID());
  console.log('Supabase conversation persistence enabled.');

  const app = createApp({ appConfig: config, conversationRepository });
  const server = app.listen(config.port, () => {
    console.log(`NOVA API listening on http://localhost:${config.port}`);
    if (!config.apiKey) {
      console.warn('Gemini chat is disabled until GEMINI_API_KEY is set in backend/.env.');
    }
  });

  function closeServer(signal) {
    console.log(`Received ${signal}; shutting down NOVA API.`);
    server.close((error) => {
      if (error) {
        console.error('NOVA API shutdown failed:', { name: error.name });
        process.exitCode = 1;
        return;
      }
    });
  }

  process.once('SIGINT', () => closeServer('SIGINT'));
  process.once('SIGTERM', () => closeServer('SIGTERM'));
}

startServer().catch((error) => {
  console.error('NOVA API startup failed:', {
    code: error.code ?? 'STARTUP_ERROR',
    message: error.message,
  });
  process.exitCode = 1;
});
