// Creates the first superadmin and the default catalog in MONGODB_URI (the API also does this on first request).
import { connectDb, disconnectDb } from '../db.js';
import { ensureBootstrap } from '../services/bootstrap.js';

await connectDb();
await ensureBootstrap();
await disconnectDb();
process.stdout.write('Seed complete\n');
