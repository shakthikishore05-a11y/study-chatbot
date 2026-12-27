import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export async function connectDatabase(uri, mongooseClient = mongoose) {
  if (!uri) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Set MONGODB_URI in backend/.env to connect MongoDB.');
  }

  try {
    await mongooseClient.connect(uri, { serverSelectionTimeoutMS: 5_000 });
    return mongooseClient.connection;
  } catch {
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'MongoDB connection failed. Check MONGODB_URI and confirm the database is reachable.');
  }
}
