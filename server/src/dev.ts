// Development entry: without MONGODB_URI, starts a persistent local MongoDB (mongodb-memory-server)
// with data stored in server/.data so nothing is lost between restarts.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
process.env.NODE_ENV ??= 'development';

if (!process.env.MONGODB_URI) {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const dbPath = path.resolve(here, '..', '.data', 'mongo');
  await mkdir(dbPath, { recursive: true });
  const mongo = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger', port: 27027 } });
  process.env.MONGODB_URI = mongo.getUri('basaltium');
  process.stdout.write(`Local MongoDB: ${process.env.MONGODB_URI} (data: ${dbPath})\n`);
  const stop = async (): Promise<void> => {
    await mongo.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

await import('./index.js');
