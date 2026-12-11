// Explicit command: missing PostgreSQL is BLOCKED, never a passing/skipped suite.
require('./env.cjs').loadEnvironment();
if (!process.env.TEST_DATABASE_URL) {
  console.error('BLOCKED: set TEST_DATABASE_URL to an isolated PostgreSQL test database. No database tests ran.');
  process.exitCode = 2;
} else {
  const { spawnSync } = require('node:child_process');
  const result = spawnSync(process.execPath, ['--experimental-vm-modules', require.resolve('jest/bin/jest'), '--config', 'jest.integration.config.cjs', '--runInBand', ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
  process.exitCode = result.status ?? 1;
}
