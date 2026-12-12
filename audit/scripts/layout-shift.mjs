#!/usr/bin/env node
/**
 * Layout-shift probe: logs every layout shift (value, sources with node
 * selector + before/after rects) for Workspace at 1440 and 390.
 * Usage: node audit/scripts/layout-shift.mjs [out.json]
 */
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const result = {};

for (const [label, width, height] of [['1440', 1440, 900], ['390', 390, 844]]) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__shifts = [];
    try {
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (entry.hadRecentInput) continue;
          window.__shifts.push({
            value: entry.value,
            startTime: Math.round(entry.startTime),
            sources: (entry.sources ?? []).map(s => {
              let selector = null;
              try {
                const node = s.node;
                if (node && node.nodeType === 1) {
                  selector = node.tagName.toLowerCase()
                    + (node.id ? `#${node.id}` : '')
                    + (typeof node.className === 'string' && node.className ? `.${node.className.trim().split(/\s+/).slice(0, 3).join('.')}` : '');
                  selector = selector.slice(0, 120);
                } else {
                  selector = String(node?.textContent ?? node ?? '').slice(0, 60) || null;
                }
              } catch { selector = null; }
              const rect = r => r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null;
              return { selector, before: rect(s.previousRect), after: rect(s.currentRect) };
            })
          });
        }
      });
      observer.observe({ type: 'layout-shift', buffered: true });
      window.__shiftObserver = observer;
    } catch {}
  });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(6000);
  // Scroll through the page once (shifts after scroll still count in CLS if within 500ms of input are excluded by hadRecentInput).
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1500);
  result[label] = await page.evaluate(() => window.__shifts ?? []);
  await context.close();
  console.log(`width ${label}: ${result[label].length} shifts, total=${result[label].reduce((a, s) => a + s.value, 0).toFixed(4)}`);
  for (const s of result[label]) {
    console.log(`  t=${s.startTime}ms value=${s.value.toFixed(4)} sources=${JSON.stringify(s.sources).slice(0, 300)}`);
  }
}
await browser.close();
const out = process.argv[2];
if (out) await writeFile(out, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
