import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { AppError } from '../utils/AppError.js';
import { SupabaseConversationRepository } from '../repositories/SupabaseConversationRepository.js';

function supabaseError() {
  return new AppError(
    503,
    'DATABASE_UNAVAILABLE',
    'Supabase connection failed. Check SUPABASE_URL, SUPABASE_SECRET_KEY, and the database schema.',
  );
}

export function createSupabaseClient({ url, secretKey }) {
  if (!url || !secretKey) {
    throw new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'Set SUPABASE_URL and SUPABASE_SECRET_KEY in backend/.env.',
    );
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new AppError(
      503,
      'INVALID_SUPABASE_URL',
      'Set SUPABASE_URL to the valid project URL shown in Supabase project settings.',
    );
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
    throw new AppError(
      503,
      'INVALID_SUPABASE_URL',
      'Set SUPABASE_URL to the valid project URL shown in Supabase project settings.',
    );
  }

  try {
    return createClient(url, secretKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
      realtime: { transport: WebSocket },
    });
  } catch {
    throw supabaseError();
  }
}

export async function connectSupabase(client, ownerId) {
  if (!client?.from || !ownerId) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase client and guest owner are required.');
  }

  try {
    const { error } = await client
      .from('conversations')
      .select('id')
      .eq('owner_id', ownerId)
      .limit(1);
    if (error) throw error;
    return new SupabaseConversationRepository(client);
  } catch {
    throw supabaseError();
  }
}
