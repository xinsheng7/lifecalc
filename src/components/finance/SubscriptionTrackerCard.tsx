import { WorkflowButton } from '@/src/components/finance/FinanceWorkflowContext';
import { SubscriptionManager } from './SubscriptionManager';
import { useEffect, useState } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PaymentChoices } from './PaymentChoices';
import { TextInput } from '@/src/components/common/TextInput';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type {
  SubscriptionCalculation,
  SubscriptionItem,
} from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import { SUBSCRIPTION_CATEGORIES, SUBSCRIPTION_PRESETS } from '@/src/utils/subscriptionCalculator';

interface SubscriptionTrackerCardProps {
  subscriptions: SubscriptionItem[];
  calculation: SubscriptionCalculation;
  weightedYield: number;
  hourlyTimeValue: number;
  onChange: (update: LocalStorageUpdate<SubscriptionItem[]>) => void | Promise<unknown>;
  includeInExpenses?: boolean;
  compact?: boolean;
}

function createSubId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `sub-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function SubscriptionTrackerCard(props: SubscriptionTrackerCardProps) {
  return props.compact ? <SubscriptionManager {...props} /> : <FullSubscriptionTrackerCard {...props} />;
}

function FullSubscriptionTrackerCard({
  subscriptions,
  calculation,
  weightedYield,
  hourlyTimeValue,
  onChange,
  compact = false,
}: SubscriptionTrackerCardProps) {
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [removedItem, setRemovedItem] = useState<{ item: SubscriptionItem; index: number } | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const addPreset = (preset: Omit<SubscriptionItem, 'id'>) => {
    const id = createSubId();
    onChange((currentSubscriptions) => [
      ...currentSubscriptions,
      {
        ...preset,
        id,
      },
    ]);
  };

  const addCustomSubscription = () => {
    const id = createSubId();
    if (compact) setExpandedIds(current => new Set([...current, id]));
    onChange((currentSubscriptions) => [
      ...currentSubscriptions,
      {
        id,
        name: `New Subscription ${currentSubscriptions.length + 1}`,
        amount: 50,
        billingCycle: 'monthly',
        category: 'entertainment',
        isActive: true,
      },
    ]);
  };

  const updateItem = (id: string, updates: Partial<SubscriptionItem>) => {
    onChange((currentSubscriptions) => currentSubscriptions.map(
      (item) => (item.id === id ? { ...item, ...updates } : item),
    ));
  };

  const removeItem = (id: string) => {
    const index = subscriptions.findIndex((item) => item.id === id);
    if (index < 0) return;
    setRemovedItem({ item: subscriptions[index], index });
    onChange((currentSubscriptions) => currentSubscriptions.filter((item) => item.id !== id));
  };

  useEffect(() => {
    if (!removedItem) return;
    const timeout = window.setTimeout(() => setRemovedItem(null), 8_000);
    return () => window.clearTimeout(timeout);
  }, [removedItem]);

  const undoRemoveItem = () => {
    if (!removedItem) return;
    onChange((currentSubscriptions) => {
      if (currentSubscriptions.some((item) => item.id === removedItem.item.id)) return currentSubscriptions;
      const nextSubscriptions = [...currentSubscriptions];
      nextSubscriptions.splice(Math.min(removedItem.index, nextSubscriptions.length), 0, removedItem.item);
      return nextSubscriptions;
    });
    setRemovedItem(null);
  };

  const filteredSubscriptions = filterCategory === 'all'
    ? subscriptions
    : subscriptions.filter((s) => s.category === filterCategory);

  return (
    <section className="card subscription-tracker-card" aria-labelledby="subscriptions-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Silent leaks & commitments</p>
          <h2 id="subscriptions-title">Recurring subscriptions & bills</h2>
        </div>
        <div className="subscription-header-summary">
          <span>{calculation.activeCount} active commitments</span>
          <strong>{formatCurrency(calculation.monthlyTotal)}<small>/month</small></strong>
        </div>
      </div>

      {/* Synergistic Insights Banner */}
      <div className="subscription-insights-grid">
        <div className="sub-insight-box">
          <div className="sub-insight-icon">🌴</div>
          <div>
            <span>Capital to Self-Fund</span>
            <strong>{formatCurrency(calculation.capitalRequiredToFund)}</strong>
            <small>Needed in a {weightedYield.toFixed(2)}% cash account to pay these bills via yield forever</small>
          </div>
        </div>

        <div className="sub-insight-box">
          <div className="sub-insight-icon">⏳</div>
          <div>
            <span>Work Time Required</span>
            <strong>{calculation.workHoursPerMonth.toFixed(1)} hrs / mo</strong>
            <small>At RM{hourlyTimeValue.toFixed(0)}/hr benchmark to cover monthly commitments</small>
          </div>
        </div>

        <div className="sub-insight-box">
          <div className="sub-insight-icon">📅</div>
          <div>
            <span>Annual Total Cost</span>
            <strong>{formatCurrency(calculation.annualTotal)} / yr</strong>
            <small>Total yearly drain on your cash flow</small>
          </div>
        </div>
      </div>

      {/* Preset Quick-Add Row */}
      <div className="sub-presets-bar">
        <span className="sub-presets-label">Quick add Malaysian popular presets:</span>
        <div className="sub-presets-row">
          {SUBSCRIPTION_PRESETS.map((preset, idx) => (
            <button
              key={idx}
              type="button"
              className="preset-chip"
              onClick={() => addPreset(preset)}
              title={`${preset.name} - RM${preset.amount}/${preset.billingCycle === 'annual' ? 'yr' : 'mo'}`}
            >
              + {preset.name.split('(')[0].trim()}
            </button>
          ))}
        </div>
      </div>

      {/* Category filter pills */}
      <div className="sub-filter-row">
        <button
          type="button"
          className={filterCategory === 'all' ? 'filter-pill filter-pill-active' : 'filter-pill'}
          onClick={() => setFilterCategory('all')}
        >
          All ({subscriptions.length})
        </button>
        {SUBSCRIPTION_CATEGORIES.map((cat) => {
          const count = subscriptions.filter((s) => s.category === cat.id).length;
          if (count === 0 && filterCategory !== cat.id) return null;
          return (
            <button
              key={cat.id}
              type="button"
              className={filterCategory === cat.id ? 'filter-pill filter-pill-active' : 'filter-pill'}
              onClick={() => setFilterCategory(cat.id)}
            >
              {cat.icon} {cat.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Subscriptions List */}
      <div className="subscriptions-list" role="list">
        {filteredSubscriptions.map((item) => {
          const monthlyAmount = item.billingCycle === 'annual' ? item.amount / 12 : item.amount;
          return (
            <article
              key={item.id}
              className={`subscription-item-row ${!item.isActive ? 'is-paused' : ''}${compact ? ' subscription-item-compact' : ''}`}
              role="listitem"
            >
              {compact && <button type="button" className="subscription-compact-summary" aria-expanded={expandedIds.has(item.id)} aria-controls={`subscription-editor-${item.id}`} onClick={() => setExpandedIds(current => { const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })}><span><strong>{item.name || 'Unnamed subscription'}</strong><small>{item.isActive ? 'Active' : 'Paused'} · {item.billingCycle === 'annual' ? 'Annual' : 'Monthly'}</small></span><span><strong>{formatCurrency(monthlyAmount)}/mo</strong><small>{expandedIds.has(item.id) ? 'Close details' : 'Edit details'}</small></span></button>}
<WorkflowButton request={{kind:'subscription',sourceId:item.id}}>Record payment</WorkflowButton>
              <div id={compact ? `subscription-editor-${item.id}` : undefined} className="subscription-compact-editor" hidden={compact && !expandedIds.has(item.id)}>
              <div className="sub-toggle-cell">
                <button
                  type="button"
                  className={item.isActive ? 'toggle-active-btn is-active' : 'toggle-active-btn'}
                  onClick={() => updateItem(item.id, { isActive: !item.isActive })}
                  title={item.isActive ? 'Pause subscription' : 'Activate subscription'}
                  aria-pressed={item.isActive}
                >
                  {item.isActive ? 'Active' : 'Paused'}
                </button>
              </div>

              <div className="sub-fields-grid payment-editor">
                <TextInput
                  id={`sub-name-${item.id}`}
                  label="Subscription / Bill Name"
                  value={item.name}
                  onChange={(name) => updateItem(item.id, { name })}
                  placeholder="e.g. Netflix, Unifi, Gym"
                />

                <NumberInput
                  id={`sub-amount-${item.id}`}
                  label={item.billingCycle === 'annual' ? 'Annual Amount' : 'Monthly Amount'}
                  value={item.amount}
                  onChange={(amount) => updateItem(item.id, { amount })}
                  prefix="RM"
                  step={5}
                  hint={item.billingCycle === 'annual' ? `≈ ${formatCurrency(monthlyAmount)} / month` : undefined}
                />

                <PaymentChoices
                  label="Cycle"
                  value={item.billingCycle}
                  onChange={(billingCycle) => updateItem(item.id, { billingCycle })}
                  options={[
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'annual', label: 'Annual / Yearly' },
                  ]}
                />

                <div className="payment-editor-wide"><PaymentChoices
                  label="Category"
                  value={item.category}
                  onChange={(category) => updateItem(item.id, { category })}
                  options={SUBSCRIPTION_CATEGORIES.map((cat) => ({
                    value: cat.id,
                    label: `${cat.icon} ${cat.label}`,
                  }))}
                /></div>

                {item.billingCycle === 'annual' ? (
                  <div className="input-group">
                    <label className="input-label" htmlFor={`sub-renewal-${item.id}`}>Next Renewal Date</label>
                    <input
                      id={`sub-renewal-${item.id}`}
                      type="date"
                      className="date-input"
                      value={item.renewalDate || ''}
                      onChange={(e) => updateItem(item.id, { renewalDate: e.target.value || null })}
                    />
                  </div>
                ) : null}
              </div>

              <div className="sub-actions-cell">
                <button
                  type="button"
                  className="sub-delete-btn"
                  onClick={() => removeItem(item.id)}
                  title="Remove subscription"
                  aria-label={`Remove ${item.name}`}
                >
                  ✕
                </button>
              </div>
              </div>
            </article>
          );
        })}
      </div>

      <div className="sub-footer-actions">
        <button type="button" className="btn-add-secondary" onClick={addCustomSubscription}>
          + Add custom subscription / bill
        </button>
      </div>
      {removedItem ? (
        <UndoNotice
          message={`Removed ${removedItem.item.name || 'subscription'}.`}
          onUndo={undoRemoveItem}
          onDismiss={() => setRemovedItem(null)}
        />
      ) : null}
    </section>
  );
}


