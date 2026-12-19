/** All server settings come from the environment. Secrets never have defaults. */
export interface Config {
  mongoUri: string;
  mongoDb: string;
  port: number;
  /** HS256 key for access tokens. At least 32 characters. */
  jwtSecret: string;
  /** Public origin of the web app, e.g. https://money.example.com. Used for email links and the cookie Origin check. */
  appUrl: string;
  /** smtp(s)://user:pass@host:port. Empty: emails are printed to the console (development only). */
  smtpUrl: string;
  mailFrom: string;
  /** Behind Caddy/Nginx: take the client IP from X-Forwarded-For. */
  trustProxy: boolean;
  production: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const missing: string[] = [];
  const need = (k: string) => { const v = env[k]?.trim(); if (!v) missing.push(k); return v ?? ''; };

  const cfg: Config = {
    mongoUri: need('MONGODB_URI'),
    mongoDb: env.MONGODB_DB?.trim() || 'money_manager',
    port: Number(env.PORT ?? 4000),
    jwtSecret: need('JWT_SECRET'),
    appUrl: (env.APP_URL?.trim() || 'http://localhost:3000').replace(/\/+$/, ''),
    smtpUrl: env.SMTP_URL?.trim() ?? '',
    mailFrom: env.MAIL_FROM?.trim() || 'Money Manager <no-reply@localhost>',
    trustProxy: env.TRUST_PROXY === '1',
    production,
  };

  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')}. See server/.env.example.`);
  if (cfg.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters (use: openssl rand -base64 48).');
  if (!Number.isInteger(cfg.port) || cfg.port <= 0) throw new Error('PORT must be a positive integer.');
  if (production && !cfg.smtpUrl) throw new Error('SMTP_URL is required in production (verification and password-reset emails).');
  if (production && !cfg.appUrl.startsWith('https://')) throw new Error('APP_URL must be https:// in production.');
  return cfg;
}
