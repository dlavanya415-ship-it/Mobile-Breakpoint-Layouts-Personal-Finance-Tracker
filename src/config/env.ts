/**
 * Externalized runtime configuration with strict parsing, bounds validation,
 * and control-character hygiene. Never reads secrets into client bundles.
 */

export const LEDGER_CATEGORIES = [
  'All',
  'Income',
  'Housing',
  'Groceries',
  'Dining',
  'Transport',
  'Utilities',
  'Health',
  'Travel',
  'Savings',
] as const;

export type LedgerCategoryFilter = (typeof LEDGER_CATEGORIES)[number];
export type LedgerCategory = Exclude<LedgerCategoryFilter, 'All'>;

export interface BreakpointLabels {
  readonly mobile: string;
  readonly tablet: string;
  readonly desktop: string;
}

export interface TimingBudgets {
  readonly seedBudgetMs: number;
  readonly queryBudgetMs: number;
}

export interface AppConfig {
  readonly appTitle: string;
  readonly datasetSize: number;
  readonly defaultCategory: LedgerCategoryFilter;
  readonly maxQueryLength: number;
  readonly breakpointLabels: BreakpointLabels;
  readonly timingBudgets: TimingBudgets;
}

export interface EnvValidationResult {
  readonly config: AppConfig;
  readonly warnings: readonly string[];
}

export const ENV_DEFAULTS: AppConfig = {
  appTitle: 'Meridian Ledger',
  datasetSize: 75000,
  defaultCategory: 'All',
  maxQueryLength: 80,
  breakpointLabels: {
    mobile: 'Mobile (320px+)',
    tablet: 'Tablet (640px+)',
    desktop: 'Desktop (1024px+)',
  },
  timingBudgets: {
    seedBudgetMs: 250,
    queryBudgetMs: 35,
  },
};

export const ENV_BOUNDS = {
  datasetSize: {min: 100, max: 250000},
  maxQueryLength: {min: 8, max: 256},
  seedBudgetMs: {min: 10, max: 5000},
  queryBudgetMs: {min: 1, max: 1000},
  labelMaxLength: 48,
} as const;

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/g;

function sanitizeEnvText(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  const cleaned = value.replace(CONTROL_CHAR_REGEX, '').trim().replace(/\s+/g, ' ');
  if (cleaned.length === 0) {
    return fallback;
  }
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

function parseBoundedInteger(
  raw: unknown,
  key: string,
  fallback: number,
  min: number,
  max: number,
  warnings: string[],
): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const cleaned = String(raw).replace(CONTROL_CHAR_REGEX, '').trim();
  if (!/^\d+$/.test(cleaned)) {
    warnings.push(`${key}="${cleaned.slice(0, 24)}" is invalid; using default ${fallback}.`);
    return fallback;
  }
  const parsed = Number(cleaned);
  if (!Number.isSafeInteger(parsed) || !Number.isFinite(parsed)) {
    warnings.push(`${key} is not a finite safe integer; using default ${fallback}.`);
    return fallback;
  }
  if (parsed < min || parsed > max) {
    warnings.push(`${key}=${parsed} outside [${min}, ${max}]; using default ${fallback}.`);
    return fallback;
  }
  return parsed;
}

function parseBoundedNumber(
  raw: unknown,
  key: string,
  fallback: number,
  min: number,
  max: number,
  warnings: string[],
): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const cleaned = String(raw).replace(CONTROL_CHAR_REGEX, '').trim();
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    warnings.push(`${key}="${cleaned.slice(0, 24)}" is not finite; using default ${fallback}.`);
    return fallback;
  }
  if (parsed < min || parsed > max) {
    warnings.push(`${key}=${parsed} outside [${min}, ${max}]; using default ${fallback}.`);
    return fallback;
  }
  return parsed;
}

