import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CheckSquare, Plus, Receipt, Trash2 } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import type {
  CurrencyCode,
  TravelActualExpense,
  TravelBudgetState,
  TravelChecklistCategory,
  TravelChecklistItem,
  TravelExpenseCategory,
  TripBudgetCalculation,
} from '@/src/types/travel';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import {
  calculateTripActualComparison,
  DOMESTIC_CHECKLIST_TEMPLATE,
  instantiateChecklistTemplate,
  INTERNATIONAL_CHECKLIST_TEMPLATE,
  TRAVEL_CHECKLIST_CATEGORY_LABELS,
  TRAVEL_EXPENSE_CATEGORY_LABELS,
} from '@/src/utils/travelPlanner';

interface TripTrackerPanelProps {
  budget: TravelBudgetState;
  calculation: TripBudgetCalculation;
  checklist: TravelChecklistItem[];
  actualExpenses: TravelActualExpense[];
  onChangeChecklist: (next: TravelChecklistItem[]) => void;
  onChangeActualExpenses: (next: TravelActualExpense[]) => void;
}

interface ExpenseDraft {
  date: string;
  category: TravelExpenseCategory;
  title: string;
  amount: number;
  currency: CurrencyCode;
  note: string;
}

export function TripTrackerPanel({
  budget,
  calculation,
  checklist,
  actualExpenses,
  onChangeChecklist,
  onChangeActualExpenses,
}: TripTrackerPanelProps) {
  const [newItemLabel, setNewItemLabel] = useState('');
  const [newItemCat, setNewItemCat] = useState<TravelChecklistCategory>('documents');
  const [expenseDrawerOpen, setExpenseDrawerOpen] = useState(false);
  const [expenseError, setExpenseError] = useState('');
  const [expenseDraft, setExpenseDraft] = useState<ExpenseDraft>(() => ({
    date: budget.startDate || getLocalDateIso(),
    category: 'food',
    title: '',
    amount: 0,
    currency: budget.currencyCode,
    note: '',
  }));

  const comparison = useMemo(
    () => calculateTripActualComparison(calculation, actualExpenses),
    [calculation, actualExpenses],
  );

  const doneCount = checklist.filter(i => i.done).length;
  const readinessPct = checklist.length > 0 ? Math.round((doneCount / checklist.length) * 100) : 0;

  const handleAddChecklistItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = newItemLabel.trim();
    if (!label) return;
    const item: TravelChecklistItem = {
      id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `chk-${Date.now()}`,
      label: label.slice(0, 140),
      category: newItemCat,
      done: false,
    };
    onChangeChecklist([...checklist, item]);
    setNewItemLabel('');
  };

  const loadTemplate = (kind: 'international' | 'domestic') => {
    const template = kind === 'international'
      ? INTERNATIONAL_CHECKLIST_TEMPLATE
      : DOMESTIC_CHECKLIST_TEMPLATE;
    const existingLabels = new Set(checklist.map(i => i.label.toLowerCase()));
    const fresh = instantiateChecklistTemplate(template).filter(i => !existingLabels.has(i.label.toLowerCase()));
    if (fresh.length === 0) return;
    onChangeChecklist([...checklist, ...fresh]);
  };

  const openExpenseDrawer = () => {
    setExpenseError('');
    setExpenseDraft({
      date: budget.startDate || getLocalDateIso(),
      category: 'food',
      title: '',
      amount: 0,
      currency: budget.currencyCode,
      note: '',
    });
    setExpenseDrawerOpen(true);
  };

  const handleSaveExpense = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!expenseDraft.title.trim()) {
      setExpenseError('Enter a short description for this expense.');
      return;
    }
    if (!Number.isFinite(expenseDraft.amount) || expenseDraft.amount <= 0) {
      setExpenseError('Enter a positive expense amount.');
      return;
    }
    const rate = expenseDraft.currency === 'MYR'
      ? 1
      : (expenseDraft.currency === budget.currencyCode && budget.exchangeRateToMyr > 0 ? budget.exchangeRateToMyr : 1);
    const amountMyr = Math.round(expenseDraft.amount * rate * 100) / 100;
    const created: TravelActualExpense = {
      id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `exp-${Date.now()}`,
      date: expenseDraft.date,
      category: expenseDraft.category,
      title: expenseDraft.title.trim().slice(0, 140),
      amount: Math.round(expenseDraft.amount * 100) / 100,
      currency: expenseDraft.currency,
      amountMyr,
      ...(expenseDraft.note.trim() ? { note: expenseDraft.note.trim().slice(0, 200) } : {}),
    };
    onChangeActualExpenses([created, ...actualExpenses]);
    setExpenseDrawerOpen(false);
  };

  return (
    <div className="travel-tracker-grid">
      <section className="travel-tracker-card" aria-labelledby="travel-checklist-title">
        <div className="card-header">
          <div>
            <p className="eyebrow">Pre-trip preparation</p>
            <h2 id="travel-checklist-title">Checklist and packing readiness</h2>
          </div>
          <span className="travel-readiness-pill">
            <CheckSquare size={14} aria-hidden="true" />
            <span>{doneCount} of {checklist.length} ready ({readinessPct}%)</span>
          </span>
        </div>

        <div
          className="travel-tracker-bar"
          role="progressbar"
          aria-label="Checklist completion"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={readinessPct}
        >
          <span className="travel-tracker-bar-fill" style={{ width: `${readinessPct}%` }} />
        </div>

        <div className="travel-template-actions">
          <button type="button" className="ui-button ui-secondary" onClick={() => loadTemplate('international')}>
            + International starter list
          </button>
          <button type="button" className="ui-button ui-secondary" onClick={() => loadTemplate('domestic')}>
            + Domestic starter list
          </button>
        </div>

        <form className="travel-checklist-form" onSubmit={handleAddChecklistItem}>
          <input
            type="text"
            aria-label="New checklist item"
            placeholder="Add task or packing item"
            maxLength={140}
            value={newItemLabel}
            onChange={e => setNewItemLabel(e.currentTarget.value)}
          />
          <select
            aria-label="Checklist category"
            value={newItemCat}
            onChange={e => setNewItemCat(e.currentTarget.value as TravelChecklistCategory)}
          >
            {(Object.entries(TRAVEL_CHECKLIST_CATEGORY_LABELS) as Array<[TravelChecklistCategory, string]>).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
          <button type="submit" className="ui-button ui-primary">
            <Plus size={15} aria-hidden="true" />
            <span>Add</span>
          </button>
        </form>

        {checklist.length > 0 ? (
          <ul className="travel-checklist-list">
            {[...checklist]
              .sort((a, b) => Number(a.done) - Number(b.done))
              .map(item => (
                <li key={item.id} className={`travel-checklist-row${item.done ? ' is-done' : ''}`}>
                  <label>
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() =>
                        onChangeChecklist(
                          checklist.map(entry => (entry.id === item.id ? { ...entry, done: !entry.done } : entry)),
                        )
                      }
                    />
                    <span>{item.label}</span>
                  </label>
                  <div className="travel-checklist-row-end">
                    <span className="travel-cat-pill">{TRAVEL_CHECKLIST_CATEGORY_LABELS[item.category]}</span>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Remove checklist item ${item.label}`}
                      onClick={() => onChangeChecklist(checklist.filter(entry => entry.id !== item.id))}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
          </ul>
        ) : (
          <p className="ui-empty-state">
            No checklist items yet. Load a starter template above or add your own trip tasks.
          </p>
        )}
      </section>

      <section className="travel-tracker-card" aria-labelledby="travel-actuals-title">
        <div className="card-header">
          <div>
            <p className="eyebrow">Actual vs estimated spend</p>
            <h2 id="travel-actuals-title">Real trip expenses</h2>
          </div>
          <button type="button" className="ui-button ui-primary" onClick={openExpenseDrawer}>
            <Receipt size={15} aria-hidden="true" />
            <span>Log actual spend</span>
          </button>
        </div>

        <dl className="travel-actuals-kpis">
          <div>
            <dt>Actual logged</dt>
            <dd>{formatCurrency(comparison.totalActualMyr)}</dd>
            <small>{comparison.entryCount} {comparison.entryCount === 1 ? 'expense' : 'expenses'} recorded</small>
          </div>
          <div>
            <dt>Budget estimate</dt>
            <dd>{formatCurrency(comparison.totalEstimatedMyr)}</dd>
            <small>Includes {budget.expenses.contingencyPercent}% buffer</small>
          </div>
          <div>
            <dt>{comparison.remainingMyr >= 0 ? 'Remaining budget' : 'Over budget by'}</dt>
            <dd className={comparison.remainingMyr < 0 ? 'travel-over-budget' : 'travel-under-budget'}>
              {formatCurrency(Math.abs(comparison.remainingMyr))}
            </dd>
            <small>{comparison.percentSpent}% of estimate spent</small>
          </div>
        </dl>

        <div className="travel-variance-list">
          {comparison.categories.map(cat => {
            const over = cat.varianceMyr < 0;
            const fillPct = Math.min(100, cat.utilizationPercent);
            return (
              <div key={cat.category} className="travel-variance-row">
                <div className="travel-variance-head">
                  <span>{cat.label}</span>
                  <span>
                    <strong>{formatCurrency(cat.actualMyr)}</strong> of {formatCurrency(cat.estimatedMyr)}
                  </span>
                </div>
                <div className="travel-tracker-bar">
                  <span
                    className={`travel-tracker-bar-fill${over ? ' is-over' : ''}`}
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {actualExpenses.length > 0 ? (
          <ul className="travel-actual-list">
            {[...actualExpenses]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map(exp => (
                <li key={exp.id} className="travel-actual-row">
                  <div>
                    <strong>{exp.title}</strong>
                    <small>
                      {TRAVEL_EXPENSE_CATEGORY_LABELS[exp.category]} ({exp.date})
                      {exp.currency !== 'MYR' ? `, ${exp.currency} ${exp.amount.toLocaleString()}` : ''}
                      {exp.note ? `, ${exp.note}` : ''}
                    </small>
                  </div>
                  <div className="travel-checklist-row-end">
                    <strong>{formatCurrency(exp.amountMyr)}</strong>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Delete expense ${exp.title}`}
                      onClick={() => onChangeActualExpenses(actualExpenses.filter(e => e.id !== exp.id))}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
          </ul>
        ) : (
          <p className="ui-empty-state">
            No actual expenses logged yet. Log flights, hotel bookings, or daily spending during your trip to track real costs against your budget estimate.
          </p>
        )}
      </section>

      <AppDrawer
        open={expenseDrawerOpen}
        title="Log actual trip expense"
        subtitle={`Saved to "${budget.destinationName || 'Current trip'}"`}
        onClose={() => setExpenseDrawerOpen(false)}
        onSubmit={handleSaveExpense}
        footer={<DrawerActions onCancel={() => setExpenseDrawerOpen(false)} label="Add expense" />}
      >
        <div className="ui-fields">
          {expenseError && <p className="input-error" role="alert">{expenseError}</p>}
          <label htmlFor="actual-exp-cat">
            Category
            <select
              id="actual-exp-cat"
              value={expenseDraft.category}
              onChange={e => { const category = e.currentTarget.value as TravelExpenseCategory; setExpenseDraft(c => ({ ...c, category })); }}
            >
              {(Object.entries(TRAVEL_EXPENSE_CATEGORY_LABELS) as Array<[TravelExpenseCategory, string]>).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <label htmlFor="actual-exp-title">
            Description
            <input
              id="actual-exp-title"
              type="text"
              required
              maxLength={140}
              placeholder="e.g. AirAsia KUL-KIX return, ramen dinner"
              value={expenseDraft.title}
              onChange={e => { const title = e.currentTarget.value; setExpenseDraft(c => ({ ...c, title })); }}
            />
          </label>
          <label htmlFor="actual-exp-currency">
            Currency paid
            <select
              id="actual-exp-currency"
              value={expenseDraft.currency}
              onChange={e => { const currency = e.currentTarget.value as CurrencyCode; setExpenseDraft(c => ({ ...c, currency })); }}
            >
              <option value="MYR">MYR (RM)</option>
              {budget.currencyCode !== 'MYR' && (
                <option value={budget.currencyCode}>
                  {budget.currencyCode} (converted at {budget.exchangeRateToMyr})
                </option>
              )}
            </select>
          </label>
          <NumberInput
            id="actual-exp-amount"
            label={`Amount (${expenseDraft.currency})`}
            value={expenseDraft.amount}
            min={0}
            step={10}
            onChange={amount => setExpenseDraft(c => ({ ...c, amount }))}
          />
          <label htmlFor="actual-exp-date">
            Date
            <input
              id="actual-exp-date"
              type="date"
              required
              value={expenseDraft.date}
              onChange={e => { const date = e.currentTarget.value; setExpenseDraft(c => ({ ...c, date })); }}
            />
          </label>
          <label htmlFor="actual-exp-note">
            Note (optional)
            <input
              id="actual-exp-note"
              type="text"
              maxLength={200}
              placeholder="e.g. Paid by Wise card"
              value={expenseDraft.note}
              onChange={e => { const note = e.currentTarget.value; setExpenseDraft(c => ({ ...c, note })); }}
            />
          </label>
        </div>
      </AppDrawer>
    </div>
  );
}
