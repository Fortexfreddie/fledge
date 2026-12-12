# Audit folder — how to run the checks

This folder is git-ignored (see `.gitignore`): snapshots and generated
artifacts here are local evidence, not source. Scripts below are the
source of truth for reproducing them.

## Real-API verification (Phase C)

`scripts/verify-real-api.mjs` runs **only** when `COINGECKO_PRO_API_KEY`
is present in the environment — that is the variable the API config
actually reads (`apps/api/src/platform/config.ts:15`). Never commit the
key or paste it into any file here.

```sh
# Terminal 1: API with the key configured server-side (local dev DB only)
COINGECKO_PRO_API_KEY=… pnpm dev        # or your usual API start command

# Terminal 2: web preview proxying /api to the API
pnpm build:web && pnpm --filter @fledge/web preview

# Terminal 3: verify (mind the 60 req/60s/IP API rate limit — wait a minute between runs)
COINGECKO_PRO_API_KEY=… node audit/scripts/verify-real-api.mjs
```

Without `COINGECKO_PRO_API_KEY` it prints exactly what is missing and
exits 0. Outputs: `REAL_API_REPORT.md`, `api-samples-real/`,
`screens-real/`.

## Other scripts

- `scripts/audit.mjs` — round-1 full audit (screenshots/metrics/axe/Lighthouse). Env: `BASE_URL`, `API_URL`, `PW_CHANNEL`, `SKIP_LH=1`.
- `scripts/lighthouse-median.mjs <label> <runs> <out.json>` — median-of-N Lighthouse (Phase A).
- `scripts/layout-shift.mjs <out.json>` — layout-shift probe with culprit sources (Phase A2).
- `scripts/audit-v2.mjs` — round-2 evidence screenshots (`screens-v2/`).
- `scripts/phase0-probe.mjs` — Phase 0 live API probe (`api-samples/`).
- `scripts/measure-extras.mjs`, `scripts/extract-copy.mjs` — round-1 extras/copy.
