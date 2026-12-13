import type { ListItem } from '@/src/state/lists';
import type { CashHolding, SubscriptionItem, Purchase } from '@/src/types/finance';
export type WorkflowKind = 'shopping' | 'installment' | 'subscription' | 'fd_place' | 'fd_mature' | 'stock_buy' | 'stock_sell' | 'cancel_plan';
export interface ScheduledPayment { id: string; date: string; amountCents: number }
export interface RecordPatch<T> { id: string; before: T | null; after: T | null }
export interface WorkflowOperation {
  id: string; kind: WorkflowKind; sourceId: string; date: string; createdAt: string; signature: string;
  description: string; entryIds: string[];
  lists: RecordPatch<ListItem>[];
  subscriptions: RecordPatch<SubscriptionItem>[];
  holdings: RecordPatch<CashHolding>[];
  purchase?: { before: Purchase; after: Purchase };
  occurrence?: string;
}
export interface FinanceWorkflows { version: 1; operations: WorkflowOperation[]; reversedOperationIds: string[] }
export interface WorkflowCommand {
  id: string; kind: WorkflowKind | 'undo'; sourceId: string; accountId: string; date: string;
  amountCents: number; mode?: 'cash' | 'installment' | 'record_only';
  downPaymentCents?: number; count?: number; firstDate?: string; occurrence?: string;
  assetId?: string; assetName?: string; assetValueCents?: number; annualRate?: number; tenureMonths?: number;
}
