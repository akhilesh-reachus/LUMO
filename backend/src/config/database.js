import mongoose from 'mongoose';
import { env, isPlaceholderMongoUri } from './env.js';

/**
 * Connects Mongoose to MongoDB Atlas (or configured MongoDB replica set).
 */
export async function connectDatabase(uri = env.MONGODB_URI) {
  if (isPlaceholderMongoUri(uri)) {
    throw new Error(
      'MONGODB_URI is still set to a placeholder. Replace it in backend/.env with your MongoDB Atlas connection string.'
    );
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 20,
  });

  return mongoose.connection;
}

/**
 * Verifies live connectivity to MongoDB via ping command.
 */
export async function checkDatabaseConnection() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('MongoDB connection is not active');
  }
  await mongoose.connection.db.admin().ping();
}

/**
 * Gracefully disconnects Mongoose.
 */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
