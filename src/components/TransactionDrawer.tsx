import {X} from 'lucide-react';
import {useEffect} from 'react';
import {formatCurrency, type LedgerRecord} from '../data/ledgerEngine';

interface TransactionDrawerProps {
  record: LedgerRecord | null;
  onClose: () => void;
}

export function TransactionDrawer({record, onClose}: TransactionDrawerProps) {
  useEffect(() => {
    if (!record) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [record, onClose]);

  if (!record) {
    return null;
  }

  const isIncome = record.type === 'income';
  const signedAmount = isIncome ? record.amount : -record.amount;

  return (
    <div
      className="detail-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-merchant-title"
      onClick={onClose}
    >
      <div className="detail-sheet" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <p className="font-mono-tabular text-xs text-slate-500">
              {record.id} <span aria-hidden="true">·</span> {record.dateIso}
            </p>
            <h2
              id="drawer-merchant-title"
              className="mt-1 text-lg font-semibold text-slate-900 break-words"
            >
              {record.merchant}
            </h2>
          </div>
          <button
            type="button"
            className="btn-secondary tap-target px-0"
            onClick={onClose}
            aria-label="Close transaction details"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 flex items-baseline justify-between gap-4">
          <span className="text-sm font-medium text-slate-600">
            {isIncome ? 'Income' : 'Expense'} amount
          </span>
          <span
            className={`font-mono-tabular text-2xl font-semibold ${
              isIncome ? 'text-[#047857]' : 'text-[#b91c1c]'
            }`}
          >
            {formatCurrency(signedAmount, true)}
          </span>
        </div>

        <dl className="mt-5 divide-y divide-slate-100 border-t border-b border-slate-200 text-sm">
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Category</dt>
            <dd className="font-medium text-slate-900">{record.category}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Account</dt>
            <dd className="font-mono-tabular text-slate-900">{record.account}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Integer Cents</dt>
            <dd className="font-mono-tabular text-slate-900">
              {record.amountCents.toLocaleString('en-US')} ¢
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Note</dt>
            <dd className="text-right text-slate-900">{record.note}</dd>
          </div>
        </dl>

        <div className="mt-5 flex justify-end">
          <button type="button" className="btn-primary w-full sm:w-auto" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
