// Production-style local server (MONGODB_URI required).
import app from './app.js';
import { config } from './config.js';

app.listen(config.port, () => {
  process.stdout.write(`Basaltium API: http://localhost:${config.port}/api\n`);
});
