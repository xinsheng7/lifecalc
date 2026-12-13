import type { ListItem } from '@/src/state/lists';

export function commitmentSummary(item: ListItem, today = new Date()) {
  if (item.scheduledPayments?.length) {
    const unpaid = item.scheduledPayments.filter(payment => payment.amountCents > (item.paidPayments?.[payment.id] ?? 0));
    const end = item.scheduledPayments.map(payment => payment.date.slice(0, 7)).sort().at(-1)!;
    return { count: item.done ? 0 : unpaid.length, end, tracked: true };
  }
  const [year, month] = (item.startMonth ?? '1970-01').split('-').map(Number);
  const elapsed = Math.max(0, (today.getFullYear() - year) * 12 + today.getMonth() + 1 - month);
  const count = item.done ? 0 : Math.max(0, (item.months ?? 0) - elapsed);
  const last = new Date(year, month - 1 + Math.max(0, (item.months ?? 1) - 1), 1);
  return { count, end: `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}`, tracked: false };
}
