import { useState } from 'react';
import type { SamanAnalysis } from '@/src/types/parking';
import { formatCurrency } from '@/src/utils/formatters';

export interface ParkingFilter { type: 'day' | 'period' | 'month' | 'note'; value: string | number; label: string }
interface Props {
  analysis: SamanAnalysis;
  firstDate?: string;
  now?: Date;
  activeFilter: ParkingFilter | null;
  onSelectFilter: (filter: ParkingFilter | null) => void;
  onToggleWorkDay?: (day: number) => void;
  onChangeBenchmarkRate?: (rate: number) => void;
}
const dateLabel = (date: Date) => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);

export function ParkingAnalysisCard({ analysis: a, firstDate, now = new Date(), activeFilter, onSelectFilter, onToggleWorkDay, onChangeBenchmarkRate }: Props) {
  const [period, setPeriod] = useState('6');
  const [metric, setMetric] = useState<'count' | 'totalAmount'>('count');
  const [rateInput, setRateInput] = useState<string | null>(null);
  const w = a.winRateAnalysis;
  const months = period === 'all' ? a.monthlyBreakdown : a.monthlyBreakdown.slice(0, Number(period));
  const maxMonth = Math.max(1, ...months.map(m => m[metric]));
  const maxDay = Math.max(1, ...a.dayOfWeekStats.map(d => d.count));
  const maxTime = Math.max(1, ...a.timeOfDayStats.map(t => t.count));
  const unknown = a.timeOfDayStats.find(t => t.period === 'unknown')?.count ?? 0;
  const workDayNames = a.dayOfWeekStats.filter(day => day.isWorkDay).map(day => day.shortName).join(', ');
  const elapsedMinutes = firstDate ? Math.max(0, Math.floor((now.getTime() - Date.parse(firstDate)) / 60_000)) : 0;
  const elapsed = `${Math.floor(elapsedMinutes / 1440)} days ${Math.floor(elapsedMinutes % 1440 / 60)} hours ${elapsedMinutes % 60} minutes`;
  const select = (filter: ParkingFilter) => onSelectFilter(activeFilter?.type === filter.type && activeFilter.value === filter.value ? null : filter);
  if (!a.totalRecords) return <section className="parking-empty-state"><h2>No records to analyse yet</h2><p>Add your first ticket in Records to start tracking.</p></section>;

  return <div className="parking-analysis-layout">
    {activeFilter && <div className="parking-filter-notice"><span>Analysis filter: {activeFilter.label}</span><button type="button" aria-label="Clear active filter" onClick={() => onSelectFilter(null)}>Clear filter</button></div>}
    <section className="parking-analysis-summary" aria-label="Analysis summary">
      <dl><div><dt>Tracking period</dt><dd>{firstDate ? dateLabel(new Date(firstDate)) : '—'} – {dateLabel(now)}</dd><small>{a.trackedDays} calendar {a.trackedDays === 1 ? 'day' : 'days'} · inclusive</small></div>
        <div><dt>Total recorded fines</dt><dd>{formatCurrency(a.totalAmount)}</dd><small>From first saman through today ({a.totalRecords} {a.totalRecords === 1 ? 'ticket' : 'tickets'})</small></div>
        <div className="parking-daily-average"><dt>Average / working day</dt><dd>{a.trackedWorkDays > 0 ? `${formatCurrency(a.averagePerWorkDay)} / day` : '—'}</dd><small>{a.trackedWorkDays > 0 ? `${formatCurrency(a.totalAmount)} ÷ ${a.trackedWorkDays} working ${a.trackedWorkDays === 1 ? 'day' : 'days'}${workDayNames ? ` (${workDayNames})` : ''}` : 'Select office days below'}</small></div>
        <div><dt>Estimated office days</dt><dd>{w.totalOfficeDays}</dd><small>{workDayNames ? `Weekly schedule: ${workDayNames}` : 'No office days selected'}</small></div></dl>
      <p>Totals above cover all {a.totalRecords} recorded tickets. Charts describe recorded history, not the probability of future tickets.</p>
    </section>
    <div className="parking-data-grid">
      <section className="parking-data-panel" aria-labelledby="parking-weekdays-title">
        <h2 id="parking-weekdays-title">Weekday distribution</h2><p className="parking-panel-caption">Share of all {a.totalRecords} recorded tickets. Select a row to view its records.</p>
        <div className="parking-chart" aria-label="Recorded tickets by weekday">{a.dayOfWeekStats.map(day => <button type="button" key={day.dayIndex} className="parking-chart-row" onClick={() => select({ type: 'day', value: day.dayIndex, label: day.dayName })}
          title={`${day.dayName}: ${day.count} of ${a.totalRecords} recorded tickets (${day.percentage.toFixed(1)}%)`}>
          <span>{day.shortName}</span><span className="parking-chart-track" aria-hidden="true"><span style={{ width: `${day.count / maxDay * 100}%` }} /></span><span className="parking-chart-value"><strong>{day.count}</strong><small>{day.percentage.toFixed(1)}%</small></span>
        </button>)}</div>
        <details className="parking-observation"><summary>Tickets per estimated office day</summary><p>Ticket counts divided by scheduled weekdays in the tracking period. Multiple tickets on one day can make this ratio exceed 100%; it is not a probability.</p>
          <dl className="parking-denominators">{w.dayOdds.filter(day => day.isWorkDay).map(day => <div key={day.dayIndex}><dt>{day.dayName}</dt><dd>{day.samanCount} tickets / {day.totalDays} estimated days <strong>{day.totalDays ? `${(day.samanCount / day.totalDays * 100).toFixed(1)}%` : '—'}</strong></dd></div>)}</dl>
          {!a.workDays.length && <p>No office days selected.</p>}
        </details>
      </section>
      <section className="parking-data-panel" aria-labelledby="parking-times-title">
        <h2 id="parking-times-title">Recorded ticket times</h2><p className="parking-panel-caption">{a.totalRecords - unknown} confirmed incident times · {unknown} unknown or unverified. Device timezone.</p>
        <div className="parking-chart">{a.timeOfDayStats.map(time => <button type="button" key={time.period} className="parking-chart-row parking-time-chart" onClick={() => select({ type: 'period', value: time.period, label: time.label })}
          title={`${time.label}: ${time.count} of ${a.totalRecords} tickets (${time.percentage.toFixed(1)}%). ${time.rangeLabel}`}>
          <span>{time.label}<small>{time.rangeLabel}</small></span><span className="parking-chart-track" aria-hidden="true"><span style={{ width: `${time.count / maxTime * 100}%` }} /></span><span className="parking-chart-value"><strong>{time.count}</strong><small>{time.percentage.toFixed(1)}%</small></span>
        </button>)}</div>
        <p className="parking-panel-caption">Windows include their start and exclude their end. Capture and added timestamps are not confirmed incident times.</p>
      </section>
    </div>
    <section className="parking-data-panel" aria-labelledby="parking-monthly-title">
      <div className="parking-section-heading"><div><h2 id="parking-monthly-title">Monthly trends</h2><p className="parking-panel-caption">Months with no recorded tickets are included. Current month is partial.</p></div>
        <div className="parking-chart-controls"><label className="parking-field"><span>Period</span><select aria-label="Period" value={period} onChange={event => setPeriod(event.target.value)}><option value="6">Last 6 months</option><option value="12">Last 12 months</option><option value="all">All history</option></select></label>
          <label className="parking-field"><span>Measure</span><select aria-label="Measure" value={metric} onChange={event => setMetric(event.target.value as typeof metric)}><option value="count">Ticket counts</option><option value="totalAmount">Recorded fines</option></select></label></div>
      </div>
      <p className="parking-chart-scale">Scale: 0–{metric === 'count' ? maxMonth : formatCurrency(maxMonth)} {metric === 'count' ? 'tickets' : ''} · bar length uses the selected measure</p>
      <div className="parking-month-chart">{months.map(month => <button type="button" className="parking-chart-row" key={month.monthKey} onClick={() => select({ type: 'month', value: month.monthKey, label: month.monthLabel })}
        title={`${month.monthLabel}${month.isCurrentMonth ? ' (so far)' : ''}: ${month.count} tickets, ${formatCurrency(month.totalAmount)}`}>
        <span>{month.monthLabel}<small>{month.isCurrentMonth ? 'So far' : ''}</small></span><span className="parking-chart-track" aria-hidden="true"><span style={{ width: `${month[metric] / maxMonth * 100}%` }} /></span>
        <span className="parking-chart-value"><strong>{metric === 'count' ? month.count : formatCurrency(month.totalAmount)}</strong><small>{metric === 'count' ? formatCurrency(month.totalAmount) : `${month.count} tickets`}</small></span>
      </button>)}</div>
    </section>
    <section className="parking-data-panel" aria-labelledby="parking-cost-title"><h2 id="parking-cost-title">Financial cost comparison</h2>
      <p className="parking-panel-caption">A hypothetical meter-parking comparison using your scheduled office days and daily rate.</p>
      <dl className="parking-cost-metrics"><div><dt>Recorded fines</dt><dd>{formatCurrency(a.totalAmount)}</dd><small>All recorded tickets, including off-schedule days</small></div>
        <div><dt>Estimated meter cost</dt><dd>{formatCurrency(w.legalParkingTotal)}</dd><small>{w.totalOfficeDays} estimated days × {formatCurrency(w.benchmarkDailyRate)}</small></div>
        <div><dt>Hypothetical difference</dt><dd>{formatCurrency(w.netSavings)}</dd><small>Estimated meter cost minus recorded fines</small></div></dl>
      <p className="parking-panel-caption">This difference is not guaranteed savings. Attendance, paid parking, unrecorded tickets, and other costs are unknown.</p>
      <form className="parking-assumptions-form" onSubmit={event => { event.preventDefault(); const rate = Number(rateInput ?? w.benchmarkDailyRate); if (Number.isFinite(rate) && rate >= 0) { onChangeBenchmarkRate?.(rate); setRateInput(null); } }}>
        <label className="parking-field"><span>Assumed meter rate (RM / day)</span><input type="number" min="0" step="0.01" required value={rateInput ?? w.benchmarkDailyRate} onChange={event => setRateInput(event.target.value)} /></label><button type="submit" className="parking-add-manual">Update rate</button>
      </form>
    </section>
    <section className="parking-data-panel" aria-labelledby="parking-observations-title"><h2 id="parking-observations-title">Observations & assumptions</h2>
      <div className="parking-schedule-config"><span>Estimated weekly office schedule</span><div role="group" aria-label="Configure office days">{a.dayOfWeekStats.map(day => <button type="button" key={day.dayIndex} aria-pressed={day.isWorkDay} onClick={() => onToggleWorkDay?.(day.dayIndex)}>{day.shortName}</button>)}</div></div>
      <div className="parking-ticket-free"><span>Estimated ticket-free rate</span><strong>{w.totalOfficeDays ? `${w.overallWinRate.toFixed(1)}%` : '—'}</strong>
        <p>{w.cleanOfficeDays} of {w.totalOfficeDays} estimated office days have no recorded ticket; {w.samanOfficeDays} distinct days have tickets. Multiple tickets on one day count as one ticket day.</p></div>
      <p className="parking-panel-caption">The schedule repeats from the earliest stored date through today, inclusive. It does not account for holidays, leave, remote work, actual attendance, or whether parking was paid. A day without a record does not establish a violation or enforcement outcome.</p>
      <details className="parking-observation"><summary>Historical averages & date assumptions</summary>
        {firstDate && <dl className="parking-denominators"><div><dt>From timestamp</dt><dd>{new Date(firstDate).toLocaleString('en-MY')}</dd></div><div><dt>To · live</dt><dd>{now.toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' })}</dd></div><div><dt>Elapsed time</dt><dd>{elapsed}</dd></div></dl>}
        <dl className="parking-denominators"><div><dt>Average per ticket</dt><dd>{formatCurrency(a.averagePerRecord)}</dd></div><div><dt>Recorded fines / calendar day</dt><dd>{formatCurrency(a.averagePerDay)}</dd></div><div><dt>Recorded fines / 30 days</dt><dd>{formatCurrency(a.averagePer30Days)}</dd></div><div><dt>Recorded fines / estimated office day</dt><dd>{w.totalOfficeDays ? formatCurrency(a.averagePerWorkDay) : '—'}</dd></div><div><dt>Annual extrapolation</dt><dd>{formatCurrency(a.projectedAnnualCost)}</dd></div><div><dt>Days since latest stored ticket date</dt><dd>{a.currentStreakDays}</dd></div><div><dt>Longest gap between recorded dates or today</dt><dd>{a.longestStreakDays} days</dd></div><div><dt>Average interval between recorded tickets</dt><dd>{a.averageIntervalDays.toFixed(1)} days</dd></div></dl>
        <p>Annual extrapolation = recorded fines / inclusive calendar days × 365. It is a historical pace, not a forecast. All ticket amounts enter cost totals. Weekdays and months use stored dates; historical dates may also need verification. Original timestamps remain unchanged until you edit them. Future-dated records appear in totals, but are excluded from elapsed office-day rates.</p>
      </details>
      {!!a.topHotspots.length && <div className="parking-note-observations"><h3>Recorded locations & notes</h3>{a.topHotspots.map(note => <button key={note.text} type="button" onClick={() => select({ type: 'note', value: note.text, label: note.text })}>{note.text} <span>{note.count} · {formatCurrency(note.totalAmount)}</span></button>)}</div>}
    </section>
  </div>;
}

