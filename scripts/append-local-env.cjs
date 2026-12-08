// Explicit, append-only configuration aid. NEVER reads/parses .env, imports
// dotenv, enumerates process.env, or touches/prints any provider credential.
const { appendFileSync } = require('node:fs');
const { resolve } = require('node:path');

appendFileSync(resolve(__dirname, '..', '.env'), [
  '',
  '# Fledge local / Phase 2 settings (append-only; existing values take precedence)',
  'DATABASE_URL=postgresql://fledge_local:fledge_local_only@127.0.0.1:55432/fledge',
  'TEST_DATABASE_URL=postgresql://fledge_local:fledge_local_only@127.0.0.1:55432/fledge_test',
  'HOST=127.0.0.1',
  'PORT=3000',
  'NODE_ENV=development',
  'LOG_LEVEL=info',
  'ALLOWED_ORIGINS=http://localhost:5173',
  'AUTH_SESSION_TTL_SECONDS=604800',
  'AUTH_RESET_TTL_SECONDS=1800',
  '# Optional recovery: configure all three together; SMTP must support TLS.',
  'SMTP_URL=',
  'SMTP_FROM=',
  'AUTH_RESET_URL=',
  ''
].join('\n'), { encoding: 'utf8', mode: 0o600 });
console.log('Appended non-secret local/authentication settings without reading .env. Existing settings keep precedence; no private values were printed.');
