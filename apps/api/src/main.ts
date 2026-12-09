import { bootstrap } from './bootstrap';
import { InvalidConfigError } from './platform/config';

void bootstrap().catch((error: unknown) => {
  // Do not print arbitrary startup errors containing URLs, keys or private data.
  const message = error instanceof InvalidConfigError ? error.message : 'Fledge failed to start. Check runtime/configuration and dependency availability.';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
