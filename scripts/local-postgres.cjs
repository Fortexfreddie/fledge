// Native PostgreSQL only: never Docker, never the user's installed/default
// cluster. Owns .local/postgres exclusively, on loopback port 55432.
const { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync, unlinkSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
require('./env.cjs').loadEnvironment();

const root = resolve(__dirname, '..', '.local', 'postgres');
const data = join(root, 'data');
const marker = join(root, 'fledge-managed.json');
const command = process.argv[2];
const suffix = process.platform === 'win32' ? '.exe' : '';

function findBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  if (process.platform === 'win32') {
    const base = join(process.env.ProgramFiles || 'C:\\Program Files', 'PostgreSQL');
    if (existsSync(base)) {
      const versions = readdirSync(base).filter((v) => /^\d+$/.test(v)).sort((a, b) => Number(b) - Number(a));
      for (const version of versions) if (existsSync(join(base, version, 'bin', 'pg_ctl.exe'))) return join(base, version, 'bin');
    }
  }
  for (const bin of ['/opt/homebrew/opt/postgresql@18/bin', '/usr/local/opt/postgresql@18/bin', '/usr/lib/postgresql/18/bin']) {
    if (existsSync(join(bin, 'pg_ctl'))) return bin;
  }
  return '';
}
const bin = findBin();
function run(name, args, options = {}) {
  const result = spawnSync(bin ? join(bin, name + suffix) : name, args, {
    encoding: 'utf8', timeout: 60000, env: { ...process.env, PGPASSWORD: 'fledge_local_only' }, ...options
  });
  if (result.error) throw new Error(`Native PostgreSQL ${name} could not run (${result.error.code}). Install PostgreSQL 18 or set PG_BIN.`);
  return result;
}
function checked(name, args, options) {
  const result = run(name, args, options);
  if (result.status !== 0) throw new Error(`${name} failed. Inspect .local/postgres/server.log and native PostgreSQL permissions. No existing system cluster was modified.`);
  return (result.stdout || '').trim();
}
try {
  if (!['start', 'stop'].includes(command)) throw new Error('Usage: pnpm db:start or pnpm db:stop');
  checked('pg_ctl', ['--version']);
  if (!existsSync(marker)) {
    if (command === 'stop') throw new Error('No Fledge-managed local cluster exists.');
    if (existsSync(data)) throw new Error('Unrecognized data directory; refusing to overwrite.');
    mkdirSync(root, { recursive: true });
    const passwordFile = join(root, 'bootstrap-password');
    writeFileSync(passwordFile, 'fledge_local_only\n', { mode: 0o600, flag: 'wx' });
    try { checked('initdb', ['-D', data, '-U', 'fledge_local', '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C', `--pwfile=${passwordFile}`]); }
    finally { unlinkSync(passwordFile); }
    writeFileSync(marker, JSON.stringify({ data, owner: 'fledge-local-postgres-v1' }), { flag: 'wx' });
  }
  const managed = JSON.parse(readFileSync(marker, 'utf8'));
  if (managed.data !== data || managed.owner !== 'fledge-local-postgres-v1') throw new Error('Cluster marker mismatch; refusing to act.');
  const status = run('pg_ctl', ['-D', data, 'status']).status;
  if (command === 'stop') {
    if (status === 0) checked('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
    console.log('Fledge-managed local PostgreSQL stopped; data preserved.');
  } else {
    // PostgreSQL must not inherit Node's output pipes: on Windows inherited
    // pipes can keep spawnSync waiting after pg_ctl itself has already exited.
    if (status !== 0) checked('pg_ctl', ['-D', data, '-l', join(root, 'server.log'), '-o', '-p 55432 -h 127.0.0.1', '-w', 'start'], { stdio: 'ignore' });
    const connection = ['-h', '127.0.0.1', '-p', '55432', '-U', 'fledge_local'];
    for (const database of ['fledge', 'fledge_test']) {
      const found = checked('psql', [...connection, '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname = '${database}'`]);
      if (found !== '1') checked('createdb', [...connection, database]);
    }
    console.log(`${checked('postgres', ['--version'])}; Fledge local cluster ready on 127.0.0.1:55432.`);
    console.log('Databases: fledge, fledge_test. Connection strings are in .env.example. This helper never changes the installed/default cluster.');
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
