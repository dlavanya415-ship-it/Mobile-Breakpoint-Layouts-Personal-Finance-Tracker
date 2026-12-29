# Meridian Ledger — Personal Finance Tracker

A mobile-first Personal Finance Tracker built with React, TypeScript, and Vite demonstrating progressive responsive breakpoints (`320px` base, `640px` tablet, `1024px` desktop), accessible `>=44px` tap targets, touch-safe hover gating, validated externalized configuration, and a deterministic 75,000-record ledger engine with live `performance.now()` timing-budget readouts.

## Quick Start

```bash
# One-command typecheck, test, build, and preview server on port 3000
./run.sh

# Run checks and production build only (no server)
./run.sh --check

# Run checks and start Vite dev server
./run.sh --dev
```

Individual commands:

```bash
npm run lint     # TypeScript type checking (tsc --noEmit)
npm test         # Vitest unit, edge-case, env-validation, and timing-budget tests
npm run build    # Production Vite build
npm run ci       # Full pipeline: lint + test + build
```

## Measured Timings (75,000 Deterministic Records)

Measured in Node.js via Vitest (`npm test`, `performance.now()` high-resolution timer):

| Metric | Measured (75,000 rows) | Budget (`.env.example`) | Status |
| --- | ---: | ---: | --- |
| Deterministic seed (`seedMs`) | `124.50–184.86 ms` | `250 ms` | Pass |
| Full scan, filter, aggregate & top-20 page (`queryMs`) | `28.18 ms` | `35 ms` | Pass |
| Test suite total (11 tests) | `1.26 s` | — | 11/11 passed |

The app displays live in-browser `seedMs` and `queryMs` readouts alongside the configured timing budgets, plus a **Re-seed** control to re-run the benchmark on demand.

*Optimization note:* Pre-lowercasing lookup tables during module initialization eliminated 75,000 per-row `.toLowerCase()` allocations during seeding. Replacing `Map` lookups with fixed-length `Int32Array`/`Float64Array` category accumulators and using a streaming top-K buffer with primitive fast-reject keys eliminated allocating a 75,000-element `matched[]` array and dropped early-page queries comfortably under the 35 ms budget.

## Externalized Configuration (`.env.example` & `src/config/env.ts`)

All runtime parameters are externalized in `.env.example` and loaded through `parseAppEnv` in `src/config/env.ts`:

| Variable | Default | Validation Rule |
| --- | --- | --- |
| `VITE_APP_TITLE` | `Meridian Ledger` | Control-char stripped, trimmed, max 48 chars |
| `VITE_DATASET_SIZE` | `75000` | Strict positive integer within `[100, 250000]` |
| `VITE_DEFAULT_CATEGORY` | `All` | Case-insensitive match against `LEDGER_CATEGORIES` |
| `VITE_MAX_QUERY_LENGTH` | `80` | Strict positive integer within `[8, 256]` |
| `VITE_BP_MOBILE_LABEL` | `Mobile (320px+)` | Control-char stripped, trimmed, max 48 chars |
| `VITE_BP_TABLET_LABEL` | `Tablet (640px+)` | Control-char stripped, trimmed, max 48 chars |
| `VITE_BP_DESKTOP_LABEL` | `Desktop (1024px+)` | Control-char stripped, trimmed, max 48 chars |
| `VITE_SEED_BUDGET_MS` | `250` | Finite number within `[10, 5000]` |
| `VITE_QUERY_BUDGET_MS` | `35` | Finite number within `[1, 1000]` |

Invalid or out-of-range values never crash the app; `parseAppEnv` records a diagnostic warning and falls back to safe typed defaults.

## Mobile-First Breakpoint & Touch-Hover Design Notes

All responsive layout rules live in `src/styles/layout.css` (imported cleanly after `@import "tailwindcss";` in `src/index.css`):

