import { isFinanceWorkflows, workflowLinksValid } from '@/src/state/financeWorkflows';
import { getLocalDateIso } from '@/src/utils/formatters';
import type { CashHolding, FinanceState, SpendingCategory } from '@/src/types/finance';

export const SPENDING_CATEGORIES: readonly SpendingCategory[] = ['food', 'groceries', 'petrol_tolls', 'bills', 'shopping', 'other'];
export const SPENDING_CATEGORY_LABELS: Record<SpendingCategory, string> = {
  food: 'Food & dining',
  groceries: 'Groceries',
  petrol_tolls: 'Petrol & tolls',
  bills: 'Bills & utilities',
  shopping: 'Shopping',
  other: 'Other',
};
export function isSpendingCategory(value: unknown): value is SpendingCategory {
  return typeof value === 'string' && (SPENDING_CATEGORIES as readonly string[]).includes(value);
}
export function inferSpendingCategory(description: string): SpendingCategory {
  const lower = description.toLowerCase();
  if (/(petronas|shell|bhp|caltex|petron|setel|touch ?'?n ?go|tng|rfid|smarttag|plus|toll|parking|saman|grabcar|rapidkl)/.test(lower)) return 'petrol_tolls';
  if (/(jaya grocer|village grocer|lotus|tesco|aeon|mydin|99 speedmart|speedmart|kk mart|familymart|grocer|supermarket|cold storage|econsave|nsk)/.test(lower)) return 'groceries';
  if (/(tnb|tenaga|syabas|air selangor|indah water|unifi|time|maxis|celcom|digi|umobile|yes ?5g|astro|netflix|spotify|icloud|google one|takaful|insurance|bill|electric|water|broadband)/.test(lower)) return 'bills';
  if (/(shopee|lazada|uniqlo|h&m|zara|ikea|watsons|guardian|mr\.? ?diy|apple|harvey norman|popular|decathlon|nike|adidas)/.test(lower)) return 'shopping';
  if (/(grabfood|foodpanda|shopeefood|mcd|kfc|starbucks|zus|kopi|tea|cafe|mamak|restoran|restaurant|nasi|bak kut teh|sushi|ramen|dining|lunch|dinner|breakfast|bistro|bakery)/.test(lower)) return 'food';
  return 'other';
}

export type TransactionKind = 'income' | 'expense' | 'transfer' | 'refund' | 'adjustment' | 'reversal' | 'investment';
export interface LedgerLeg { accountId: string; deltaCents: number }
export interface LedgerEntry {
  id: string;
  kind: TransactionKind;
  date: string;
  description: string;
  createdAt: string;
  legs: LedgerLeg[];
  category?: SpendingCategory;
  reversesId?: string;
  sourcePurchaseId?: string;
  workflowId?: string;
}
export interface LedgerAccount { id: string; name: string; openingCents: number; openedOn: string }
export interface FinanceLedger {
  version: 1;
  currency: 'MYR';
  cutoverDate: string;
  createdAt: string;
  checkpoint: string;
  accounts: LedgerAccount[];
  entries: LedgerEntry[];
}
export interface TransactionDraft {
  id: string;
  kind: Exclude<TransactionKind, 'reversal' | 'investment'>;
  accountId: string;
  toAccountId?: string;
  amountCents: number;
  date: string;
  description: string;
  category?: SpendingCategory;
  sourcePurchaseId?: string;
}

const MAX_CENTS = 9_000_000_000_000;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.length <= 300;
const cents = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && Math.abs(v) <= MAX_CENTS;
export function isLedgerDate(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
}
export function moneyToCents(value: number): number {
  const rounded = Math.round(value * 100);
  if (!Number.isFinite(value) || !cents(rounded) || Math.abs(value * 100 - rounded) > 0.0001) throw new Error('Use a valid MYR amount with no more than two decimal places.');
  return rounded;
}
export function parseLedgerAmount(value: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Enter a positive MYR amount with up to two decimal places.');
  const result = moneyToCents(Number(value));
  if (result <= 0) throw new Error('Amount must be greater than RM0.00.');
  return result;
}
export function transactionAccount(holding: CashHolding) {
  return !holding.isEpf && !holding.isStock && holding.fixedDepositTenureMonths === null;
}
export function ledgerBalances(ledger: FinanceLedger): Map<string, number> {
  const balances = new Map(ledger.accounts.map(a => [a.id, a.openingCents]));
  for (const entry of ledger.entries) for (const leg of entry.legs) balances.set(leg.accountId, (balances.get(leg.accountId) ?? 0) + leg.deltaCents);
  return balances;
}
/** Strict validation: unknown versions and inconsistent history are never silently reset. */
export function isFinanceLedger(value: unknown): value is FinanceLedger {
  if (!record(value) || value.version !== 1 || value.currency !== 'MYR' || !isLedgerDate(value.cutoverDate) || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) || typeof value.checkpoint !== 'string' || !Array.isArray(value.accounts) || !Array.isArray(value.entries)) return false;
  try { const checkpoint: unknown = JSON.parse(value.checkpoint); if (!record(checkpoint) || !Array.isArray(checkpoint.holdings) || checkpoint.ledger !== undefined) return false; } catch { return false; }
  const ids = new Set<string>();
  const balances = new Map<string, number>();
  for (const a of value.accounts) {
    if (!record(a) || !text(a.id) || ids.has(a.id) || typeof a.name !== 'string' || !cents(a.openingCents) || a.openingCents < 0 || !isLedgerDate(a.openedOn) || a.openedOn < value.cutoverDate) return false;
    ids.add(a.id); balances.set(a.id, a.openingCents);
  }
  const entries = new Map<string, LedgerEntry>();
  const reversed = new Set<string>(); const sources = new Set<string>();
  for (const e of value.entries) {
    if (!record(e) || !text(e.id) || entries.has(e.id) || !['income','expense','transfer','refund','adjustment','reversal','investment'].includes(String(e.kind)) || !isLedgerDate(e.date) || e.date < value.cutoverDate || !text(e.description) || typeof e.createdAt !== 'string' || !Number.isFinite(Date.parse(e.createdAt)) || !Array.isArray(e.legs) || !e.legs.length || e.legs.length > 2) return false;
    const seen = new Set<string>();
    for (const leg of e.legs) {
      if (!record(leg) || typeof leg.accountId !== 'string' || !ids.has(leg.accountId) || seen.has(leg.accountId) || !cents(leg.deltaCents) || !leg.deltaCents) return false;
      if (e.date < (value.accounts as LedgerAccount[]).find(a => a.id === leg.accountId)!.openedOn) return false;
      seen.add(leg.accountId);
      const balance = balances.get(leg.accountId)! + leg.deltaCents;
      if (!cents(balance) || balance < 0) return false;
      balances.set(leg.accountId, balance);
    }
    const legs = e.legs as LedgerLeg[];
    if (e.kind === 'transfer' ? legs.length !== 2 || legs[0].deltaCents >= 0 || legs[0].deltaCents + legs[1].deltaCents !== 0 : e.kind !== 'reversal' && e.kind !== 'investment' && legs.length !== 1) return false;
    if (e.workflowId!==undefined && !text(e.workflowId)) return false;
    if (e.category!==undefined && !isSpendingCategory(e.category)) return false;
    if (e.kind==='investment' && (legs.length!==2 || legs[0].deltaCents>=0 || legs[1].deltaCents<=0)) return false;
    if (['income','refund'].includes(String(e.kind)) && legs[0].deltaCents <= 0) return false;
    if (e.kind === 'expense' && legs[0].deltaCents >= 0) return false;
    if (e.kind === 'reversal') {
      if (typeof e.reversesId !== 'string') return false;
      const original = entries.get(e.reversesId);
      if (!original || original.kind === 'reversal' || reversed.has(original.id) || e.date < original.date || legs.length !== original.legs.length || legs.some((leg,i) => leg.accountId !== original.legs[i].accountId || leg.deltaCents !== -original.legs[i].deltaCents)) return false;
      reversed.add(original.id);
      if (original.sourcePurchaseId) sources.delete(original.sourcePurchaseId);
    } else if (e.reversesId !== undefined) return false;
    if (e.sourcePurchaseId !== undefined) {
      if (!text(e.sourcePurchaseId) || e.kind !== 'expense' || sources.has(e.sourcePurchaseId)) return false;
      sources.add(e.sourcePurchaseId);
    }
    entries.set(e.id, e as unknown as LedgerEntry);
  }
  return true;
}
export function assertReconciled(finance: FinanceState): asserts finance is FinanceState & { ledger: FinanceLedger } {
  if (!isFinanceLedger(finance.ledger)) throw new Error('The transaction ledger needs recovery. Export your data and restore a validated backup before making changes.');
  if(!workflowLinksValid(finance)) throw new Error('Linked workflow history needs recovery. Restore a validated backup.');
  const balances = ledgerBalances(finance.ledger);
  for (const holding of finance.holdings) if (balances.get(holding.id) !== moneyToCents(holding.balance)) throw new Error(`Balance reconciliation failed for ${holding.name}. Restore a validated backup before making changes.`);
}
export function activateLedger(finance: FinanceState, date: string, now = new Date()): FinanceState {
  if (finance.ledger) { assertReconciled(finance); return finance; }
  if (!isLedgerDate(date) || date > getLocalDateIso(now)) throw new Error('Choose an opening date no later than today.');
  const ledger: FinanceLedger = {
    version: 1, currency: 'MYR', cutoverDate: date, createdAt: now.toISOString(), checkpoint: JSON.stringify(finance),
    accounts: finance.holdings.map(h => ({ id: h.id, name: h.name, openingCents: moneyToCents(h.balance), openedOn: date })), entries: [],
  };
  const result = { ...finance, ledger }; assertReconciled(result); return result;
}
function materialize(finance: FinanceState, ledger: FinanceLedger): FinanceState {
  if (!isFinanceLedger(ledger)) throw new Error('This change would make the ledger invalid or an account balance negative.');
  const balances = ledgerBalances(ledger);
  return { ...finance, ledger, holdings: finance.holdings.map(h => ({ ...h, balance: balances.get(h.id)! / 100 })) };
}
export function postTransaction(finance: FinanceState, draft: TransactionDraft, today: string, now = new Date()): FinanceState {
  assertReconciled(finance);
  if(draft.sourcePurchaseId && finance.workflows?.operations.some(o=>o.kind==='shopping'&&o.sourceId===draft.sourcePurchaseId&&!finance.workflows!.reversedOperationIds.includes(o.id))) throw new Error('This purchase has a linked workflow. Use its installment schedule or Undo linked operation.');
  const existing = finance.ledger.entries.find(e => e.id === draft.id);
  if (existing) {
    const expectedAmount = draft.kind === 'expense' || draft.kind === 'transfer' ? -draft.amountCents : draft.amountCents;
    if (existing.kind !== draft.kind || existing.date !== draft.date || existing.description !== draft.description.trim() || existing.legs[0].accountId !== draft.accountId || existing.legs[0].deltaCents !== expectedAmount || existing.legs[1]?.accountId !== (draft.kind === 'transfer' ? draft.toAccountId : undefined) || existing.sourcePurchaseId !== draft.sourcePurchaseId || (existing.category ?? undefined) !== (draft.category ?? undefined)) throw new Error('This transaction ID is already recorded. Start a new transaction to change its details.');
    return finance;
  }
  if (!text(draft.id) || !text(draft.description) || !isLedgerDate(draft.date) || draft.date < finance.ledger.cutoverDate || draft.date > today) throw new Error('Use a description and a confirmed payment date between the opening date and today.');
  if (!cents(draft.amountCents) || !draft.amountCents || (draft.kind !== 'adjustment' && draft.amountCents < 0)) throw new Error('Enter a valid positive MYR amount.');
  const from = finance.holdings.find(h => h.id === draft.accountId);
  const to = finance.holdings.find(h => h.id === draft.toAccountId);
  if (!from || (draft.kind !== 'adjustment' && !transactionAccount(from))) throw new Error('Select a flexible cash account or e-wallet for payments.');
  let legs: LedgerLeg[] = [{ accountId: from.id, deltaCents: draft.kind === 'expense' || draft.kind === 'transfer' ? -draft.amountCents : draft.amountCents }];
  if (draft.kind === 'transfer') {
    if (!to || !transactionAccount(to) || from.id === to.id) throw new Error('Choose a different flexible cash account for the transfer destination.');
    legs = [...legs, { accountId: to.id, deltaCents: draft.amountCents }];
  }
  const entry: LedgerEntry = { id: draft.id, kind: draft.kind, date: draft.date, description: draft.description.trim(), createdAt: now.toISOString(), legs, ...(draft.category && isSpendingCategory(draft.category) ? { category: draft.category } : {}), ...(draft.sourcePurchaseId ? { sourcePurchaseId: draft.sourcePurchaseId } : {}) };
  return materialize(finance, { ...finance.ledger, entries: [...finance.ledger.entries, entry] });
}
export function reverseTransaction(finance: FinanceState, id: string, date: string, operationId: string, now = new Date(), linked = false): FinanceState {
  assertReconciled(finance);
  const original = finance.ledger.entries.find(e => e.id === id);
  if (!original || original.kind === 'reversal') throw new Error('Choose an original transaction to reverse.');
  if (original.workflowId && !linked) throw new Error('Use Undo linked operation so related records are restored together.');
  if (finance.ledger.entries.some(e => e.reversesId === id)) return finance;
  if (!isLedgerDate(date) || date < original.date || date > getLocalDateIso(now)) throw new Error('Use a reversal date between the transaction date and today.');
  return materialize(finance, { ...finance.ledger, entries: [...finance.ledger.entries, { id: operationId, kind: 'reversal', date, createdAt: now.toISOString(), description: `Reverse: ${original.description}`.slice(0,300), reversesId: id, legs: original.legs.map(l => ({ ...l, deltaCents: -l.deltaCents })) }] });
}
/** Preserve account editors: a manual balance edit becomes an auditable adjustment. */
export function prepareFinanceWrite(previous: FinanceState, next: FinanceState, today: string, now = new Date()): FinanceState {
  if (previous.ledger === undefined) { if (next.ledger !== undefined) assertReconciled(next); return next; }
  assertReconciled(previous);
  if (!next.ledger && !previous.ledger.entries.length && !previous.workflows?.operations.length && JSON.stringify(next) === previous.ledger.checkpoint) return next;
  if (previous.workflows && (!isFinanceWorkflows(next.workflows) || next.workflows.operations.length<previous.workflows.operations.length || previous.workflows.operations.some((op,i)=>JSON.stringify(op)!==JSON.stringify(next.workflows!.operations[i])) || previous.workflows.reversedOperationIds.some(id=>!next.workflows!.reversedOperationIds.includes(id)))) throw new Error('Linked operations cannot be overwritten. Use Undo linked operation.');
  if (!workflowLinksValid(next)) throw new Error('Linked workflow history is inconsistent.');
  if (!isFinanceLedger(next.ledger)) throw new Error('Restore a backup explicitly to replace the ledger.');
  // Existing history and opening balances are immutable through ordinary finance editors.
  if (next.ledger.checkpoint !== previous.ledger.checkpoint || next.ledger.cutoverDate !== previous.ledger.cutoverDate || next.ledger.entries.length < previous.ledger.entries.length || previous.ledger.entries.some((e,i) => JSON.stringify(e) !== JSON.stringify(next.ledger!.entries[i]))) throw new Error('Recorded transactions cannot be overwritten. Use a reversal or restore a backup.');
  if(previous.workflows && next.workflows?.operations.length===previous.workflows.operations.length && next.workflows.reversedOperationIds.length===previous.workflows.reversedOperationIds.length){
    for(const sub of previous.subscriptions){const current=next.subscriptions.find(s=>s.id===sub.id);if(!current)continue;
      const active=previous.workflows.operations.filter(o=>o.kind==='subscription'&&o.sourceId===sub.id&&o.occurrence===sub.renewalDate&&!previous.workflows!.reversedOperationIds.includes(o.id));
      if(active.length&&['amount','billingCycle','renewalDate','billingAnchorDay'].some(k=>JSON.stringify((sub as unknown as Record<string,unknown>)[k])!==JSON.stringify((current as unknown as Record<string,unknown>)[k])))throw new Error('Finish or undo this subscription cycle before changing its price or due date. You can still pause it.');
    }
  }
  if(previous.purchase.ledgerPlanId){const keys=['name','price','downPayment','monthlyPayment','installmentMonths','startDate','paymentMode','planType','annualInterestRatePercent'];if(keys.some(k=>JSON.stringify((previous.purchase as unknown as Record<string,unknown>)[k])!==JSON.stringify((next.purchase as unknown as Record<string,unknown>)[k])))next={...next,purchase:{...next.purchase,ledgerPlanId:crypto.randomUUID()}};}
  const nextLedger=next.ledger!;
  const accounts = [...nextLedger.accounts]; const entries = [...nextLedger.entries];
  for (const old of previous.ledger.accounts) if (JSON.stringify(old) !== JSON.stringify(accounts.find(a => a.id === old.id))) throw new Error('Opening balances cannot be overwritten.');
  const balances = ledgerBalances(nextLedger);
  for (const holding of next.holdings) {
    const desired = moneyToCents(holding.balance);
    if (!balances.has(holding.id)) { accounts.push({ id: holding.id, name: holding.name, openingCents: desired, openedOn: today }); continue; }
    const difference = desired - balances.get(holding.id)!;
    if (difference) entries.push({ id: crypto.randomUUID(), kind: 'adjustment', date: today, createdAt: now.toISOString(), description: `Balance updated: ${holding.name}`.slice(0,300), legs: [{ accountId: holding.id, deltaCents: difference }] });
  }
  // Removed accounts retain their opening balances/history as archived accounts.
  return materialize(next, { ...nextLedger, accounts, entries });
}
/** Cash flow excludes transfers/valuations; reversals use their original transaction kind. */
export function ledgerMonthlyCashFlow(ledger: FinanceLedger, month: string) {
  let incomeCents = 0; let expenseCents = 0;
  const originals = new Map(ledger.entries.map(e=>[e.id,e]));
  for (const entry of ledger.entries) {
    if (!entry.date.startsWith(month + '-')) continue;
    const kind = entry.kind==='reversal' ? originals.get(entry.reversesId!)?.kind : entry.kind;
    const movement = entry.legs.reduce((sum,leg)=>sum+leg.deltaCents,0);
    if (kind==='income') incomeCents += movement;
    if (kind==='expense' || kind==='refund') expenseCents -= movement;
  }
  return { incomeCents, expenseCents, netCents: incomeCents-expenseCents };
}

export function appendWorkflowEntries(finance:FinanceState, entries:LedgerEntry[]):FinanceState {
  if(!isFinanceLedger(finance.ledger)) throw new Error('Enable transactions in Activity first.');
  return materialize(finance,{...finance.ledger,entries:[...finance.ledger.entries,...entries]});
}

export interface CategoryBudgetRow {
  category: SpendingCategory;
  label: string;
  spentCents: number;
  budgetCents: number | null;
  remainingCents: number | null;
  percentUsed: number | null;
  overBudget: boolean;
}

export function ledgerCategoryBreakdown(
  ledger: FinanceLedger,
  month: string,
  budgets?: Partial<Record<SpendingCategory, number>>,
): CategoryBudgetRow[] {
  const spentByCategory = new Map<SpendingCategory, number>(SPENDING_CATEGORIES.map(c => [c, 0]));
  const originals = new Map(ledger.entries.map(e => [e.id, e]));
  for (const entry of ledger.entries) {
    if (!entry.date.startsWith(month + '-')) continue;
    const orig = entry.kind === 'reversal' ? originals.get(entry.reversesId!) : entry;
    if (!orig || (orig.kind !== 'expense' && orig.kind !== 'refund')) continue;
    const movement = entry.legs.reduce((sum, leg) => sum + leg.deltaCents, 0);
    const cat: SpendingCategory = orig.category && isSpendingCategory(orig.category) ? orig.category : 'other';
    spentByCategory.set(cat, (spentByCategory.get(cat) ?? 0) - movement);
  }
  return SPENDING_CATEGORIES.map(category => {
    const spentCents = Math.max(0, spentByCategory.get(category) ?? 0);
    const rawBudget = budgets?.[category];
    const budgetCents = typeof rawBudget === 'number' && Number.isFinite(rawBudget) && rawBudget > 0 ? Math.round(rawBudget * 100) : null;
    const remainingCents = budgetCents !== null ? budgetCents - spentCents : null;
    const percentUsed = budgetCents !== null && budgetCents > 0 ? Math.round((spentCents / budgetCents) * 100) : null;
    return {
      category,
      label: SPENDING_CATEGORY_LABELS[category],
      spentCents,
      budgetCents,
      remainingCents,
      percentUsed,
      overBudget: budgetCents !== null && spentCents > budgetCents,
    };
  });
}
