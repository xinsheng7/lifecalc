import type { ScheduledPayment } from '@/src/types/financeWorkflows';
import { installmentAmountAt } from '@/src/utils/installmentAmounts';
export type ListKind = 'todo' | 'purchase' | 'trip' | 'commitment' | 'history';
export type PurchasePaymentStatus = 'paid' | 'paying';
export interface ListItem {
  id: string;
  name: string;
  kind: ListKind;
  price: number | null;
  done: boolean;
  startMonth?: string;
  months?: number;
  totalPrice?: number;
  purchasedOn?: string;
  paymentStatus?: PurchasePaymentStatus;
  note?: string;
  linkedPurchaseId?: string;
  scheduledPayments?: ScheduledPayment[];
  paidPayments?: Record<string, number>;
  purchasePlan?: { enabled: boolean; mode: 'cash' | 'installment'; months: number; month: string };
}
export const LISTS_KEY = 'lifecalc.lists';
export const EMPTY_LISTS: ListItem[] = [];

export function isListItem(value: unknown): value is ListItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as ListItem;
  return typeof item.id === 'string' && !!item.id
    && typeof item.name === 'string' && !!item.name.trim() && item.name.length <= 200
    && (item.kind === 'todo' || item.kind === 'purchase' || item.kind === 'trip' || item.kind === 'commitment' || item.kind === 'history')
    && (item.price === null || (typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0 && item.price <= 999999999.99))
    && typeof item.done === 'boolean'
    && (item.purchasePlan === undefined || ((item.kind === 'purchase' || item.kind === 'trip' || item.kind === 'todo') && item.purchasePlan !== null && typeof item.purchasePlan === 'object' && typeof item.purchasePlan.enabled === 'boolean' && ['cash', 'installment'].includes(item.purchasePlan.mode) && Number.isInteger(item.purchasePlan.months) && item.purchasePlan.months >= 1 && item.purchasePlan.months <= 600 && /^\d{4}-(0[1-9]|1[0-2])$/.test(item.purchasePlan.month)))
    && (item.linkedPurchaseId === undefined || (typeof item.linkedPurchaseId === 'string' && !!item.linkedPurchaseId))
    && (item.scheduledPayments === undefined || (item.kind==='commitment' && Array.isArray(item.scheduledPayments) && item.scheduledPayments.length>0 && item.scheduledPayments.length===item.months && item.scheduledPayments.length<=600 && new Set(item.scheduledPayments.map(p=>p.id)).size===item.scheduledPayments.length && item.scheduledPayments.every(p=>typeof p.id==='string'&&!!p.id&&typeof p.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&Number.isFinite(Date.parse(p.date+'T00:00:00Z'))&&new Date(p.date+'T00:00:00Z').toISOString().slice(0,10)===p.date&&Number.isSafeInteger(p.amountCents)&&p.amountCents>0)))
    && (item.paidPayments === undefined || (typeof item.paidPayments==='object'&&item.paidPayments!==null&&!Array.isArray(item.paidPayments)&&Object.entries(item.paidPayments).every(([id,n])=>Number.isSafeInteger(n)&&n>=0&&!!item.scheduledPayments?.some(p=>p.id===id&&n<=p.amountCents))))
    && (item.note === undefined || (typeof item.note === 'string' && item.note.length <= 500))
    && (item.paymentStatus === undefined || item.paymentStatus === 'paid' || item.paymentStatus === 'paying')
    && (item.totalPrice === undefined || (typeof item.totalPrice === 'number' && Number.isFinite(item.totalPrice) && item.totalPrice >= 0 && item.totalPrice <= 599999999994))
    && (item.purchasedOn === undefined || (typeof item.purchasedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.purchasedOn) && Number.isFinite(Date.parse(`${item.purchasedOn}T00:00:00Z`)) && new Date(`${item.purchasedOn}T00:00:00Z`).toISOString().slice(0, 10) === item.purchasedOn))
    && (item.kind !== 'history' || (item.price !== null && item.done))
    && (item.kind !== 'commitment' || (item.price !== null && typeof item.startMonth === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(item.startMonth) && Number.isInteger(item.months) && item.months! >= 1 && item.months! <= 600));
}

export function paymentAt(item: ListItem, offset: number, date = new Date()): number {
  if (item.kind !== 'commitment' || item.done || !item.startMonth || !item.months) return 0;
  if (item.scheduledPayments) {
    const target=new Date(date.getFullYear(),date.getMonth()+offset,1);
    const key=String(target.getFullYear())+'-'+String(target.getMonth()+1).padStart(2,'0');
    return item.scheduledPayments.filter(p=>p.date.startsWith(key)).reduce((sum,p)=>sum+Math.max(0,p.amountCents-(item.paidPayments?.[p.id]??0)),0)/100;
  }
  const [year, month] = item.startMonth.split('-').map(Number);
  const elapsed = (date.getFullYear() - year) * 12 + date.getMonth() + 1 - month + offset;
  return elapsed >= 0 && elapsed < item.months ? item.totalPrice === undefined ? item.price ?? 0 : installmentAmountAt(item.totalPrice, item.months, elapsed) : 0;
}

export function regularCommitmentAmount(item: ListItem) {
  if (item.scheduledPayments?.length) return item.scheduledPayments[0].amountCents / 100;
  return item.totalPrice !== undefined && item.months ? installmentAmountAt(item.totalPrice,item.months,0) : item.price ?? 0;
}

export function isLists(value: unknown): value is ListItem[] {
  return Array.isArray(value) && value.every(isListItem) && new Set(value.map(item => item.id)).size === value.length;
}

export function normalizeLists(value: unknown): ListItem[] {
  return isLists(value) ? value : EMPTY_LISTS;
}
