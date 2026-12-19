import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import type { Deps, Env } from './http.ts';
import { authRoutes } from './routes/auth.ts';
import { accountRoutes } from './routes/account.ts';
import { syncRoutes } from './routes/sync.ts';
import type { SchemaManifest } from '../../packages/core/src/sync/schema.ts';

const smallBody = bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) });

/** Builds the HTTP app. Kept separate from index.ts so tests can call app.request() against a test database. */
export function createApp(deps: Deps, schema: SchemaManifest): Hono<Env> {
  const app = new Hono<Env>();

  app.use('*', secureHeaders());
  app.use('*', async (c, next) => { c.set('deps', deps); await next(); });

  app.get('/health', async (c) => {
    try { await deps.store.db.command({ ping: 1 }); return c.text('ok'); } catch { return c.text('db unavailable', 503); }
  });

  // Small bodies everywhere except sync pushes, which carry up to 500 rows (limit set in routes/sync.ts).
  app.use('/api/*', async (c, next) => (c.req.path === '/api/sync/push' ? next() : smallBody(c, next)));
  app.route('/api/auth', authRoutes);
  app.route('/api/sync', syncRoutes(schema));
  app.route('/api', accountRoutes);

  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((err, c) => {
    console.error(`${c.req.method} ${c.req.path} failed:`, err);
    return c.json({ error: 'server_error' }, 500);
  });
  return app;
}
