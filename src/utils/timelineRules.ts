import type { TimelineRule } from '@/src/types/finance';
const month = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
export function isTimelineRules(value: unknown): value is TimelineRule[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  return value.every(rule => {
    if (!rule || typeof rule !== 'object' || typeof rule.id !== 'string' || !rule.id || ids.has(rule.id) || typeof rule.name !== 'string' || !rule.name.trim() || rule.name.length > 200 || typeof rule.enabled !== 'boolean' || !['raise', 'bonus', 'expenses'].includes(rule.kind) || !['amount', 'percent', 'salary'].includes(rule.unit) || !['once', 'ongoing', 'annual'].includes(rule.repeat) || !month(rule.startMonth) || (rule.endMonth !== undefined && (!month(rule.endMonth) || rule.endMonth < rule.startMonth)) || typeof rule.value !== 'number' || !Number.isFinite(rule.value) || rule.value < 0 || rule.value > 999999999.99) return false;
    if (rule.kind === 'raise' && (rule.repeat !== 'ongoing' || !['amount', 'percent'].includes(rule.unit))) return false;
    if (rule.kind === 'bonus' && (rule.repeat === 'ongoing' || !['amount', 'salary'].includes(rule.unit))) return false;
    if (rule.kind === 'expenses' && rule.unit !== 'amount') return false;
    ids.add(rule.id); return true;
  });
}
export function applicableRules(rules: TimelineRule[], key: string) {
  return rules.filter(rule => rule.enabled && key >= rule.startMonth && (!rule.endMonth || key <= rule.endMonth) && (rule.repeat === 'ongoing' || (rule.repeat === 'once' ? key === rule.startMonth : key.slice(5) === rule.startMonth.slice(5))));
}
/** Test calendar overlap without expanding every month of a long rule. */
export function expenseRulesOverlap(a: TimelineRule, b: TimelineRule) {
  if (a.id === b.id || !a.enabled || !b.enabled || a.kind !== 'expenses' || b.kind !== 'expenses') return false;
  const start = a.startMonth > b.startMonth ? a.startMonth : b.startMonth;
  const aEnd = a.repeat === 'once' ? a.startMonth : a.endMonth ?? '9999-12';
  const bEnd = b.repeat === 'once' ? b.startMonth : b.endMonth ?? '9999-12';
  const end = aEnd < bEnd ? aEnd : bEnd;
  if (start > end) return false;
  if (a.repeat !== 'annual' && b.repeat !== 'annual') return true;
  if (a.repeat === 'annual' && b.repeat === 'annual' && a.startMonth.slice(5) !== b.startMonth.slice(5)) return false;
  const targetMonth = (a.repeat === 'annual' ? a : b).startMonth.slice(5);
  let year = Number(start.slice(0, 4));
  if (`${String(year).padStart(4, '0')}-${targetMonth}` < start) year++;
  return year <= 9999 && `${String(year).padStart(4, '0')}-${targetMonth}` <= end;
}
export function applyTimelineRules(rules: TimelineRule[], key: string, income: number, baseExpenses: number) {
  const active = applicableRules(rules, key);
  const details: { name: string; amount: number; kind: TimelineRule['kind'] }[] = [];
  // Raises add to the baseline salary; percentage raises do not compound each month.
  let salary = income;
  for (const rule of active.filter(rule => rule.kind === 'raise')) {
    const amount = rule.unit === 'percent' ? income * rule.value / 100 : rule.value;
    salary += amount; details.push({ name: rule.name, amount, kind: rule.kind });
  }
  let totalIncome = salary, expenses = baseExpenses;
  for (const rule of active.filter(rule => rule.kind === 'bonus')) {
    const amount = rule.unit === 'salary' ? salary * rule.value : rule.value;
    totalIncome += amount; details.push({ name: rule.name, amount, kind: rule.kind });
  }
  // The last saved matching expense rule replaces base living expenses; subscriptions remain separate.
  const expenseRule = active.filter(rule => rule.kind === 'expenses').at(-1);
  if (expenseRule) { expenses = expenseRule.value; details.push({ name: expenseRule.name, amount: expenses, kind: 'expenses' }); }
  return { income: totalIncome, baseExpenses: expenses, details };
}
