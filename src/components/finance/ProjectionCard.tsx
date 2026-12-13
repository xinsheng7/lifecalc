import { useState } from 'react';
import type { CashHolding, FinanceState, ProjectionPeriod } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import type { ListItem } from '@/src/state/lists';
import { WorkingAssetsProjection, WORKING_HORIZONS } from './WorkingAssetsProjection';
import { ProjectionChart } from './ProjectionChart';
import type { WorkScenarioSettings } from '@/src/utils/workScenario';
import { ProjectionPeriodLabel } from './ProjectionPeriodLabel';
import { formatCurrency } from '@/src/utils/formatters';
import { calculatePortfolioBalance, calculatePortfolioFutureValue, getProjectionPeriod, PROJECTION_PERIODS } from '@/src/utils/yieldCalculator';

interface ProjectionCardProps {
  holdings: CashHolding[];
  period: ProjectionPeriod;
  onPeriodChange: (period: ProjectionPeriod) => void;
  finance?: FinanceState;
  goals?: GoalsState;
  items?: ListItem[];
  onEditBudget?: () => void;
}

export function ProjectionCard({ holdings, period, onPeriodChange, finance, goals, items = [], onEditBudget }: ProjectionCardProps) {
  const [working, setWorking] = useState(false);
  const [scenarioSettings, setScenarioSettings] = useState<WorkScenarioSettings | null>(null);
  const selectedPeriod = getProjectionPeriod(period);
  const balance = calculatePortfolioBalance(holdings);
  const futureValue = calculatePortfolioFutureValue(holdings, selectedPeriod.days, selectedPeriod.months);
  const interestEarned = futureValue - balance;
  const values = Array.from({ length: 25 }, (_, index) => calculatePortfolioFutureValue(holdings, selectedPeriod.days * index / 24, selectedPeriod.months * index / 24));
  const middleLabel = selectedPeriod.months >= 24 ? `${selectedPeriod.months / 24} years` : selectedPeriod.months === 1 ? '15 days' : `${selectedPeriod.months / 2} months`;


  return (
    <section className="projection-card" aria-labelledby="projection-title">
      <div className="card-heading-row">
        <div><h2 id="projection-title">Growth projection</h2></div>
        <p>{working ? 'Explore your future income, spending and asset growth.' : 'Flexible cash compounds daily; FDs stop at maturity; stocks stay at their entered market value'}</p>
      </div>

      {finance && goals && <div className="projection-modes" role="group" aria-label="Projection mode">
        <button type="button" aria-pressed={!working} onClick={() => setWorking(false)}>Assets only</button>
        <button type="button" aria-pressed={working} onClick={() => {
          setWorking(true);
          if (!WORKING_HORIZONS.some(years => years * 12 === selectedPeriod.months)) onPeriodChange('10years');
        }}>Keep working</button>
      </div>}
      {working && finance && goals ? <WorkingAssetsProjection finance={finance} goals={goals} items={items} selectedHoldings={holdings} period={period} onPeriodChange={onPeriodChange} onEditBudget={onEditBudget} settings={scenarioSettings} onSettingsChange={setScenarioSettings} /> : <>
      <div className="period-selector" role="group" aria-label="Projection period">
        {PROJECTION_PERIODS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={option.value === period ? 'period-button period-button-active' : 'period-button'}
            aria-pressed={option.value === period}
            onClick={() => onPeriodChange(option.value)}
          >
            <ProjectionPeriodLabel shortLabel={option.shortLabel} months={option.months} />
          </button>
        ))}
      </div>

      <div className="projection-result">
        <div><span>Starting balance</span><strong>{formatCurrency(balance)}</strong></div>
        <div className="projection-arrow" aria-hidden="true">→</div>
        <div><span>After {selectedPeriod.label}</span><strong>{formatCurrency(futureValue)}</strong></div>
      </div>
      <div className="interest-earned"><span>Interest earned by then</span><strong>+ {formatCurrency(interestEarned)}</strong></div>
      <ProjectionChart values={values} title={`Projected balance over ${selectedPeriod.label}`} description={`From ${formatCurrency(balance)} today to ${formatCurrency(futureValue)}. Fixed deposit interest stops at actual maturity; stocks remain unchanged.`} middleLabel={middleLabel} endLabel={selectedPeriod.label} caption={<><span>Today · {formatCurrency(balance)}</span><span>{selectedPeriod.label} · {formatCurrency(futureValue)}</span></>} />
      <details className="finance-assumptions"><summary>Projection assumptions</summary>
        <p>Flexible cash compounds daily at the entered rate. Dated FDs earn simple interest only for the remaining portion of their actual placement-to-maturity term, with no renewal or interest after maturity. The forecast adds future accrual to entered principal; previously accrued FD interest is excluded. The full maturity payout remains in each account’s details.</p>
        <p>FDs without placement dates use today as their start and the selected whole-month period. Stocks stay at their entered market value. Included EPF uses its entered dividend assumption as a daily-compounded estimate; actual dividends may differ. No contributions, withdrawals, fees or rate changes are assumed.</p>
      </details>
      </>}
    </section>
  );
}
