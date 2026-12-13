import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { FinanceState, SpendingCategory } from '@/src/types/finance';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { ledgerCategoryBreakdown, SPENDING_CATEGORIES, SPENDING_CATEGORY_LABELS } from '@/src/utils/transactionLedger';
import type { FinanceLedger } from '@/src/utils/transactionLedger';

interface CategoryBudgetsSectionProps {
  ledger: FinanceLedger;
  budgets?: Partial<Record<SpendingCategory, number>>;
  onSaveBudgets: (update: LocalStorageUpdate<FinanceState>) => Promise<boolean>;
}

export function CategoryBudgetsSection({ ledger, budgets, onSaveBudgets }: CategoryBudgetsSectionProps) {
  const currentMonth = getLocalDateIso().slice(0, 7);
  const availableMonths = useMemo(() => {
    const months = new Set<string>([currentMonth]);
    for (const entry of ledger.entries) months.add(entry.date.slice(0, 7));
    return [...months].sort((a, b) => b.localeCompare(a));
  }, [currentMonth, ledger.entries]);

  const [month, setMonth] = useState(currentMonth);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<SpendingCategory, number>>(() =>
    Object.fromEntries(SPENDING_CATEGORIES.map(c => [c, budgets?.[c] ?? 0])) as Record<SpendingCategory, number>,
  );
  const [busy, setBusy] = useState(false);

  const activeMonth = availableMonths.includes(month) ? month : currentMonth;
  const rows = useMemo(() => ledgerCategoryBreakdown(ledger, activeMonth, budgets), [activeMonth, budgets, ledger]);
  const totalSpent = rows.reduce((sum, r) => sum + r.spentCents, 0);
  const totalBudget = rows.reduce((sum, r) => sum + (r.budgetCents ?? 0), 0);

  function openEditor() {
    setDraft(Object.fromEntries(SPENDING_CATEGORIES.map(c => [c, budgets?.[c] ?? 0])) as Record<SpendingCategory, number>);
    setEditing(true);
  }

  async function saveBudgets(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const cleaned = Object.fromEntries(
        SPENDING_CATEGORIES.flatMap(c => {
          const val = draft[c];
          return Number.isFinite(val) && val > 0 ? [[c, Math.round(val * 100) / 100]] : [];
        }),
      ) as Partial<Record<SpendingCategory, number>>;
      await onSaveBudgets(current => {
        const next = { ...current };
        if (Object.keys(cleaned).length) next.categoryBudgets = cleaned;
        else delete next.categoryBudgets;
        return next;
      });
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ledger-panel ledger-categories-panel" aria-labelledby="ledger-categories-title">
      <div className="ledger-heading">
        <div className="ledger-heading-copy">
          <h2 id="ledger-categories-title">Monthly spending by category</h2>
          <p>
            {formatCurrency(totalSpent / 100)} spent in {activeMonth}
            {totalBudget > 0 ? ` against ${formatCurrency(totalBudget / 100)} total category budgets` : ''}
          </p>
        </div>
        <div className="ledger-actions">
          <label className="ledger-month-select">
            <span className="sr-only">Month</span>
            <select aria-label="Category breakdown month" value={activeMonth} onChange={e => setMonth(e.target.value)}>
              {availableMonths.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <button type="button" className="ledger-secondary" onClick={openEditor}>Set category budgets</button>
        </div>
      </div>

      <ul className="ledger-category-bars">
        {rows.map(row => {
          const ratio = row.budgetCents ? Math.min(100, Math.round((row.spentCents / row.budgetCents) * 100)) : (totalSpent > 0 ? Math.round((row.spentCents / totalSpent) * 100) : 0);
          return (
            <li key={row.category} className="ledger-category-bar-item">
              <div className="ledger-category-bar-head">
                <strong>{row.label}</strong>
                <span>
                  {formatCurrency(row.spentCents / 100)}
                  {row.budgetCents !== null ? ` / ${formatCurrency(row.budgetCents / 100)}` : ''}
                  {row.overBudget && row.remainingCents !== null ? ` (${formatCurrency(Math.abs(row.remainingCents) / 100)} over)` : ''}
                </span>
              </div>
              <div className="ledger-category-track" role="progressbar" aria-label={row.label} aria-valuenow={ratio} aria-valuemin={0} aria-valuemax={100}>
                <div className={`ledger-category-fill${row.overBudget ? ' is-over' : ''}`} style={{ width: `${ratio}%` }} />
              </div>
            </li>
          );
        })}
      </ul>

      <AppDrawer
        open={editing}
        title="Monthly category budgets"
        subtitle="Leave 0 for categories without a monthly cap."
        onClose={() => setEditing(false)}
        onSubmit={saveBudgets}
        busy={busy}
        className="finance-page"
        footer={<DrawerActions onCancel={() => setEditing(false)} busy={busy} label="Save budgets" />}
      >
        <div className="ui-fields">
          {SPENDING_CATEGORIES.map(category => (
            <NumberInput
              key={category}
              id={`budget-${category}`}
              label={SPENDING_CATEGORY_LABELS[category]}
              value={draft[category]}
              prefix="RM"
              min={0}
              step={10}
              onChange={val => setDraft(prev => ({ ...prev, [category]: val }))}
            />
          ))}
        </div>
      </AppDrawer>
    </section>
  );
}
