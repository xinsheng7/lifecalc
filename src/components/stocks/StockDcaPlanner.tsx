import { useMemo } from 'react';
import { Scale } from 'lucide-react';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import {
  calculateDcaAllocation,
  type PositionQuote,
  type StockCurrency,
  type StockPortfolio,
  type StockPosition,
} from '@/src/state/stockPortfolio';
import { getMonthlyInvestment } from '@/src/utils/runwayCalculator';

interface StockDcaPlannerProps {
  currency: StockCurrency;
  positions: StockPosition[];
  quotes: Record<string, PositionQuote>;
  portfolio: StockPortfolio;
  onSavePortfolio: (update: (current: StockPortfolio) => StockPortfolio) => Promise<boolean>;
}

const fmtMoney = (v: number, currency: StockCurrency) =>
  `${currency === 'USD' ? 'US$' : 'RM'}${v.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function StockDcaPlanner({
  currency,
  positions,
  quotes,
  portfolio,
  onSavePortfolio,
}: StockDcaPlannerProps) {
  const [finance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const financeMonthlyMyr = getMonthlyInvestment(finance.runway);
  const suggestedFromFinance = currency === 'USD'
    ? Math.round((financeMonthlyMyr / Math.max(portfolio.referenceUsdMyr, 0.01)) * 100) / 100
    : financeMonthlyMyr;

  const targetWeights = useMemo(() => portfolio.targetWeights ?? {}, [portfolio.targetWeights]);
  const budget = portfolio.dcaBudget ?? (suggestedFromFinance > 0 ? suggestedFromFinance : (currency === 'USD' ? 250 : 1000));

  const dca = useMemo(
    () => calculateDcaAllocation({ positions, quotes, targetWeights, budget }),
    [positions, quotes, targetWeights, budget],
  );

  if (positions.length === 0) return null;

  const setWeight = (symbol: string, value: number) => {
    const clean = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
    void onSavePortfolio(current => ({
      ...current,
      targetWeights: {
        ...(current.targetWeights ?? {}),
        [symbol]: clean,
      },
    }));
  };

  const setEqualWeights = () => {
    const equal = Math.round((100 / positions.length) * 100) / 100;
    void onSavePortfolio(current => {
      const next = { ...(current.targetWeights ?? {}) };
      for (const pos of positions) next[pos.symbol] = equal;
      return { ...current, targetWeights: next };
    });
  };

  const setBudget = (nextBudget: number) => {
    const clean = Number.isFinite(nextBudget) && nextBudget >= 0 ? Math.round(nextBudget * 100) / 100 : 0;
    void onSavePortfolio(current => ({ ...current, dcaBudget: clean }));
  };

  const sumWeights = positions.reduce((sum, pos) => sum + (targetWeights[pos.symbol] ?? 0), 0);

  return (
    <details className="stock-dca-panel">
      <summary>
        <span className="stock-dca-summary-title">
          <Scale size={15} aria-hidden="true" />
          <span>DCA &amp; target allocation planner</span>
        </span>
        <span className="stock-dca-summary-meta">
          Budget {fmtMoney(budget, currency)}
          {sumWeights > 0 ? ` (${sumWeights.toFixed(0)}% targets set)` : ' (equal weight preview)'}
        </span>
      </summary>

      <div className="stock-dca-body">
        <div className="stock-dca-controls">
          <label className="stock-dca-budget-field">
            <span>New buy budget ({currency})</span>
            <input
              type="number"
              min="0"
              step="10"
              value={budget}
              onChange={e => setBudget(e.currentTarget.valueAsNumber)}
            />
          </label>
          <div className="stock-dca-quick-btns">
            {financeMonthlyMyr > 0 && (
              <button
                type="button"
                className="ui-button ui-secondary"
                onClick={() => setBudget(suggestedFromFinance)}
              >
                Use Finance monthly ({fmtMoney(suggestedFromFinance, currency)})
              </button>
            )}
            <button type="button" className="ui-button ui-secondary" onClick={setEqualWeights}>
              Equal weights
            </button>
          </div>
        </div>

        <p className="ui-description">
          Buy-only rebalancing directs your new deposit toward underweighted holdings without selling.
          {sumWeights > 0 && Math.abs(sumWeights - 100) > 0.5
            ? ` Target weights total ${sumWeights.toFixed(1)}% and are normalized proportionally.`
            : ''}
        </p>

        <div className="stock-dca-table-wrap">
          <table className="stock-holdings-table stock-dca-table">
            <thead>
              <tr>
                <th scope="col">Holding</th>
                <th scope="col">Current %</th>
                <th scope="col">Target %</th>
                <th scope="col">Suggested buy</th>
                <th scope="col">Post-buy %</th>
              </tr>
            </thead>
            <tbody>
              {dca.rows.map(row => (
                <tr key={row.symbol}>
                  <th scope="row">{row.symbol.split(':')[1] ?? row.symbol}</th>
                  <td>{row.currentWeightPct.toFixed(1)}%</td>
                  <td>
                    <input
                      type="number"
                      className="stock-dca-weight-input"
                      aria-label={`Target weight percent for ${row.symbol}`}
                      min="0"
                      max="100"
                      step="1"
                      placeholder={row.targetWeightPct.toFixed(0)}
                      value={targetWeights[row.symbol] ?? ''}
                      onChange={e => setWeight(row.symbol, e.currentTarget.value === '' ? 0 : e.currentTarget.valueAsNumber)}
                    />
                  </td>
                  <td>
                    <strong>{fmtMoney(row.suggestedBuy, currency)}</strong>
                    {row.estimatedShares !== null && row.suggestedBuy > 0 && (
                      <small className="stock-dca-shares">≈ {row.estimatedShares.toFixed(3)} sh</small>
                    )}
                  </td>
                  <td>{row.postBuyWeightPct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}
