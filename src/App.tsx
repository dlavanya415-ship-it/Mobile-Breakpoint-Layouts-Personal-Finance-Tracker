/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {TransactionDrawer} from './components/TransactionDrawer';
import {
  appConfig,
  envWarnings,
  LEDGER_CATEGORIES,
  type LedgerCategoryFilter,
} from './config/env';
import {
  buildSafeCsv,
  formatCurrency,
  queryLedger,
  sanitizeSearchInput,
  seedLedgerRecords,
  type LedgerRecord,
  type SortDirection,
  type SortField,
  type TransactionTypeFilter,
} from './data/ledgerEngine';
import {useViewportBreakpoint} from './hooks/useViewportBreakpoint';

const PAGE_SIZE = 20;

export default function App() {
  const [seedState, setSeedState] = useState(() => seedLedgerRecords(appConfig.datasetSize));
  const [category, setCategory] = useState<LedgerCategoryFilter>(appConfig.defaultCategory);
  const [typeFilter, setTypeFilter] = useState<TransactionTypeFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [page, setPage] = useState(1);
  const [selectedRecord, setSelectedRecord] = useState<LedgerRecord | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const viewport = useViewportBreakpoint(appConfig.breakpointLabels);

  useEffect(() => {
    document.title = `${appConfig.appTitle} — Personal Finance Tracker`;
  }, []);

  const queryResult = useMemo(
    () =>
      queryLedger(seedState.records, {
        category,
        typeFilter,
        searchQuery: searchInput,
        maxQueryLength: appConfig.maxQueryLength,
        sortBy,
        sortDirection,
        page,
        pageSize: PAGE_SIZE,
      }),
    [seedState.records, category, typeFilter, searchInput, sortBy, sortDirection, page],
  );

  const seedWithinBudget = seedState.seedMs <= appConfig.timingBudgets.seedBudgetMs;
  const queryWithinBudget = queryResult.queryMs <= appConfig.timingBudgets.queryBudgetMs;
  const seedBarPct = Math.min(
    100,
    Math.round((seedState.seedMs / appConfig.timingBudgets.seedBudgetMs) * 100),
  );
  const queryBarPct = Math.min(
    100,
    Math.round((queryResult.queryMs / appConfig.timingBudgets.queryBudgetMs) * 100),
  );

  const handleCategoryChange = (next: LedgerCategoryFilter) => {
    setCategory(next);
    setPage(1);
  };

  const handleTypeChange = (next: TransactionTypeFilter) => {
    setTypeFilter(next);
    setPage(1);
  };

  const handleSearchChange = (value: string) => {
    // Strip ASCII control chars immediately while allowing user to see clamping notice
    const sanitized = value.replace(/[\u0000-\u001F\u007F]/g, '');
    setSearchInput(sanitized);
    setPage(1);
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(field);
      setSortDirection(field === 'merchant' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const handleResetFilters = () => {
    setCategory(appConfig.defaultCategory);
    setTypeFilter('all');
    setSearchInput('');
    setSortBy('date');
    setSortDirection('desc');
    setPage(1);
  };

  const handleRunBenchmark = () => {
    setSeedState(seedLedgerRecords(appConfig.datasetSize));
    setExportNotice(null);
  };

  const handleExportPageCsv = () => {
    const csv = buildSafeCsv(queryResult.pageItems);
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `meridian-ledger-page-${queryResult.page}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    setExportNotice(`Exported ${queryResult.pageItems.length} rows safely (formula-escaped CSV).`);
  };

  const renderSortIcon = (field: SortField) => {
    if (sortBy !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-slate-900" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-slate-900" aria-hidden="true" />
    );
  };

  const maxCategoryCents =
    queryResult.categoryBreakdown.length > 0 ? queryResult.categoryBreakdown[0].totalCents : 1;

  const hasActiveFilters =
    category !== appConfig.defaultCategory ||
    typeFilter !== 'all' ||
    searchInput.trim().length > 0;

  const hygienePreview = sanitizeSearchInput(searchInput, appConfig.maxQueryLength);

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Three-zone Top Bar Contract (single row, compact 56px height) */}
      <header className="ledger-topbar">
        <div className="ledger-topbar-inner">
          <a
            href="#overview"
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 no-underline"
          >
            {appConfig.appTitle}
          </a>

          <nav className="ledger-nav" aria-label="Primary sections">
            <a href="#overview" className="ledger-nav-link">
              Overview
            </a>
            <a href="#ledger" className="ledger-nav-link">
              Ledger
            </a>
            <a href="#budgets" className="ledger-nav-link">
              Timing Budgets
            </a>
            <a href="#breakpoints" className="ledger-nav-link">
              Breakpoints
            </a>
          </nav>

          <button
            type="button"
            className="btn-primary inline-flex items-center gap-2"
            onClick={handleRunBenchmark}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Re-seed</span>
          </button>
        </div>
      </header>

      <main className="ledger-shell">
        {/* Hero / Overview Header */}
        <section id="overview" className="pt-6 pb-5 sm:pt-8 sm:pb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">
                Personal Finance Tracker <span aria-hidden="true">·</span>{' '}
                {seedState.datasetSize.toLocaleString('en-US')} deterministic records{' '}
                <span aria-hidden="true">·</span> Active: {viewport.label}
              </p>
              <h1
                className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
                style={{textWrap: 'balance'}}
              >
                Cash flow ledger and responsive layout benchmark
              </h1>
            </div>
            <p className="font-mono-tabular text-xs text-slate-500 whitespace-nowrap shrink-0">
              {viewport.widthPx}px <span aria-hidden="true">·</span>{' '}
              {viewport.hasFineHover ? 'Hover enabled' : 'Touch active mode'}
            </p>
          </div>

          {envWarnings.length > 0 && (
            <div
              role="status"
              className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
            >
              Environment fallback applied: {envWarnings.join(' ')}
            </div>
          )}
        </section>

        {/* KPI Cards: 1 col (320px) -> 2 col (640px) -> 4 col (1024px) */}
        <section aria-label="Financial summary" className="kpi-grid">
          <article className="kpi-card">
            <p className="text-xs font-medium text-slate-500">Total Income</p>
            <p className="font-mono-tabular mt-2 text-xl font-semibold text-[#047857] sm:text-2xl truncate">
              {formatCurrency(queryResult.totals.income, true)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Inflows across matched entries</p>
          </article>

          <article className="kpi-card">
            <p className="text-xs font-medium text-slate-500">Total Expenses</p>
            <p className="font-mono-tabular mt-2 text-xl font-semibold text-[#b91c1c] sm:text-2xl truncate">
              {formatCurrency(-queryResult.totals.expense)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Outflows across matched entries</p>
          </article>

          <article className="kpi-card">
            <p className="text-xs font-medium text-slate-500">Net Balance</p>
            <p
              className={`font-mono-tabular mt-2 text-xl font-semibold sm:text-2xl truncate ${
                queryResult.totals.net >= 0 ? 'text-slate-900' : 'text-[#b91c1c]'
              }`}
            >
              {formatCurrency(queryResult.totals.net, true)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {queryResult.totals.net >= 0 ? 'Surplus position' : 'Deficit position'}
            </p>
          </article>

          <article className="kpi-card">
            <p className="text-xs font-medium text-slate-500">Matched Records</p>
            <p className="font-mono-tabular mt-2 text-xl font-semibold text-slate-900 sm:text-2xl truncate">
              {queryResult.matchedCount.toLocaleString('en-US')}
            </p>
            <p className="font-mono-tabular mt-1 text-xs text-slate-500">
              of {queryResult.totalRecords.toLocaleString('en-US')} seeded
            </p>
          </article>
        </section>

        {/* Live Timing Budgets & Category Share Split */}
        <section id="budgets" className="mt-6 insights-grid">
          <div className="panel-surface flex flex-col justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Live timing budgets
                </h2>
                <span className="font-mono-tabular text-xs text-slate-500">
                  performance.now()
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Measured directly in-browser against externalized environment budgets.
              </p>
            </div>

            <div className="budget-grid">
              <div className="border-t border-slate-100 pt-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600">Seed 75k time</span>
                  <span
                    className={`text-xs font-semibold ${
                      seedWithinBudget ? 'text-[#047857]' : 'text-[#b45309]'
                    }`}
                  >
                    {seedWithinBudget ? 'Within budget' : 'Over budget'}
                  </span>
                </div>
                <p className="font-mono-tabular mt-1 text-lg font-semibold text-slate-900">
                  {seedState.seedMs.toFixed(2)} ms{' '}
                  <span className="text-xs font-normal text-slate-500">
                    / {appConfig.timingBudgets.seedBudgetMs} ms
                  </span>
                </p>
                <div
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100"
                  role="progressbar"
                  aria-label="Seed timing budget utilization"
                  aria-valuenow={Math.round(seedState.seedMs)}
                  aria-valuemin={0}
                  aria-valuemax={appConfig.timingBudgets.seedBudgetMs}
                >
                  <div
                    className="h-full rounded-full transition-transform duration-200"
                    style={{
                      width: `${seedBarPct}%`,
                      backgroundColor: seedWithinBudget ? '#047857' : '#b45309',
                    }}
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600">Query &amp; aggregate</span>
                  <span
                    className={`text-xs font-semibold ${
                      queryWithinBudget ? 'text-[#047857]' : 'text-[#b45309]'
                    }`}
                  >
                    {queryWithinBudget ? 'Within budget' : 'Over budget'}
                  </span>
                </div>
                <p className="font-mono-tabular mt-1 text-lg font-semibold text-slate-900">
                  {queryResult.queryMs.toFixed(2)} ms{' '}
                  <span className="text-xs font-normal text-slate-500">
                    / {appConfig.timingBudgets.queryBudgetMs} ms
                  </span>
                </p>
                <div
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100"
                  role="progressbar"
                  aria-label="Query timing budget utilization"
                  aria-valuenow={Math.round(queryResult.queryMs)}
                  aria-valuemin={0}
                  aria-valuemax={appConfig.timingBudgets.queryBudgetMs}
                >
                  <div
                    className="h-full rounded-full transition-transform duration-200"
                    style={{
                      width: `${queryBarPct}%`,
                      backgroundColor: queryWithinBudget ? '#047857' : '#b45309',
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>
                Input clamp: {appConfig.maxQueryLength} chars max{' '}
                <span aria-hidden="true">·</span> Rejected non-finite amounts:{' '}
                <span className="font-mono-tabular">{queryResult.invalidAmountCount}</span>
              </span>
              <span className="font-mono-tabular">
                Seed #{seedState.seedValue}
              </span>
            </div>
          </div>

          <div className="panel-surface flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Top categories by volume
              </h2>
              <span className="font-mono-tabular text-xs text-slate-500">
                {queryResult.categoryBreakdown.length} active
              </span>
            </div>

            {queryResult.categoryBreakdown.length === 0 ? (
              <p className="py-6 text-sm text-slate-500">
                No categories match the current filter criteria.
              </p>
            ) : (
              <ul className="space-y-2.5" aria-label="Category volume breakdown">
                {queryResult.categoryBreakdown.slice(0, 5).map((item) => {
                  const barWidth = Math.max(4, Math.round((item.totalCents / maxCategoryCents) * 100));
                  const isIncome = item.type === 'income';
                  return (
                    <li key={item.category} className="min-w-0">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800 truncate">
                          {item.category}{' '}
                          <span className="font-normal text-slate-500">
                            · {item.count.toLocaleString('en-US')}
                          </span>
                        </span>
                        <span className="font-mono-tabular text-slate-700 shrink-0">
                          {formatCurrency(item.total)}{' '}
                          <span className="text-slate-400">({item.sharePercent.toFixed(1)}%)</span>
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${barWidth}%`,
                            backgroundColor: isIncome ? '#047857' : '#334155',
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Ledger Section: Controls, Filter Pills, Cards (320px) / Table (640px+) */}
        <section id="ledger" className="mt-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Transaction ledger</h2>
              <p className="text-xs text-slate-500">
                Showing cards below 640px and sortable table at tablet and desktop widths.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {hasActiveFilters && (
                <button type="button" className="btn-secondary" onClick={handleResetFilters}>
                  Reset filters
                </button>
              )}
              <button
                type="button"
                className="btn-secondary inline-flex items-center gap-2"
                onClick={handleExportPageCsv}
                disabled={queryResult.pageItems.length === 0}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {exportNotice && (
            <p className="mt-2 text-xs text-[#047857]" role="status">
              {exportNotice}
            </p>
          )}

          {/* Search & Type Toggle */}
          <div className="mt-4 controls-grid">
            <div className="relative min-w-0">
              <label htmlFor="ledger-search" className="sr-only">
                Search merchant, category, account, note, or transaction ID
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="ledger-search"
                type="search"
                className="ledger-input"
                placeholder="Search merchant, account, note, or ID..."
                value={searchInput}
                onChange={(event) => handleSearchChange(event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              {searchInput.length > 0 && (
                <button
                  type="button"
                  className="tap-target absolute right-0 top-1/2 -translate-y-1/2 text-slate-500"
                  aria-label="Clear search query"
                  onClick={() => handleSearchChange('')}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="type-segment" role="group" aria-label="Transaction type filter">
              {(['all', 'income', 'expense'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="type-segment-btn"
                  aria-pressed={typeFilter === option}
                  onClick={() => handleTypeChange(option)}
                >
                  {option === 'all' ? 'All types' : option === 'income' ? 'Income' : 'Expenses'}
                </button>
              ))}
            </div>
          </div>

          {hygienePreview.clamped && (
            <p className="mt-2 text-xs text-[#b45309]" role="status">
              Query exceeded {appConfig.maxQueryLength} characters and was clamped to:{' '}
              <span className="font-mono-tabular">{hygienePreview.value}</span>
            </p>
          )}

          {/* Category Filter Pills (>=44px tap targets, touch-safe hover) */}
          <div className="mt-4">
            <div className="filter-pills-track" role="group" aria-label="Filter by category">
              {LEDGER_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className="filter-pill"
                  aria-pressed={category === cat}
                  onClick={() => handleCategoryChange(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Empty State */}
          {queryResult.pageItems.length === 0 ? (
            <div className="panel-surface mt-4 py-12 text-center">
              <p className="text-base font-semibold text-slate-900">No matching transactions</p>
              <p className="mt-1 text-sm text-slate-500">
                Try broadening your search query or switching back to the All category.
              </p>
              <button
                type="button"
                className="btn-primary mt-4"
                onClick={handleResetFilters}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <>
              {/* Mobile (<640px) Stacked Cards */}
              <div className="ledger-cards-view mt-4" aria-label="Transactions list">
                {queryResult.pageItems.map((rec) => {
                  const isIncome = rec.type === 'income';
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      className="ledger-card-item"
                      onClick={() => setSelectedRecord(rec)}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {rec.merchant}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 truncate">
                            {rec.category} <span aria-hidden="true">·</span> {rec.dateIso}
                          </p>
                        </div>
                        <span
                          className={`font-mono-tabular text-sm font-semibold shrink-0 ${
                            isIncome ? 'text-[#047857]' : 'text-[#b91c1c]'
                          }`}
                        >
                          {formatCurrency(isIncome ? rec.amount : -rec.amount, true)}
                        </span>
                      </div>
                      <p className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate">{rec.account}</span>
                        <span className="font-mono-tabular shrink-0">{rec.id}</span>
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Tablet (640px+) & Desktop (1024px+) Semantic Table */}
              <div className="ledger-table-view mt-4">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">
                        <button
                          type="button"
                          className="sort-header-btn"
                          onClick={() => handleSort('date')}
                        >
                          <span>Date</span>
                          {renderSortIcon('date')}
                        </button>
                      </th>
                      <th scope="col">
                        <button
                          type="button"
                          className="sort-header-btn"
                          onClick={() => handleSort('merchant')}
                        >
                          <span>Merchant</span>
                          {renderSortIcon('merchant')}
                        </button>
                      </th>
                      <th scope="col" className="px-3.5 py-3">
                        Category
                      </th>
                      <th scope="col" className="px-3.5 py-3 hidden lg:table-cell">
                        Account
                      </th>
                      <th scope="col" className="px-3.5 py-3 hidden lg:table-cell">
                        Reference
                      </th>
                      <th scope="col" className="text-right">
                        <button
                          type="button"
                          className="sort-header-btn justify-end"
                          onClick={() => handleSort('amount')}
                        >
                          <span>Amount</span>
                          {renderSortIcon('amount')}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {queryResult.pageItems.map((rec) => {
                      const isIncome = rec.type === 'income';
                      return (
                        <tr
                          key={rec.id}
                          className="ledger-table-row"
                          tabIndex={0}
                          onClick={() => setSelectedRecord(rec)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setSelectedRecord(rec);
                            }
                          }}
                        >
                          <td className="font-mono-tabular whitespace-nowrap text-slate-600">
                            {rec.dateIso}
                          </td>
                          <td className="max-w-[240px]">
                            <div className="font-medium text-slate-900 truncate">
                              {rec.merchant}
                            </div>
                            <div className="text-xs text-slate-500 truncate">{rec.note}</div>
                          </td>
                          <td className="whitespace-nowrap text-slate-700">{rec.category}</td>
                          <td className="hidden lg:table-cell whitespace-nowrap text-slate-600">
                            {rec.account}
                          </td>
                          <td className="hidden lg:table-cell font-mono-tabular whitespace-nowrap text-xs text-slate-500">
                            {rec.id}
                          </td>
                          <td
                            className={`font-mono-tabular text-right whitespace-nowrap font-semibold ${
                              isIncome ? 'text-[#047857]' : 'text-[#b91c1c]'
                            }`}
                          >
                            {formatCurrency(isIncome ? rec.amount : -rec.amount, true)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls (>=44px tap targets) */}
              <div className="pagination-bar mt-4">
                <p className="font-mono-tabular text-xs text-slate-500">
                  Page {queryResult.page.toLocaleString('en-US')} of{' '}
                  {queryResult.totalPages.toLocaleString('en-US')}{' '}
                  <span aria-hidden="true">·</span>{' '}
                  {queryResult.matchedCount.toLocaleString('en-US')} matched entries
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn-secondary flex-1 sm:flex-none inline-flex items-center justify-center gap-1"
                    disabled={queryResult.page <= 1}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary flex-1 sm:flex-none inline-flex items-center justify-center gap-1"
                    disabled={queryResult.page >= queryResult.totalPages}
                    onClick={() =>
                      setPage((prev) => Math.min(queryResult.totalPages, prev + 1))
                    }
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Breakpoint Architecture Matrix */}
        <section id="breakpoints" className="mt-10 border-t border-slate-200 pt-8">
          <h2 className="text-base font-semibold text-slate-900">
            Progressive breakpoint specification
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Externalized labels loaded from validated environment configuration. Hover rules are
            strictly gated to fine pointers with touch-safe active and focus-visible states.
          </p>

          <div className="bp-grid mt-4">
            <article
              className={`kpi-card ${
                viewport.tier === 'mobile' ? 'border-slate-900' : ''
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {appConfig.breakpointLabels.mobile}
                </h3>
                {viewport.tier === 'mobile' && (
                  <span className="text-xs font-semibold text-slate-900">Active</span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                Single-column KPIs, horizontal-scroll category pills, stacked 64px ledger cards,
                and bottom-sheet detail drawer.
              </p>
            </article>

            <article
              className={`kpi-card ${
                viewport.tier === 'tablet' ? 'border-slate-900' : ''
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {appConfig.breakpointLabels.tablet}
                </h3>
                {viewport.tier === 'tablet' && (
                  <span className="text-xs font-semibold text-slate-900">Active</span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                Two-column KPI grid, side-by-side search and type toggle, compact sortable table,
                and centered modal details.
              </p>
            </article>

            <article
              className={`kpi-card ${
                viewport.tier === 'desktop' ? 'border-slate-900' : ''
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {appConfig.breakpointLabels.desktop}
                </h3>
                {viewport.tier === 'desktop' && (
                  <span className="text-xs font-semibold text-slate-900">Active</span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                Four-column KPI strip, top navigation links, wrapped filter pills, two-column
                timing/category split, and full 6-column table.
              </p>
            </article>
          </div>
        </section>
      </main>

      <TransactionDrawer record={selectedRecord} onClose={() => setSelectedRecord(null)} />
    </div>
  );
}
