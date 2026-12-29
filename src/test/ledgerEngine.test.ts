import {describe, expect, it} from 'vitest';
import {ENV_DEFAULTS, parseAppEnv} from '../config/env';
import {
  buildSafeCsv,
  isValidFiniteAmount,
  queryLedger,
  sanitizeCsvCell,
  sanitizeSearchInput,
  sanitizeTextField,
  seedLedgerRecords,
  stripControlCharacters,
  type LedgerRecord,
} from '../data/ledgerEngine';

describe('env config loader (src/config/env.ts)', () => {
  it('returns validated defaults when env is empty', () => {
    const {config, warnings} = parseAppEnv({});
    expect(warnings).toHaveLength(0);
    expect(config).toEqual(ENV_DEFAULTS);
  });

  it('parses valid externalized overrides and strips control chars', () => {
    const {config, warnings} = parseAppEnv({
      VITE_APP_TITLE: '  Apex\u0000 Ledger\n ',
      VITE_DATASET_SIZE: '75000',
      VITE_DEFAULT_CATEGORY: 'groceries',
      VITE_MAX_QUERY_LENGTH: '64',
      VITE_BP_MOBILE_LABEL: 'Phone (320px+)',
      VITE_BP_TABLET_LABEL: 'Tab (640px+)',
      VITE_BP_DESKTOP_LABEL: 'Desk (1024px+)',
      VITE_SEED_BUDGET_MS: '300',
      VITE_QUERY_BUDGET_MS: '45',
    });

    expect(warnings).toHaveLength(0);
    expect(config.appTitle).toBe('Apex Ledger');
    expect(config.datasetSize).toBe(75000);
    expect(config.defaultCategory).toBe('Groceries');
    expect(config.maxQueryLength).toBe(64);
    expect(config.breakpointLabels.mobile).toBe('Phone (320px+)');
    expect(config.timingBudgets).toEqual({seedBudgetMs: 300, queryBudgetMs: 45});
  });

  it('falls back safely with warnings on invalid or out-of-range env values', () => {
    const {config, warnings} = parseAppEnv({
      VITE_DATASET_SIZE: '999999999',
      VITE_DEFAULT_CATEGORY: 'Crypto',
      VITE_MAX_QUERY_LENGTH: 'not-a-number',
      VITE_SEED_BUDGET_MS: 'Infinity',
      VITE_QUERY_BUDGET_MS: '-5',
    });

    expect(warnings.length).toBeGreaterThanOrEqual(5);
    expect(config.datasetSize).toBe(ENV_DEFAULTS.datasetSize);
    expect(config.defaultCategory).toBe(ENV_DEFAULTS.defaultCategory);
    expect(config.maxQueryLength).toBe(ENV_DEFAULTS.maxQueryLength);
    expect(config.timingBudgets.seedBudgetMs).toBe(ENV_DEFAULTS.timingBudgets.seedBudgetMs);
    expect(config.timingBudgets.queryBudgetMs).toBe(ENV_DEFAULTS.timingBudgets.queryBudgetMs);
  });
});

describe('input hygiene & safety utilities', () => {
  it('strips ASCII control characters, trims, collapses whitespace, and clamps length', () => {
    const raw = '\u0000  Alder\u0007\t\n   Market   \u001FExtraLongSuffix  ';
    expect(stripControlCharacters('a\u0000b\u001Fc\u007Fd')).toBe('abcd');

    const clamped = sanitizeSearchInput(raw, 12);
    expect(clamped.value).toBe('Alder Market');
    expect(clamped.clamped).toBe(true);

    const unclamped = sanitizeSearchInput('  Corner  Roasters ', 40);
    expect(unclamped.value).toBe('Corner Roasters');
    expect(unclamped.clamped).toBe(false);
  });

  it('validates finite, bounded, non-negative amounts', () => {
    expect(isValidFiniteAmount(0)).toBe(true);
    expect(isValidFiniteAmount(129.95)).toBe(true);
    expect(isValidFiniteAmount(Number.NaN)).toBe(false);
    expect(isValidFiniteAmount(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidFiniteAmount(Number.NEGATIVE_INFINITY)).toBe(false);
    expect(isValidFiniteAmount(-1)).toBe(false);
    expect(isValidFiniteAmount(100_000_000)).toBe(false);
  });

  it('neutralizes CSV spreadsheet formula injection and control chars', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');
    expect(sanitizeCsvCell('Normal\u0000Merchant')).toBe('"NormalMerchant"');
    expect(sanitizeTextField('  Hello\u0007  World  ', 10)).toBe('Hello Worl');
  });
});

