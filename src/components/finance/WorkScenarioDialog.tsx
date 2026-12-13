import { useRef, useState } from 'react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import { SelectInput } from '@/src/components/common/SelectInput';
import { validateWorkScenario } from '@/src/utils/workScenario';
import type { WorkScenarioChange, WorkScenarioSettings } from '@/src/utils/workScenario';

interface Props {
  initial: WorkScenarioSettings;
  defaults: WorkScenarioSettings;
  followsSaved: boolean;
  firstMonth: string;
  lastMonth: string;
  onApply: (settings: WorkScenarioSettings | null) => void;
  onClose: () => void;
  onEditBudget?: () => void;
}

const monthOptions = Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: new Date(Date.UTC(2000, index, 1)).toLocaleDateString('en-MY', { month: 'long', timeZone: 'UTC' }) }));
const kindOptions = [{ value: 'salary', label: 'Change salary' }, { value: 'stop-work', label: 'Stop working' }, { value: 'resume-work', label: 'Resume working' }, { value: 'bonus', label: 'Change bonus months' }];

export function WorkScenarioDialog({ initial, defaults, followsSaved, firstMonth, lastMonth, onApply, onClose, onEditBudget }: Props) {
  const [draft, setDraft] = useState(() => structuredClone(initial));
  const [useSaved, setUseSaved] = useState(followsSaved);
  const [error, setError] = useState('');
  const errorNode = useRef<HTMLParagraphElement>(null);
  const changesNode = useRef<HTMLDivElement>(null);
  const update = (patch: Partial<WorkScenarioSettings>) => { setDraft(current => ({ ...current, ...patch })); setUseSaved(false); setError(''); };
  const changeAt = (index: number, change: WorkScenarioChange) => update({ changes: draft.changes.map((item, itemIndex) => itemIndex === index ? change : item) });
  const apply = (form: HTMLFormElement) => {
    const message = form.querySelector('[aria-invalid=true]') ? 'Correct the highlighted numeric fields before applying the scenario.' : validateWorkScenario(draft, firstMonth, lastMonth);
    if (message) { setError(message); requestAnimationFrame(() => errorNode.current?.focus()); return; }
    onApply(useSaved ? null : structuredClone(draft));
    onClose();
  };

  return <AppDrawer open title="Work scenario settings" subtitle="Simulation only · Your saved Finance records stay unchanged" className="finance-page working-scenario-dialog" onClose={onClose} onSubmit={event => { event.preventDefault(); apply(event.currentTarget); }} footer={<DrawerActions onCancel={onClose} label="Apply scenario" />}>
    <div className="scenario-intro"><p>Set the starting assumptions, then add dated changes to simulate a career break, a new job, or a different bonus.</p><button type="button" className="ui-button ui-secondary" onClick={() => { setDraft(structuredClone(defaults)); setUseSaved(true); setError(''); }}>Use saved values</button></div>
    {error && <p ref={errorNode} role="alert" tabIndex={-1} className="working-projection-warning">{error}</p>}
    <fieldset className="scenario-section"><legend>Employment & pay</legend>
      <div className="scenario-fields">
        <SelectInput id="scenario-employment" label="Starting employment status" value={draft.employment} onChange={employment => update({ employment: employment as WorkScenarioSettings['employment'] })} options={[{ value: 'employed', label: 'Employed' }, { value: 'not-working', label: 'Not working' }]} />
        <NumberInput id="scenario-salary" label="Monthly take-home salary" value={draft.monthlySalary} onChange={monthlySalary => update({ monthlySalary })} prefix="RM" step={0.01} hint="Paid only in employed months. Enter income after deductions." />
        <NumberInput id="scenario-raise" label="Annual salary adjustment" value={draft.annualRaisePercent} onChange={annualRaisePercent => update({ annualRaisePercent })} suffix="%" min={-100} step={0.01} hint="−100% to 100%; applied after each 12 months at a salary." />
        <NumberInput id="scenario-bonus" label="Annual bonus months" value={draft.bonusMonths} onChange={bonusMonths => update({ bonusMonths })} suffix="months" step={0.01} hint="0–24 × the salary in the payout month; e.g. 2 means two months of pay." />
        <SelectInput id="scenario-bonus-month" label="Bonus payout month" value={String(draft.bonusMonth)} onChange={month => update({ bonusMonth: Number(month) })} options={monthOptions} />
      </div>
      <p className="ui-description">Bonuses use a take-home salary equivalent, not a payroll tax calculation. No salary or bonus is paid while not working. A new salary or return to work restarts the 12-month raise clock.</p>
    </fieldset>
    <details className="scenario-budget"><summary>Spending & investment assumptions</summary><div className="scenario-fields">
      <NumberInput id="scenario-expenses" label="Monthly living expenses" value={draft.monthlyBaseExpenses} onChange={monthlyBaseExpenses => update({ monthlyBaseExpenses })} prefix="RM" step={0.01} />
      <NumberInput id="scenario-household" label="Monthly household contribution" value={draft.monthlyHouseholdContribution} onChange={monthlyHouseholdContribution => update({ monthlyHouseholdContribution })} prefix="RM" step={0.01} />
      <NumberInput id="scenario-investment" label="Monthly investment transfer" value={draft.monthlyInvestment} onChange={monthlyInvestment => update({ monthlyInvestment })} prefix="RM" step={0.01} />
      <label className="scenario-checkbox"><input type="checkbox" checked={draft.includeSubscriptions} onChange={event => update({ includeSubscriptions: event.currentTarget.checked })} /><span>Include saved subscriptions</span></label>
    </div><p className="ui-description">Saved installments and dated purchases remain included. Living costs and investment transfers continue during career breaks; adjust these assumptions if needed.</p></details>
    <section className="scenario-section" aria-labelledby="scenario-changes-title">
      <div className="scenario-changes-heading"><h3 id="scenario-changes-title">Scheduled changes</h3><button type="button" className="ui-button ui-secondary" disabled={draft.changes.length >= 50} onClick={() => {
        update({ changes: [...draft.changes, { id: crypto.randomUUID(), kind: 'salary', month: firstMonth, value: draft.monthlySalary }] });
        requestAnimationFrame(() => changesNode.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }));
      }}>Add change</button></div>
      <p className="ui-description">Changes take effect at the start of the selected month. Add Stop working and Resume working in different months to model a break. Salary and bonus changes remain in effect until changed again.</p>
      <div ref={changesNode}>{draft.changes.map((change, index) => <fieldset className="scenario-change-row" key={change.id}>
        <legend>Change {index + 1}</legend>
        <div className="scenario-change-heading"><span>Change {index + 1}</span><button type="button" className="ui-button ui-ghost" aria-label={`Remove change ${index + 1}`} onClick={() => update({ changes: draft.changes.filter(item => item.id !== change.id) })}>Remove</button></div>
        <div className="scenario-change-fields">
          <SelectInput id={`scenario-kind-${change.id}`} label="Change type" value={change.kind} onChange={value => {
            const kind = value as WorkScenarioChange['kind'];
            changeAt(index, kind === 'salary' || kind === 'bonus' ? { id: change.id, month: change.month, kind, value: kind === 'salary' ? draft.monthlySalary : draft.bonusMonths } : { id: change.id, month: change.month, kind });
          }} options={kindOptions} />
          <label className="input-group"><span className="input-label">Effective month</span><input type="month" required min={firstMonth} max={lastMonth} value={change.month} onChange={event => changeAt(index, { ...change, month: event.currentTarget.value })} /></label>
          {(change.kind === 'salary' || change.kind === 'bonus') && <NumberInput id={`scenario-value-${change.id}`} label={change.kind === 'salary' ? 'New monthly salary' : 'New bonus months'} value={change.value} onChange={value => changeAt(index, { ...change, value })} prefix={change.kind === 'salary' ? 'RM' : undefined} suffix={change.kind === 'bonus' ? 'months' : undefined} step={0.01} />}
        </div>
      </fieldset>)}</div>
      {!draft.changes.length && <p className="ui-empty-state">No scheduled changes. Starting assumptions apply throughout the forecast.</p>}
    </section>
    <details className="scenario-source"><summary>Saved Finance source values</summary><p className="ui-description">Use saved values clears this simulation’s overrides and follows your saved salary and budget. Editing those source records is a separate action.</p>{onEditBudget && <button type="button" className="ui-button ui-secondary" onClick={() => { onClose(); onEditBudget(); }}>Edit saved salary & budget</button>}</details>
  </AppDrawer>;
}
