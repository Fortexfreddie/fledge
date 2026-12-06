const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { parse, populate } = require('dotenv');

const defaultsMarker = '# Fledge local / Phase 2 settings (append-only; existing values take precedence)';

// Runtime-only loading; never logs or returns private file contents to a CLI.
// The explicitly appended LOCAL DEFAULTS block is a fallback, not an override
// of pre-existing user configuration. Ordinary dotenv behavior otherwise stays
// unchanged (including quoted/multiline values and existing process variables).
function parseEnvironmentContent(content) {
  const marker = content.indexOf(defaultsMarker);
  if (marker === -1) return parse(content);
  return { ...parse(content.slice(marker)), ...parse(content.slice(0, marker)) };
}
function loadEnvironment(cwd = process.cwd()) {
  const files = new Set([resolve(cwd, '.env'), resolve(__dirname, '..', '.env')]);
  for (const file of files) {
    try { populate(process.env, parseEnvironmentContent(readFileSync(file, 'utf8')), { override: false, debug: false }); }
    catch (error) {
      if (error.code !== 'ENOENT') throw new Error('Private environment configuration could not be loaded.');
    }
  }
}
module.exports = { loadEnvironment, parseEnvironmentContent };