describe('deterministic 75,000-record ledger engine & timing budgets', () => {
  const datasetSize = ENV_DEFAULTS.datasetSize;
  const seedRun = seedLedgerRecords(datasetSize);

  it('seeds exactly 75,000 deterministic records with identical totals across runs', () => {
    const secondRun = seedLedgerRecords(datasetSize);

    expect(seedRun.records).toHaveLength(75000);
    expect(secondRun.records).toHaveLength(75000);
    expect(seedRun.records[0]).toEqual(secondRun.records[0]);
    expect(seedRun.records[74999]).toEqual(secondRun.records[74999]);

    const q1 = queryLedger(seedRun.records, {
      category: 'All',
      searchQuery: '',
      maxQueryLength: ENV_DEFAULTS.maxQueryLength,
    });
    const q2 = queryLedger(secondRun.records, {
      category: 'All',
      searchQuery: '',
      maxQueryLength: ENV_DEFAULTS.maxQueryLength,
    });

    expect(q1.totals).toEqual(q2.totals);
    expect(q1.totals.netCents).toBe(q1.totals.incomeCents - q1.totals.expenseCents);
    expect(q1.invalidAmountCount).toBe(0);
    expect(q1.matchedCount).toBe(75000);
  });

  it('filters accurately by category, type, and sanitized search query', () => {
    const housingOnly = queryLedger(seedRun.records, {
      category: 'Housing',
      searchQuery: '',
      maxQueryLength: ENV_DEFAULTS.maxQueryLength,
    });
    expect(housingOnly.matchedCount).toBeGreaterThan(0);
    expect(housingOnly.totals.incomeCents).toBe(0);
    expect(housingOnly.totals.netCents).toBe(-housingOnly.totals.expenseCents);
    expect(housingOnly.pageItems.every((r) => r.category === 'Housing')).toBe(true);

    const incomeOnly = queryLedger(seedRun.records, {
      category: 'All',
      typeFilter: 'income',
      searchQuery: '  payroll\u0000 ',
      maxQueryLength: ENV_DEFAULTS.maxQueryLength,
    });
    expect(incomeOnly.sanitizedQuery).toBe('payroll');
    expect(incomeOnly.totals.expenseCents).toBe(0);
    expect(incomeOnly.totals.netCents).toBe(incomeOnly.totals.incomeCents);
    expect(incomeOnly.pageItems.every((r) => r.type === 'income')).toBe(true);
  });

  it('handles edge cases: regex characters, over-length queries, and corrupted non-finite amounts', () => {
    const regexChars = queryLedger(seedRun.records, {
      category: 'All',
      searchQuery: '.*+?^${}()|[]\\',
      maxQueryLength: ENV_DEFAULTS.maxQueryLength,
    });
    expect(regexChars.matchedCount).toBe(0);
    expect(regexChars.pageItems).toHaveLength(0);
    expect(regexChars.totals.netCents).toBe(0);
    expect(regexChars.totalPages).toBe(1);

    const oversized = queryLedger(seedRun.records, {
      category: 'All',
      searchQuery: 'A'.repeat(150),
      maxQueryLength: 80,
    });
    expect(oversized.queryWasClamped).toBe(true);
    expect(oversized.sanitizedQuery).toHaveLength(80);

    const corrupted: LedgerRecord[] = [
      {
        ...seedRun.records[0],
        id: 'TXN-BAD-1',
        amount: Number.NaN,
      },
      {
        ...seedRun.records[1],
        id: 'TXN-BAD-2',
        amount: Number.POSITIVE_INFINITY,
      },
      {
        ...seedRun.records[2],
        id: 'TXN-GOOD',
        type: 'income',
        category: 'Income',
        amountCents: 12345,
        amount: 123.45,
      },
    ];
    const safeResult = queryLedger(corrupted, {
      category: 'All',
      searchQuery: '',
      maxQueryLength: 80,
    });
    expect(safeResult.invalidAmountCount).toBe(2);
    expect(safeResult.matchedCount).toBe(1);
    expect(safeResult.totals.incomeCents).toBe(12345);
    expect(Number.isFinite(safeResult.totals.net)).toBe(true);
  });

  it('builds safe CSV output with header and escaped rows', () => {
    const csv = buildSafeCsv(seedRun.records.slice(0, 2));
    const lines = csv.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('"ID"');
    expect(lines[1]).toContain('"TXN-000001"');
  });

  it('meets seed and query performance.now() timing budgets on 75,000 records', () => {
    const timedSeed = seedLedgerRecords(75000);
    const timedQuery = queryLedger(timedSeed.records, {
      category: 'All',
      searchQuery: '',
      maxQueryLength: ENV_DEFAULTS.maxQueryLength,
      sortBy: 'date',
      sortDirection: 'desc',
      page: 1,
      pageSize: 20,
    });

    console.info(
      `[Timing Benchmark] 75,000 records | seedMs=${timedSeed.seedMs.toFixed(2)}ms (budget ${ENV_DEFAULTS.timingBudgets.seedBudgetMs}ms) | queryMs=${timedQuery.queryMs.toFixed(2)}ms (budget ${ENV_DEFAULTS.timingBudgets.queryBudgetMs}ms)`,
    );

    expect(timedSeed.seedMs).toBeLessThanOrEqual(ENV_DEFAULTS.timingBudgets.seedBudgetMs);
    expect(timedQuery.queryMs).toBeLessThanOrEqual(ENV_DEFAULTS.timingBudgets.queryBudgetMs);
  });
});