function parseCategory(
  raw: unknown,
  fallback: LedgerCategoryFilter,
  warnings: string[],
): LedgerCategoryFilter {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const cleaned = String(raw).replace(CONTROL_CHAR_REGEX, '').trim();
  const match = LEDGER_CATEGORIES.find(
    (category) => category.toLowerCase() === cleaned.toLowerCase(),
  );
  if (!match) {
    warnings.push(
      `VITE_DEFAULT_CATEGORY="${cleaned.slice(0, 24)}" is unsupported; using "${fallback}".`,
    );
    return fallback;
  }
  return match;
}

/**
 * Pure, testable environment parser accepting any record (e.g. import.meta.env
 * in Vite or a synthetic object in Vitest).
 */
export function parseAppEnv(rawEnv: Record<string, unknown>): EnvValidationResult {
  const warnings: string[] = [];

  const appTitle = sanitizeEnvText(
    rawEnv.VITE_APP_TITLE,
    ENV_DEFAULTS.appTitle,
    ENV_BOUNDS.labelMaxLength,
  );

  const datasetSize = parseBoundedInteger(
    rawEnv.VITE_DATASET_SIZE,
    'VITE_DATASET_SIZE',
    ENV_DEFAULTS.datasetSize,
    ENV_BOUNDS.datasetSize.min,
    ENV_BOUNDS.datasetSize.max,
    warnings,
  );

  const defaultCategory = parseCategory(
    rawEnv.VITE_DEFAULT_CATEGORY,
    ENV_DEFAULTS.defaultCategory,
    warnings,
  );

  const maxQueryLength = parseBoundedInteger(
    rawEnv.VITE_MAX_QUERY_LENGTH,
    'VITE_MAX_QUERY_LENGTH',
    ENV_DEFAULTS.maxQueryLength,
    ENV_BOUNDS.maxQueryLength.min,
    ENV_BOUNDS.maxQueryLength.max,
    warnings,
  );

  const breakpointLabels: BreakpointLabels = {
    mobile: sanitizeEnvText(
      rawEnv.VITE_BP_MOBILE_LABEL,
      ENV_DEFAULTS.breakpointLabels.mobile,
      ENV_BOUNDS.labelMaxLength,
    ),
    tablet: sanitizeEnvText(
      rawEnv.VITE_BP_TABLET_LABEL,
      ENV_DEFAULTS.breakpointLabels.tablet,
      ENV_BOUNDS.labelMaxLength,
    ),
    desktop: sanitizeEnvText(
      rawEnv.VITE_BP_DESKTOP_LABEL,
      ENV_DEFAULTS.breakpointLabels.desktop,
      ENV_BOUNDS.labelMaxLength,
    ),
  };

  const timingBudgets: TimingBudgets = {
    seedBudgetMs: parseBoundedNumber(
      rawEnv.VITE_SEED_BUDGET_MS,
      'VITE_SEED_BUDGET_MS',
      ENV_DEFAULTS.timingBudgets.seedBudgetMs,
      ENV_BOUNDS.seedBudgetMs.min,
      ENV_BOUNDS.seedBudgetMs.max,
      warnings,
    ),
    queryBudgetMs: parseBoundedNumber(
      rawEnv.VITE_QUERY_BUDGET_MS,
      'VITE_QUERY_BUDGET_MS',
      ENV_DEFAULTS.timingBudgets.queryBudgetMs,
      ENV_BOUNDS.queryBudgetMs.min,
      ENV_BOUNDS.queryBudgetMs.max,
      warnings,
    ),
  };

  return {
    config: {
      appTitle,
      datasetSize,
      defaultCategory,
      maxQueryLength,
      breakpointLabels,
      timingBudgets,
    },
    warnings,
  };
}

function getRuntimeEnv(): Record<string, unknown> {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return import.meta.env as Record<string, unknown>;
  }
  return {};
}

const runtimeResult = parseAppEnv(getRuntimeEnv());

export const appConfig: AppConfig = runtimeResult.config;
export const envWarnings: readonly string[] = runtimeResult.warnings;
