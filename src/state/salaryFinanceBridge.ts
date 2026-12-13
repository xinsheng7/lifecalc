import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { DEFAULT_SALARY_STATE, normalizeSalaryState, SALARY_STORAGE_KEY } from '@/src/state/salary';
import type { SalaryRecord, SalaryState } from '@/src/state/salary';
import { getStorageClient, saveStorageBatch } from '@/src/state/storageClient';
import type { FinanceState } from '@/src/types/finance';
import { getLocalDateIso } from '@/src/utils/formatters';
import { isFinanceLedger, moneyToCents, postTransaction, prepareFinanceWrite, transactionAccount } from '@/src/utils/transactionLedger';

export interface PostSalaryParams {
  recordId: string;
  cashAccountId: string;
  epfHoldingId?: string;
  epfAddition: number;
  postDate: string;
}

export function applySalaryPostToFinance(params: {
  finance: FinanceState;
  salaryState: SalaryState;
  recordId: string;
  cashAccountId: string;
  epfHoldingId?: string;
  epfAddition: number;
  postDate: string;
  today?: string;
  now?: Date;
}): { nextFinance: FinanceState; nextSalaryState: SalaryState; record: SalaryRecord } {
  const today = params.today ?? getLocalDateIso(params.now);
  const now = params.now ?? new Date();
  const record = params.salaryState.records.find(r => r.id === params.recordId);
  if (!record) throw new Error('Salary record not found.');
  if (record.postedToFinanceAt) throw new Error('This salary record was already posted to Finance.');

  const netAmount = Math.round(record.amount * 100) / 100;
  const epfAmount = Math.max(0, Math.round(params.epfAddition * 100) / 100);
  if (netAmount <= 0 && epfAmount <= 0) throw new Error('Enter a positive salary or EPF contribution to post.');

  let nextFinance = params.finance;
  const cashAccount = nextFinance.holdings.find(h => h.id === params.cashAccountId && transactionAccount(h));
  if (netAmount > 0 && !cashAccount) throw new Error('Choose a flexible cash account for the salary deposit.');

  if (netAmount > 0 && cashAccount) {
    if (isFinanceLedger(nextFinance.ledger)) {
      if (params.postDate < nextFinance.ledger.cutoverDate || params.postDate > today) {
        throw new Error(`Post date must be between ${nextFinance.ledger.cutoverDate} and ${today}.`);
      }
      nextFinance = postTransaction(nextFinance, {
        id: `salary:${record.id}`,
        kind: 'income',
        accountId: cashAccount.id,
        amountCents: moneyToCents(netAmount),
        date: params.postDate,
        description: `Salary (${record.month})${record.note ? ` · ${record.note}` : ''}`.slice(0, 250),
      }, today, now);
    } else {
      nextFinance = {
        ...nextFinance,
        holdings: nextFinance.holdings.map(h => h.id === cashAccount.id
          ? { ...h, balance: Math.round((h.balance + netAmount) * 100) / 100 }
          : h),
      };
    }
  }

  if (epfAmount > 0 && params.epfHoldingId) {
    const epfHolding = nextFinance.holdings.find(h => h.id === params.epfHoldingId && h.isEpf);
    if (!epfHolding) throw new Error('Selected EPF account was not found.');
    const withEpf: FinanceState = {
      ...nextFinance,
      holdings: nextFinance.holdings.map(h => h.id === epfHolding.id
        ? { ...h, balance: Math.round((h.balance + epfAmount) * 100) / 100 }
        : h),
    };
    nextFinance = prepareFinanceWrite(nextFinance, withEpf, today, now);
  }

  const stamped: SalaryRecord = { ...record, postedToFinanceAt: now.toISOString() };
  const nextSalaryState: SalaryState = {
    ...params.salaryState,
    records: params.salaryState.records.map(r => r.id === record.id ? stamped : r),
  };

  return { nextFinance, nextSalaryState, record: stamped };
}

export async function commitSalaryToFinance(params: PostSalaryParams): Promise<{ saved: boolean; record: SalaryRecord }> {
  const commit = async () => {
    const client = getStorageClient();
    const rawFinance = client.read('lifecalc.finance');
    const rawSalary = client.read(SALARY_STORAGE_KEY);
    const finance = rawFinance === null ? DEFAULT_FINANCE_STATE : normalizeFinanceState(JSON.parse(rawFinance));
    const salaryState = rawSalary === null ? DEFAULT_SALARY_STATE : normalizeSalaryState(JSON.parse(rawSalary));
    const result = applySalaryPostToFinance({ ...params, finance, salaryState });
    const saved = await saveStorageBatch({
      'lifecalc.finance': result.nextFinance,
      [SALARY_STORAGE_KEY]: result.nextSalaryState,
    });
    return { saved, record: result.record };
  };
  return navigator.locks ? navigator.locks.request('lifecalc-finance-edits', commit) : commit();
}
