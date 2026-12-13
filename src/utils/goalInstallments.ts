import type { GoalInstallmentItem } from '@/src/types/goals';
import { installmentAmountAt, monthDistance } from './installmentAmounts';
import { paymentAt } from '@/src/state/lists';
import type { ListItem } from '@/src/state/lists';

/** Transient monthly projections, never saved back as additional commitments. */
export function listCommitmentGoalPayments(item: ListItem): GoalInstallmentItem[] {
  if (item.kind !== 'commitment' || item.done || !item.startMonth || !item.months) return [];
  const [year,month]=item.startMonth.split('-').map(Number);
  const anchor=new Date(year,month-1,1);
  const keys=item.scheduledPayments ? [...new Set(item.scheduledPayments.map(payment=>payment.date.slice(0,7)))] : Array.from({length:item.months},(_,offset)=>{const date=new Date(year,month-1+offset,1);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;});
  return keys.flatMap(key=>{const amount=paymentAt(item,monthDistance(item.startMonth!,key),anchor);return amount>0?[{id:`list:${item.id}:${key}`,name:item.name,monthlyPayment:amount,startMonth:key,endMonth:key}]:[];});
}

export function goalInstallmentAt(item: GoalInstallmentItem, month: string) {
  if(month < item.startMonth || month > item.endMonth) return 0;
  return item.totalPrice === undefined ? item.monthlyPayment : installmentAmountAt(item.totalPrice,monthDistance(item.startMonth,item.endMonth)+1,monthDistance(item.startMonth,month));
}

export function isGoalInstallmentItems(value: unknown): value is GoalInstallmentItem[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  return value.every(item => {
    if (!item || typeof item !== 'object') return false;
    const { id, name, monthlyPayment, startMonth, endMonth, totalPrice } = item;
    if (typeof id !== 'string' || !id || ids.has(id) || typeof name !== 'string' || !name.trim() || name.length > 200 || typeof monthlyPayment !== 'number' || !Number.isFinite(monthlyPayment) || monthlyPayment < 0 || monthlyPayment > 999999999.99 || typeof startMonth !== 'string' || typeof endMonth !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(endMonth) || startMonth > endMonth) return false;
    if (totalPrice !== undefined && (typeof totalPrice !== 'number' || !Number.isFinite(totalPrice) || totalPrice < 0 || totalPrice > 599999999994)) return false;
    ids.add(id);
    return true;
  });
}
