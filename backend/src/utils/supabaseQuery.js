import { AppError } from './AppError.js';

export function toSupabaseAppError(error) {
  if (error instanceof AppError) return error;
  if (error?.code === '23505') {
    return new AppError(409, 'MESSAGE_ID_CONFLICT', 'This message could not be saved. Please retry the request.');
  }
  if (error?.code === 'PGRST205' || error?.code === '42P01') {
    return new AppError(503, 'DATABASE_SCHEMA_MISSING', 'Apply backend/database/schema.sql to the Supabase project.');
  }
  if (typeof error?.code === 'string' && (error.code.startsWith('22') || error.code.startsWith('23'))) {
    return new AppError(400, 'INVALID_DATABASE_INPUT', 'The requested conversation data is invalid.');
  }
  return new AppError(503, 'DATABASE_UNAVAILABLE', 'Supabase could not complete the database request. Check the backend configuration and project status.');
}

export async function runSupabaseQuery(query) {
  try {
    const { data, error } = await query;
    if (error) throw toSupabaseAppError(error);
    return data;
  } catch (error) {
    throw toSupabaseAppError(error);
  }
}
