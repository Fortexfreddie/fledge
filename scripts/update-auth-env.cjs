// Explicit, idempotent auth migration. Processes the private file internally;
// never opens it in chat, logs values, or changes unrelated lines/credentials.
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

function updateAuthEnvironment(content) {
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  const obsolete = /^\s*(?:export\s+)?SUPABASE_[A-Z0-9_]+\s*=/i;
  const oldComment = /^\s*#(?:.*\bSupabase\b.*| Exact HTTPS project origin, no trailing slash\. Missing configuration denies| protected routes\. Use asymmetric ES256\/RS256 signing keys, not a shared secret\.| No service-role key, shared JWT secret, or password belongs in this API\.)\s*$/i;
  const cleaned = content.split(/(?<=\n)/).filter((line) => !obsolete.test(line) && !oldComment.test(line)).join('');
  const keys = new Set([...cleaned.matchAll(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/gmi)].map((match) => match[1]));
  const defaults = {
    AUTH_SESSION_TTL_SECONDS: '604800', AUTH_RESET_TTL_SECONDS: '1800',
    SMTP_URL: '', SMTP_FROM: '', AUTH_RESET_URL: ''
  };
  const missing = Object.entries(defaults).filter(([key]) => !keys.has(key));
  if (!missing.length) return cleaned;
  return `${cleaned}${cleaned && !cleaned.endsWith('\n') ? newline : ''}${newline}# Fledge backend authentication (PostgreSQL + HttpOnly sessions)${newline}# Recovery requires SMTP_URL, SMTP_FROM and AUTH_RESET_URL together; TLS required.${newline}${missing.map(([key, value]) => `${key}=${value}`).join(newline)}${newline}`;
}

if (require.main === module) {
  const path = resolve(__dirname, '..', '.env');
  let content;
  try { content = readFileSync(path, 'utf8'); }
  catch { throw new Error('Private environment file could not be loaded. No contents were printed.'); }
  const updated = updateAuthEnvironment(content);
  if (updated !== content) writeFileSync(path, updated, { encoding: 'utf8', mode: 0o600 });
  console.log('Authentication environment cleanup complete. Unrelated lines and credentials were preserved; no private values were printed.');
}
module.exports = { updateAuthEnvironment };
