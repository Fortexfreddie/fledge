import { bootstrap } from './bootstrap';

void bootstrap().catch(() => {
  // Do not print arbitrary startup errors containing URLs, keys or private data.
  process.stderr.write('Fledge failed to start. Check runtime/configuration and dependency availability.\n');
  process.exitCode = 1;
});
