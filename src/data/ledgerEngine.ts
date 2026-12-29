import type {LedgerCategory, LedgerCategoryFilter} from '../config/env';

export type TransactionType = 'income' | 'expense';
export type TransactionTypeFilter = 'all' | TransactionType;
export type SortField = 'date' | 'amount' | 'merchant';
export type SortDirection = 'asc' | 'desc';

export interface LedgerRecord {
  readonly id: string;
  readonly dateIso: string; // YYYY-MM-DD
  readonly timestampMs: number;
  readonly merchant: string;
  readonly category: LedgerCategory;
  readonly categoryIndex: number;
  readonly account: string;
  readonly type: TransactionType;
  readonly amountCents: number; // Always positive integer cents
  readonly amount: number; // Derived finite dollar value
  readonly note: string;
  /** Pre-lowercased concatenation for fast zero-allocation substring matching */
  readonly searchKey: string;
}

export interface SeedResult {
  readonly records: readonly LedgerRecord[];
  readonly seedMs: number;
  readonly datasetSize: number;
  readonly seedValue: number;
}

export interface LedgerQuery {
  readonly category: LedgerCategoryFilter;
  readonly typeFilter?: TransactionTypeFilter;
  readonly searchQuery: string;
  readonly maxQueryLength: number;
  readonly sortBy?: SortField;
  readonly sortDirection?: SortDirection;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface LedgerTotals {
  readonly incomeCents: number;
  readonly expenseCents: number;
  readonly netCents: number;
  readonly income: number;
  readonly expense: number;
  readonly net: number;
}

export interface CategorySummary {
  readonly category: LedgerCategory;
  readonly count: number;
  readonly totalCents: number;
  readonly total: number;
  readonly sharePercent: number;
  readonly type: TransactionType;
}

export interface LedgerQueryResult {
  readonly sanitizedQuery: string;
  readonly queryWasClamped: boolean;
  readonly matchedCount: number;
  readonly totalRecords: number;
  readonly totals: LedgerTotals;
  readonly categoryBreakdown: readonly CategorySummary[];
  readonly pageItems: readonly LedgerRecord[];
  readonly page: number;
  readonly totalPages: number;
  readonly pageSize: number;
  readonly queryMs: number;
  readonly invalidAmountCount: number;
}

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/g;
const MAX_ALLOWED_AMOUNT_DOLLARS = 10_000_000;
const BASE_TIMESTAMP_MS = Date.UTC(2026, 11, 28, 12, 0, 0); // Fixed anchor for deterministic dates
const MS_PER_DAY = 86_400_000;
const DEFAULT_SEED = 20261229;

const ACCOUNTS = ['Checking •4021', 'Savings •8840', 'Reserve Card •1904', 'Joint •6312'] as const;

const MERCHANTS_BY_CATEGORY: Record<LedgerCategory, readonly string[]> = {
  Income: ['Northstar Systems Payroll', 'Harbor Consulting Retainer', 'Treasury Dividend Payout', 'Design Advisory Invoice'],
  Housing: ['Oakridge Properties', 'Civic Mortgage Trust', 'Metro Home Insurance', 'Timberline Maintenance'],
  Groceries: ['Alder Market', 'Freshfield Co-op', 'Greenway Produce', 'Harbor Bulk Foods'],
  Dining: ['Corner Roasters', 'Marrow Kitchen', 'Sora Noodle Bar', 'Bistro Linden'],
  Transport: ['Metro Transit Pass', 'Pacific Rail', 'City Charge Station', 'Civic Parking'],
  Utilities: ['Regional Power Grid', 'Clearwater Municipal', 'Fiberline Broadband', 'Metro Gas Co'],
  Health: ['Summit Clinic', 'Valley Pharmacy', 'Equinox Dental', 'Meridian Optical'],
  Travel: ['Coastal Air', 'Union Rail Express', 'Linden Hotel Group', 'Harbor Car Share'],
  Savings: ['High-Yield Vault', 'Index Fund Auto-Invest', 'Emergency Reserve', 'College 529 Transfer'],
};

const NOTES_BY_CATEGORY: Record<LedgerCategory, readonly string[]> = {
  Income: ['Direct deposit', 'Monthly retainer', 'Quarterly settlement', 'Cleared ACH transfer'],
  Housing: ['Monthly lease', 'Escrow installment', 'Annual policy split', 'Scheduled upkeep'],
  Groceries: ['Weekly pantry run', 'Household staples', 'Weekend market', 'Fresh produce order'],
  Dining: ['Weekday lunch', 'Evening dinner', 'Morning coffee', 'Team meal'],
  Transport: ['Commuter reload', 'Intercity fare', 'EV charging session', 'Garage receipt'],
  Utilities: ['Autopay billing', 'Monthly usage', 'Recurring fiber plan', 'Metered statement'],
  Health: ['Routine visit', 'Prescription refill', 'Preventive care', 'Annual checkup'],
  Travel: ['Round-trip ticket', 'Regional rail pass', 'Overnight stay', 'Local rental'],
  Savings: ['Automated transfer', 'Portfolio allocation', 'Reserve top-up', 'Scheduled deposit'],
};

const AMOUNT_RANGE_CENTS: Record<LedgerCategory, readonly [number, number]> = {
  Income: [145000, 585000],
  Housing: [95000, 265000],
  Groceries: [2800, 21500],
  Dining: [950, 11800],
  Transport: [325, 9600],
  Utilities: [4200, 24500],
  Health: [1800, 32000],
  Travel: [8500, 74000],
  Savings: [20000, 125000],
};

const ALL_CATEGORIES_INDEXED: readonly LedgerCategory[] = [
  'Income',
  'Housing',
  'Groceries',
  'Dining',
  'Transport',
  'Utilities',
  'Health',
  'Travel',
  'Savings',
];

const ACCOUNTS_LOWER = ACCOUNTS.map((a) => a.toLowerCase());
const CATEGORIES_LOWER = ALL_CATEGORIES_INDEXED.map((c) => c.toLowerCase());

const MERCHANTS_LOWER_BY_CAT = ALL_CATEGORIES_INDEXED.map((cat) =>
  MERCHANTS_BY_CATEGORY[cat].map((m) => m.toLowerCase()),
);
const NOTES_LOWER_BY_CAT = ALL_CATEGORIES_INDEXED.map((cat) =>
  NOTES_BY_CATEGORY[cat].map((n) => n.toLowerCase()),
);
const MERCHANTS_BY_CAT_IDX = ALL_CATEGORIES_INDEXED.map((cat) => MERCHANTS_BY_CATEGORY[cat]);
const NOTES_BY_CAT_IDX = ALL_CATEGORIES_INDEXED.map((cat) => NOTES_BY_CATEGORY[cat]);
const AMOUNT_MIN_BY_CAT_IDX = ALL_CATEGORIES_INDEXED.map((cat) => AMOUNT_RANGE_CENTS[cat][0]);
const AMOUNT_SPAN_BY_CAT_IDX = ALL_CATEGORIES_INDEXED.map(
  (cat) => AMOUNT_RANGE_CENTS[cat][1] - AMOUNT_RANGE_CENTS[cat][0] + 1,
);

const CATEGORY_INDEX_LOOKUP: Record<LedgerCategory, number> = {
  Income: 0,
  Housing: 1,
  Groceries: 2,
  Dining: 3,
  Transport: 4,
  Utilities: 5,
  Health: 6,
  Travel: 7,
  Savings: 8,
};

/**
 * High-resolution monotonic timer usable in both browsers and Node/Vitest.
 */
function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Strip ASCII control characters (NUL..US and DEL).
 */
export function stripControlCharacters(input: string): string {
  return input.replace(CONTROL_CHAR_REGEX, '');
}

/**
 * Apply input hygiene to user search text:
 * strip control characters, collapse inner whitespace, trim, and clamp length.
 */
export function sanitizeSearchInput(
  raw: string,
  maxQueryLength: number,
): {readonly value: string; readonly clamped: boolean} {
  const safeMax = Number.isFinite(maxQueryLength) && maxQueryLength > 0 ? Math.floor(maxQueryLength) : 80;
  if (typeof raw !== 'string') {
    return {value: '', clamped: false};
  }
  const stripped = stripControlCharacters(raw).replace(/\s+/g, ' ').trim();
  if (stripped.length > safeMax) {
    return {value: stripped.slice(0, safeMax), clamped: true};
  }
  return {value: stripped, clamped: false};
}

/**
 * Validate that a monetary amount is a finite, non-negative number within sane bounds.
 */
export function isValidFiniteAmount(amount: number): boolean {
  return Number.isFinite(amount) && amount >= 0 && amount <= MAX_ALLOWED_AMOUNT_DOLLARS;
}

/**
 * Sanitize free-form text fields (merchant/note) for safe display/export.
 */
export function sanitizeTextField(raw: string, maxLength = 64): string {
  const safeMax = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 64;
  if (typeof raw !== 'string') {
    return '';
  }
  return stripControlCharacters(raw).replace(/\s+/g, ' ').trim().slice(0, safeMax);
}

/**
 * Neutralize spreadsheet formula injection when exporting CSV cells.
 */
export function sanitizeCsvCell(value: string | number): string {
  const text = stripControlCharacters(String(value));
  const neutralized = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Deterministic 32-bit PRNG (Mulberry32) so every run produces identical rows and sums.
 */
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a deterministic ISO date lookup table covering the trailing 365 days
 * so seeding 75,000 rows avoids allocating 75,000 Date objects.
 */
function buildDateTable(days: number): {readonly isos: readonly string[]; readonly timestamps: readonly number[]} {
  const isos: string[] = new Array(days);
  const timestamps: number[] = new Array(days);
  for (let i = 0; i < days; i++) {
    const ts = BASE_TIMESTAMP_MS - i * MS_PER_DAY;
    const d = new Date(ts);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    isos[i] = `${yyyy}-${mm}-${dd}`;
    timestamps[i] = ts;
  }
  return {isos, timestamps};
}

function formatRecordId(num: number): string {
  if (num < 10) return `TXN-00000${num}`;
  if (num < 100) return `TXN-0000${num}`;
  if (num < 1000) return `TXN-000${num}`;
  if (num < 10000) return `TXN-00${num}`;
  if (num < 100000) return `TXN-0${num}`;
  return `TXN-${num}`;
}

/**
 * Deterministically seed `datasetSize` ledger records and measure wall time.
 */
export function seedLedgerRecords(datasetSize: number, seedValue = DEFAULT_SEED): SeedResult {
  const safeSize =
    Number.isSafeInteger(datasetSize) && datasetSize >= 0 ? datasetSize : 0;

  const start = nowMs();
  const rng = createMulberry32(seedValue);
  const dateTable = buildDateTable(365);
  const dateIsos = dateTable.isos;
  const dateTimestamps = dateTable.timestamps;
  const days = dateIsos.length;
  const records: LedgerRecord[] = new Array(safeSize);

  for (let i = 0; i < safeSize; i++) {
    const isIncome = rng() < 0.14;
    const categoryIndex = isIncome ? 0 : 1 + Math.floor(rng() * 8);
    const category = ALL_CATEGORIES_INDEXED[categoryIndex];
    const type: TransactionType = isIncome ? 'income' : 'expense';

    const merchants = MERCHANTS_BY_CAT_IDX[categoryIndex];
    const merchantsLower = MERCHANTS_LOWER_BY_CAT[categoryIndex];
    const mIdx = Math.floor(rng() * merchants.length);

    const notes = NOTES_BY_CAT_IDX[categoryIndex];
    const notesLower = NOTES_LOWER_BY_CAT[categoryIndex];
    const nIdx = Math.floor(rng() * notes.length);

    const aIdx = Math.floor(rng() * ACCOUNTS.length);
    const amountCents =
      AMOUNT_MIN_BY_CAT_IDX[categoryIndex] +
      Math.floor(rng() * AMOUNT_SPAN_BY_CAT_IDX[categoryIndex]);
    const amount = amountCents * 0.01;

    const dayIndex = Math.floor(rng() * days);
    const dateIso = dateIsos[dayIndex];
    const timestampMs = dateTimestamps[dayIndex];
    const id = formatRecordId(i + 1);

    const searchKey = `${id.toLowerCase()} ${merchantsLower[mIdx]} ${CATEGORIES_LOWER[categoryIndex]} ${ACCOUNTS_LOWER[aIdx]} ${notesLower[nIdx]} ${dateIso}`;

    records[i] = {
      id,
      dateIso,
      timestampMs,
      merchant: merchants[mIdx],
      category,
      categoryIndex,
      account: ACCOUNTS[aIdx],
      type,
      amountCents,
      amount,
      note: notes[nIdx],
      searchKey,
    };
  }

  const seedMs = nowMs() - start;

  return {
    records,
    seedMs,
    datasetSize: safeSize,
    seedValue,
  };
}

/**
 * Filter, aggregate (integer-cent exact), compute category breakdown, sort, and paginate
 * in a tight single scan over the ledger records with performance.now() timing.
 */
export function queryLedger(
  records: readonly LedgerRecord[],
  query: LedgerQuery,
): LedgerQueryResult {
  const start = nowMs();

  const {value: sanitizedQuery, clamped: queryWasClamped} = sanitizeSearchInput(
    query.searchQuery,
    query.maxQueryLength,
  );
  const needle = sanitizedQuery.toLowerCase();
  const hasNeedle = needle.length > 0;
  const categoryFilter = query.category;
  const filterByCategory = categoryFilter !== 'All';
  const targetCatIdx = filterByCategory ? CATEGORY_INDEX_LOOKUP[categoryFilter] : -1;
  const typeFilter = query.typeFilter ?? 'all';
  const filterByType = typeFilter !== 'all';
  const wantIncome = typeFilter === 'income';
  const sortBy = query.sortBy ?? 'date';
  const sortDirection = query.sortDirection ?? 'desc';
  const dir: 1 | -1 = sortDirection === 'asc' ? 1 : -1;
  const pageSize =
    Number.isSafeInteger(query.pageSize) && (query.pageSize as number) > 0
      ? (query.pageSize as number)
      : 20;
  const requestedPage = Number.isSafeInteger(query.page) ? Math.max(1, query.page as number) : 1;
  const needed = requestedPage * pageSize;
  const useStreamingTopK = needed <= 200;

  let incomeCents = 0;
  let expenseCents = 0;
  let invalidAmountCount = 0;
  let matchedCount = 0;

  const categoryCounts = new Int32Array(9);
  const categoryCents = new Float64Array(9);

  // Streaming top-K buffer avoids allocating a 75,000-element matched[] array on typical pages
  const topK: LedgerRecord[] = [];
  const allMatched: LedgerRecord[] = [];
  let worst: LedgerRecord | null = null;
  let worstTs = 0;
  let worstCents = 0;
  const isDateSort = sortBy === 'date';
  const isAmountSort = sortBy === 'amount';
  const isDesc = dir === -1;

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];

    if (filterByCategory && rec.categoryIndex !== targetCatIdx) {
      continue;
    }
    if (filterByType && (rec.type === 'income') !== wantIncome) {
      continue;
    }
    if (hasNeedle && !rec.searchKey.includes(needle)) {
      continue;
    }
    const amt = rec.amount;
    if (!Number.isFinite(amt) || amt < 0 || amt > MAX_ALLOWED_AMOUNT_DOLLARS) {
      invalidAmountCount += 1;
      continue;
    }

    matchedCount += 1;

    if (rec.type === 'income') {
      incomeCents += rec.amountCents;
    } else {
      expenseCents += rec.amountCents;
    }

    const cIdx = rec.categoryIndex;
    categoryCounts[cIdx] += 1;
    categoryCents[cIdx] += rec.amountCents;

    if (useStreamingTopK) {
      if (worst === null) {
        topK.push(rec);
        if (topK.length === needed) {
          topK.sort((a, b) => compareRecords(a, b, sortBy, dir));
          worst = topK[needed - 1];
          worstTs = worst.timestampMs;
          worstCents = worst.amountCents;
        }
      } else {
        // Primitive fast-reject avoids compareRecords calls for >99% of rows
        if (isDateSort) {
          const ts = rec.timestampMs;
          if (isDesc ? ts < worstTs : ts > worstTs) {
            continue;
          }
          if (ts === worstTs && (isDesc ? rec.id <= worst.id : rec.id >= worst.id)) {
            continue;
          }
        } else if (isAmountSort) {
          const cents = rec.amountCents;
          if (isDesc ? cents < worstCents : cents > worstCents) {
            continue;
          }
          if (cents === worstCents && (isDesc ? rec.id <= worst.id : rec.id >= worst.id)) {
            continue;
          }
        } else if (compareRecords(rec, worst, sortBy, dir) >= 0) {
          continue;
        }

        let lo = 0;
        let hi = needed - 1;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (compareRecords(rec, topK[mid], sortBy, dir) < 0) {
            hi = mid;
          } else {
            lo = mid + 1;
          }
        }
        for (let j = needed - 1; j > lo; j--) {
          topK[j] = topK[j - 1];
        }
        topK[lo] = rec;
        worst = topK[needed - 1];
        worstTs = worst.timestampMs;
        worstCents = worst.amountCents;
      }
    } else {
      allMatched.push(rec);
    }
  }

  const netCents = incomeCents - expenseCents;
  const totalPages = Math.max(1, Math.ceil(matchedCount / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const startIdx = (page - 1) * pageSize;

  let pageItems: LedgerRecord[];
  if (useStreamingTopK) {
    if (topK.length < needed && topK.length > 1) {
      topK.sort((a, b) => compareRecords(a, b, sortBy, dir));
    }
    pageItems = topK.slice(startIdx, startIdx + pageSize);
  } else {
    allMatched.sort((a, b) => compareRecords(a, b, sortBy, dir));
    pageItems = allMatched.slice(startIdx, startIdx + pageSize);
  }

  const totalVolumeCents = incomeCents + expenseCents;
  const categoryBreakdown: CategorySummary[] = [];
  for (let cIdx = 0; cIdx < 9; cIdx++) {
    const count = categoryCounts[cIdx];
    if (count === 0) continue;
    const cents = categoryCents[cIdx];
    const category = ALL_CATEGORIES_INDEXED[cIdx];
    categoryBreakdown.push({
      category,
      count,
      totalCents: cents,
      total: cents / 100,
      sharePercent: totalVolumeCents > 0 ? (cents / totalVolumeCents) * 100 : 0,
      type: cIdx === 0 ? 'income' : 'expense',
    });
  }
  categoryBreakdown.sort((a, b) => b.totalCents - a.totalCents);

  const queryMs = nowMs() - start;

  return {
    sanitizedQuery,
    queryWasClamped,
    matchedCount,
    totalRecords: records.length,
    totals: {
      incomeCents,
      expenseCents,
      netCents,
      income: incomeCents / 100,
      expense: expenseCents / 100,
      net: netCents / 100,
    },
    categoryBreakdown,
    pageItems,
    page,
    totalPages,
    pageSize,
    queryMs,
    invalidAmountCount,
  };
}

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareRecords(
  a: LedgerRecord,
  b: LedgerRecord,
  sortBy: SortField,
  dir: 1 | -1,
): number {
  if (sortBy === 'date') {
    const diff = a.timestampMs - b.timestampMs;
    return diff !== 0 ? diff * dir : compareAscii(a.id, b.id) * dir;
  }
  if (sortBy === 'amount') {
    const diff = a.amountCents - b.amountCents;
    return diff !== 0 ? diff * dir : compareAscii(a.id, b.id) * dir;
  }
  const diff = compareAscii(a.merchant, b.merchant);
  return diff !== 0 ? diff * dir : compareAscii(a.id, b.id) * dir;
}

/**
 * Format numeric dollar amount cleanly as USD currency string.
 */
export function formatCurrency(amount: number, showSign = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));

  if (safe < 0) {
    return `−${formatted}`;
  }
  if (showSign && safe > 0) {
    return `+${formatted}`;
  }
  return formatted;
}

/**
 * Export visible/matched slice as formula-safe CSV text.
 */
export function buildSafeCsv(records: readonly LedgerRecord[]): string {
  const header = ['ID', 'Date', 'Merchant', 'Category', 'Account', 'Type', 'Amount', 'Note']
    .map(sanitizeCsvCell)
    .join(',');
  const lines = records.map((rec) =>
    [
      rec.id,
      rec.dateIso,
      rec.merchant,
      rec.category,
      rec.account,
      rec.type,
      (rec.type === 'income' ? rec.amount : -rec.amount).toFixed(2),
      rec.note,
    ]
      .map(sanitizeCsvCell)
      .join(','),
  );
  return [header, ...lines].join('\n');
}
