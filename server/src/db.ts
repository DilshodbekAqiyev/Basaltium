import mongoose from 'mongoose';
import { config } from './config.js';

// Serverless functions (Vercel) reuse warm instances, so the connection is cached
// on globalThis instead of being opened per request.
type Cache = { promise: Promise<typeof mongoose> | null };
const globalCache = globalThis as unknown as { __basaltiumMongo?: Cache };
const cache: Cache = (globalCache.__basaltiumMongo ??= { promise: null });

export async function connectDb(uri: string = config.mongoUri): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  // A resolved promise for a dropped connection (state 0 = disconnected) must not be reused.
  if (cache.promise && mongoose.connection.readyState === 0) cache.promise = null;
  if (!cache.promise) {
    mongoose.set('strictQuery', true);
    cache.promise = mongoose
      .connect(uri, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 10 })
      .catch((err) => {
        cache.promise = null;
        throw err;
      });
  }
  return cache.promise;
}

export async function disconnectDb(): Promise<void> {
  cache.promise = null;
  await mongoose.disconnect();
}
