import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { connect } from './db.ts';
import { createMailer } from './lib/mail.ts';
import { createLimiters } from './lib/rateLimit.ts';
import { KeyedMutex } from './lib/mutex.ts';
import { loadSchema } from './schema.ts';

let cfg;
try { cfg = loadConfig(); } catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

const store = await connect(cfg.mongoUri, cfg.mongoDb);
const schema = await loadSchema();
const app = createApp({ cfg, store, mailer: createMailer(cfg.smtpUrl, cfg.mailFrom), limiters: createLimiters(), mutex: new KeyedMutex() }, schema);

const server = serve({ fetch: app.fetch, port: cfg.port, hostname: '0.0.0.0' }, (info) => {
  console.log(`Money Manager API on http://0.0.0.0:${info.port} (db: ${cfg.mongoDb}, app schema ${schema.version}${cfg.production ? ', production' : ''})`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.close();
    void store.close().finally(() => process.exit(0));
  });
}