- **320px base (mobile):** Single-column KPI grid, horizontal-scroll category filter pills (`overscroll-behavior-x: contain`), stacked transaction cards (`min-height: 64px`), and bottom-sheet transaction details drawer.
- **640px tablet (`@media (min-width: 640px)`):** Two-column KPI grid, side-by-side search input and segmented type control, stacked cards replaced by a compact semantic sortable `<table>`, and centered detail modal.
- **1024px desktop (`@media (min-width: 1024px)`):** Four-column KPI strip, single-row desktop header navigation, wrapped category filter pills, two-column timing/category breakdown panel, and full six-column table (`Date`, `Merchant`, `Category`, `Account`, `Reference`, `Amount`).
- **Accessible `>=44px` tap targets:** Buttons, filter pills, nav links, sort headers, clear buttons, pagination controls, and segmented toggles enforce `min-height: 44px` (and `min-width: 44px` for icon controls) with `touch-action: manipulation`.
- **Touch-safe hover gating:** Hover styles are wrapped exclusively inside `@media (hover: hover) and (pointer: fine)` so touch devices never get "sticky" hover artifacts after taps. Immediate tactile feedback is delivered via `:active` scale/surface shifts and high-contrast `:focus-visible` outlines.
- **Horizontal-overflow prevention:** `html`/`body` use `overflow-x: clip`, grid/flex items enforce `min-width: 0`, and long labels/amounts truncate cleanly with `tabular-nums` alignment.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` collapses transitions and animations.
- **Compact sticky top bar:** Header height is `56px`, keeping sticky chrome well under 15% of mobile viewport height.

## Security Check

| Control | Implementation |
| --- | --- |
| Environment validation | `parseAppEnv` validates types, regex integer syntax, finite checks, category allowlist, and numeric bounds with safe fallbacks. |
| Input hygiene | Search input strips ASCII control chars (`\u0000-\u001F\u007F`), collapses whitespace, trims, and clamps to `VITE_MAX_QUERY_LENGTH`. |
| Safe query matching | Literal case-insensitive `.includes()` on pre-lowercased keys — zero dynamic `RegExp` compilation (no ReDoS risk). |
| Finite numeric checks | Non-finite (`NaN`, `Infinity`, `-Infinity`), negative, and out-of-range amounts are excluded and counted via `invalidAmountCount`. |
| Safe rendering | All values render through React JSX auto-escaping; zero `dangerouslySetInnerHTML`, `innerHTML`, or raw HTML injection. |
| CSV formula neutralization | `sanitizeCsvCell` prefixes values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'` and RFC-4180 escapes quotes. |
| No hardcoded secrets | No API keys or private credentials exist in client source code; `.gitignore` blocks `.env*` while keeping `.env.example`. |

## Trade-Offs Report

1. **Deterministic in-memory PRNG vs. IndexedDB / backend API:** Seeding 75,000 rows in memory with Mulberry32 keeps the app zero-backend, deterministic, and testable in CI without fixtures. Trade-off: data resets on reload and initial load allocates ~75k JS objects (~25–40 MB heap).
2. **Integer-cent arithmetic vs. IEEE-754 dollar floats:** Accumulating `incomeCents`/`expenseCents`/`netCents` guarantees exact reconciliation (`incomeCents - expenseCents === netCents`) across 75,000 entries without rounding drift. Trade-off: stores both `amountCents` and derived `amount` on each record.
3. **Card-to-table CSS switch vs. horizontal-scroll table on mobile:** Switching to stacked cards below `640px` prevents awkward horizontal table panning on narrow `320px` screens. Trade-off: slight DOM markup duplication in JSX (only one view is displayed per breakpoint).
4. **Main-thread query + streaming top-K vs. Web Worker:** With `queryMs` around `28 ms` on 75,000 records for common early pages, main-thread execution avoids message-serialization latency and keeps React state synchronous. Trade-off: deep pagination pages (`page * pageSize > 200`) sort the full matched set, which could briefly exceed the 35 ms budget on low-end mobile CPUs; a Web Worker or indexed sort order would be the next step for larger datasets (`>250k` rows).

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request with Node 22 and npm caching (`actions/setup-node@v4`), executing `npm ci`, `npm run lint`, `npm test`, and `npm run build`.
