import { useEffect, useId, useRef, useState } from 'react';
import type { GoalPlanResult } from '@/src/types/goals';
import { formatCurrency } from '@/src/utils/formatters';

const dateFormatter = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export function formatGoalDate(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) ? dateFormatter.format(value) : 'Choose a date';
}

export function GoalForecast({ plan, startingAmount, targetAmount, targetDate, today, usesLiquidCash = false }: {
  plan: GoalPlanResult; startingAmount: number; targetAmount: number; targetDate: string; today: string; usesLiquidCash?: boolean;
}) {
  const [selected, setSelected] = useState(0);
  const [chartWidth, setChartWidth] = useState(600);
  const chart = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!chart.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width;
      if (width) setChartWidth(width);
    });
    observer.observe(chart.current);
    return () => observer.disconnect();
  }, []);
  const id = useId();
  const points = [{ date: today, balance: startingAmount, startingBalance: startingAmount, contribution: 0 }, ...plan.timeline];
  const point = points[selected];
  const maximum = Math.max(1, targetAmount, ...points.map(item => item.balance)) * 1.12;
  const startTime = Date.parse(today);
  const duration = Date.parse(points[12].date) - startTime;
  const plotStart = 64;
  const plotEnd = Math.max(200, chartWidth) - 12;
  const x = (date: string) => plotStart + (Date.parse(date) - startTime) / duration * (plotEnd - plotStart);
  const y = (balance: number) => 196 - balance / maximum * 168;
  const targetX = x(targetDate);
  const targetInChart = Number.isFinite(targetX) && targetX >= plotStart && targetX <= plotEnd;
  const axisCurrency = new Intl.NumberFormat('en-MY', { notation: 'compact', maximumFractionDigits: 1 });
  return (
    <section className="goal-forecast-card" aria-labelledby={`${id}-title`}>
      <div className="goal-card-heading">
        <div><h2 id={`${id}-title`}>{usesLiquidCash ? "Cash coverage forecast" : "Your goal savings balance"}</h2></div>
        <span className="goal-badge">Monthly deposits</span>
      </div>
      <p className="goal-note">{formatGoalDate(today)} – {formatGoalDate(points[12].date)} · Starts with {usesLiquidCash ? 'Finance liquid cash, which is not reserved for this goal' : 'your allocated savings'}.</p>
      <div className="goal-line-chart" ref={chart}>
        <svg viewBox={`0 0 ${Math.max(200, chartWidth)} 236`} role="img" aria-labelledby={`${id}-chart-title ${id}-chart-description`}>
          <title id={`${id}-chart-title`}>Projected goal savings over twelve months</title>
          <desc id={`${id}-chart-description`}>Starting balance {formatCurrency(startingAmount)}. Balance after twelve deposits {formatCurrency(points[12].balance)}. Target {formatCurrency(targetAmount)}{targetDate ? ` on ${formatGoalDate(targetDate)}` : ', with no target date'}. Use the month selector or monthly details for exact calculated values.</desc>
          {[0, maximum / 2, maximum].map(value => <g key={value}>
            <line x1={plotStart} x2={plotEnd} y1={y(value)} y2={y(value)} className="goal-chart-grid" />
            <text x={plotStart - 10} y={y(value) + 4} textAnchor="end">RM{axisCurrency.format(value)}</text>
          </g>)}
          {targetAmount > 0 && <line x1={plotStart} x2={plotEnd} y1={y(targetAmount)} y2={y(targetAmount)} className="goal-chart-target" />}
          {targetInChart && <line x1={targetX} x2={targetX} y1="28" y2="196" className="goal-chart-target-date" />}
          <polyline points={points.map(item => `${x(item.date)},${y(item.balance)}`).join(' ')} className="goal-chart-line" />
          {points.map((item, index) => <circle key={item.date} cx={x(item.date)} cy={y(item.balance)} r={index === selected ? 5 : 3} className={index === selected ? 'goal-chart-selected' : 'goal-chart-point'} />)}
          {(chartWidth < 300 ? [0, 6, 12] : [0, 3, 6, 9, 12]).map(index => <text key={index} x={x(points[index].date)} y="222" textAnchor={index === 0 ? 'start' : index === 12 ? 'end' : 'middle'}>{index === 0 ? 'Today' : plan.timeline[index - 1].label}</text>)}
        </svg>
      </div>
      <p className="goal-chart-key"><span>● Goal savings</span><span>┄ Target {formatCurrency(targetAmount)}{targetDate ? ` · ${formatGoalDate(targetDate)}${!targetInChart ? ' (outside forecast)' : ''}` : ' · No deadline'}</span></p>
      <label className="goal-month-selector" htmlFor={`${id}-month`}>
        <span>Inspect month <strong>{selected === 0 ? 'Today · before deposits' : `${selected} of 12 · ${formatGoalDate(point.date)}`}</strong></span>
        <input id={`${id}-month`} type="range" min="0" max="12" step="1" value={selected} onChange={event => setSelected(Number(event.currentTarget.value))} aria-valuetext={selected === 0 ? `Today: ${formatCurrency(point.balance)}` : `${formatGoalDate(point.date)}: ${formatCurrency(point.balance)}, deposit ${formatCurrency(point.contribution)}`} />
      </label>
      <dl className="goal-forecast-values" aria-live="polite">
        <div><dt>Start of period</dt><dd>{formatCurrency(point.startingBalance)}</dd></div>
        <div><dt>{selected === 0 ? 'No deposit yet' : 'Calculated deposit'}</dt><dd>+{formatCurrency(point.contribution)}</dd></div>
        <div><dt>{selected === 0 ? (usesLiquidCash ? 'Liquid cash today' : 'Allocated today') : 'End of period'}</dt><dd>{formatCurrency(point.balance)}</dd></div>
      </dl>
      <p className="goal-note">Deposits are added at the end of each monthly period, capped by your plan and available cash flow. Interest and withdrawals are excluded; a cash flow deficit does not reduce this savings balance.</p>
      <details className="goal-monthly-details"><summary>Monthly balances & deposits</summary>
        <table><caption>{usesLiquidCash ? 'Opening liquid cash' : 'Opening allocation'} and calculated period-end balances</caption><thead><tr><th scope="col">Date</th><th scope="col">Deposit</th><th scope="col">Balance</th></tr></thead><tbody>
          {points.map(item => <tr key={item.date}><th scope="row">{formatGoalDate(item.date)}</th><td>{formatCurrency(item.contribution)}</td><td>{formatCurrency(item.balance)}</td></tr>)}
        </tbody></table>
      </details>
    </section>
  );
}
