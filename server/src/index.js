const env = require('./config/env');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const app = require('./app');

process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));

connectDB()
  .then(() => require('./migrate')().catch((e) => console.error('[migrate] failed:', e.message)))
  .then(() => {
    const server = app.listen(env.PORT, () => console.log(`API running on http://localhost:${env.PORT} (${env.NODE_ENV})`));
    server.headersTimeout = 65000;
    server.requestTimeout = 120000;

    const shutdown = (sig) => {
      console.log(`${sig} received, shutting down gracefully`);
      server.close(async () => {
        await mongoose.disconnect().catch(() => {});
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    };
    ['SIGTERM', 'SIGINT'].forEach((s) => process.on(s, () => shutdown(s)));
  })
  .catch((e) => { console.error('DB connection failed:', e.message); process.exit(1); });
