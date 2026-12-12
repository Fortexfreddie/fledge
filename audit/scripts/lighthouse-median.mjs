#!/usr/bin/env node
/**
 * Median-of-N Lighthouse for one BASE_URL. Usage:
 *   node audit/scripts/lighthouse-median.mjs <label> [runs=5] [outFile]
 * Env: BASE_URL (default http://127.0.0.1:4173), CHROME_PATH.
 * Same form-factor/throttling config as audit.mjs runLighthouse().
 */
import { readFile, writeFile } from 'node:fs/promises';

const label = process.argv[2] ?? 'run';
const RUNS = Number(process.argv[3] ?? 5);
const OUT = process.argv[4] ?? null;
const BASE_URL = (process.env.BASE_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
].filter(Boolean);
let chromePath;
for (const c of candidates) {
  try { await readFile(c); chromePath = c; break; } catch {}
}
if (!chromePath) { console.error('no Chrome/Edge binary'); process.exit(1); }

const [{ default: lighthouse }, chromeLauncher] = await Promise.all([import('lighthouse'), import('chrome-launcher')]);
const median = arr => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];

const collect = async (formFactor, run) => {
  const chrome = await chromeLauncher.launch({ chromePath, chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'], logLevel: 'error' });
  try {
    const result = await lighthouse(`${BASE_URL}/`, {
      port: chrome.port, output: 'json', logLevel: 'error', formFactor,
      screenEmulation: formFactor === 'desktop' ? { disabled: true } : undefined,
      throttling: formFactor === 'desktop'
        ? { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1, requestLatencyMs: 0, downloadThroughputKbps: 0, uploadThroughputKbps: 0 }
        : undefined
    }, undefined);
    const lhr = result.lhr;
    const a = lhr.audits;
    return {
      performance: Math.round((lhr.categories.performance?.score ?? 0) * 100),
      accessibility: Math.round((lhr.categories.accessibility?.score ?? 0) * 100),
      bestPractices: Math.round((lhr.categories['best-practices']?.score ?? 0) * 100),
      seo: Math.round((lhr.categories.seo?.score ?? 0) * 100),
      lcpMs: a['largest-contentful-paint']?.numericValue,
      cls: a['cumulative-layout-shift']?.numericValue,
      tbtMs: a['total-blocking-time']?.numericValue,
      totalJsBytes: a['network-requests']?.details?.items
        ?.filter(row => /javascript/i.test(row.mimeType ?? '') || row.resourceType === 'Script')
        ?.reduce((sum, row) => sum + (row.transferSize ?? 0), 0),
      totalBytes: a['total-byte-weight']?.numericValue
    };
  } finally {
    await chrome.kill();
  }
};

const summary = { label, baseUrl: BASE_URL, runs: RUNS, at: new Date().toISOString(), desktopRuns: [], mobileRuns: [], desktop: null, mobile: null };
for (let i = 0; i < RUNS; i++) {
  const d = await collect('desktop', i);
  summary.desktopRuns.push(d);
  console.log(`[lh ${label}] desktop run ${i + 1}/${RUNS}: perf=${d.performance} cls=${d.cls?.toFixed(3)} lcp=${Math.round(d.lcpMs)} js=${d.totalJsBytes}`);
}
for (let i = 0; i < RUNS; i++) {
  const m = await collect('mobile', i);
  summary.mobileRuns.push(m);
  console.log(`[lh ${label}] mobile run ${i + 1}/${RUNS}: perf=${m.performance} cls=${m.cls?.toFixed(3)} lcp=${Math.round(m.lcpMs)} js=${m.totalJsBytes}`);
}
const medOf = runs => Object.fromEntries(Object.keys(runs[0]).map(k => [k, median(runs.map(r => r[k]))]));
summary.desktop = medOf(summary.desktopRuns);
summary.mobile = medOf(summary.mobileRuns);
console.log(JSON.stringify({ desktop: summary.desktop, mobile: summary.mobile }, null, 1));
if (OUT) await writeFile(OUT, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
