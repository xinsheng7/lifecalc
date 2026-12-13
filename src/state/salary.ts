import { getLocalDateIso } from '@/src/utils/formatters';
import type { MalaysiaTaxReliefs } from '@/src/utils/malaysiaTax';

export const SALARY_STORAGE_KEY = 'lifecalc.salaryRecords';
export const QUICK_ADD_SALARY_AMOUNT = 5100;

export interface SalaryRecord {
  id: string;
  month: string; // YYYY-MM
  amount: number;
  note: string;
  recordedAt: string; // ISO timestamp
  grossAmount?: number;
  epfEmployee?: number;
  epfEmployer?: number;
  socsoEmployee?: number;
  eisEmployee?: number;
  pcb?: number;
  postedToFinanceAt?: string;
}

export interface SalaryState {
  records: SalaryRecord[];
  taxReliefs?: MalaysiaTaxReliefs;
}

export interface SalarySummary {
  sortedRecords: SalaryRecord[];
  totalAccumulated: number;
  latestMonth: string | null;
  monthlySalaryAmount: number;
  latestMonthCount: number;
  distinctMonthsCount: number;
}

export const DEFAULT_SALARY_STATE: SalaryState = {
  records: [],
};

const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidSalaryMonth(value: unknown): value is string {
  return typeof value === 'string' && MONTH_KEY_RE.test(value);
}

export function getCurrentSalaryMonth(date = new Date()): string {
  return getLocalDateIso(date).slice(0, 7);
}

export function formatSalaryMonth(month: string): string {
  if (!isValidSalaryMonth(month)) return month;
  const [year, monthPart] = month.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, monthPart - 1, 1));
  return new Intl.DateTimeFormat('en-MY', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(parsed);
}

export function createSalaryRecordId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `salary-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createSalaryRecord(
  amount: number,
  month = getCurrentSalaryMonth(),
  note = '',
  now = new Date(),
): SalaryRecord {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100) / 100) : 0;
  const safeMonth = isValidSalaryMonth(month) ? month : getCurrentSalaryMonth(now);
  return {
    id: createSalaryRecordId(),
    month: safeMonth,
    amount: safeAmount,
    note: note.trim(),
    recordedAt: now.toISOString(),
  };
}

export function normalizeSalaryState(value: unknown): SalaryState {
  if (!value || typeof value !== 'object' || !Array.isArray((value as SalaryState).records)) {
    return DEFAULT_SALARY_STATE;
  }
  const raw = value as Partial<SalaryState>;
  const seenIds = new Set<string>();
  const records = raw.records!.flatMap((entry): SalaryRecord[] => {
    if (!entry || typeof entry !== 'object') return [];
    const candidate = entry as Partial<SalaryRecord>;
    if (typeof candidate.id !== 'string' || !candidate.id || seenIds.has(candidate.id)) return [];
    if (!isValidSalaryMonth(candidate.month)) return [];
    if (typeof candidate.amount !== 'number' || !Number.isFinite(candidate.amount)) return [];
    seenIds.add(candidate.id);
    const recordedAt =
      typeof candidate.recordedAt === 'string' && Number.isFinite(Date.parse(candidate.recordedAt))
        ? candidate.recordedAt
        : `${candidate.month}-01T00:00:00.000Z`;
    const optNum = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
    const grossAmount = optNum(candidate.grossAmount);
    const epfEmployee = optNum(candidate.epfEmployee);
    const epfEmployer = optNum(candidate.epfEmployer);
    const socsoEmployee = optNum(candidate.socsoEmployee);
    const eisEmployee = optNum(candidate.eisEmployee);
    const pcb = optNum(candidate.pcb);
    const postedToFinanceAt = typeof candidate.postedToFinanceAt === 'string' && Number.isFinite(Date.parse(candidate.postedToFinanceAt))
      ? candidate.postedToFinanceAt
      : undefined;
    return [{
      id: candidate.id,
      month: candidate.month,
      amount: Math.max(0, Math.round(candidate.amount * 100) / 100),
      note: typeof candidate.note === 'string' ? candidate.note.trim() : '',
      recordedAt,
      ...(grossAmount !== undefined ? { grossAmount } : {}),
      ...(epfEmployee !== undefined ? { epfEmployee } : {}),
      ...(epfEmployer !== undefined ? { epfEmployer } : {}),
      ...(socsoEmployee !== undefined ? { socsoEmployee } : {}),
      ...(eisEmployee !== undefined ? { eisEmployee } : {}),
      ...(pcb !== undefined ? { pcb } : {}),
      ...(postedToFinanceAt ? { postedToFinanceAt } : {}),
    }];
  });
  const reliefs = raw.taxReliefs && typeof raw.taxReliefs === 'object'
    ? {
        lifestyle: Math.max(0, Number(raw.taxReliefs.lifestyle) || 0),
        medical: Math.max(0, Number(raw.taxReliefs.medical) || 0),
        sspn: Math.max(0, Number(raw.taxReliefs.sspn) || 0),
        evAndSport: Math.max(0, Number(raw.taxReliefs.evAndSport) || 0),
        zakat: Math.max(0, Number(raw.taxReliefs.zakat) || 0),
      }
    : undefined;
  return { records, ...(reliefs ? { taxReliefs: reliefs } : {}) };
}

export function summarizeSalaryRecords(records: SalaryRecord[], currentMonth = getCurrentSalaryMonth()): SalarySummary {
  const sortedRecords = [...records].sort((a, b) => {
    const monthDiff = b.month.localeCompare(a.month);
    if (monthDiff !== 0) return monthDiff;
    return Date.parse(b.recordedAt) - Date.parse(a.recordedAt);
  });

  const totalAccumulated = Math.round(sortedRecords.reduce((sum, record) => sum + record.amount, 0) * 100) / 100;
  const months = new Set(sortedRecords.map(record => record.month));

  let latestMonth: string | null = null;
  if (sortedRecords.length > 0) {
    latestMonth = months.has(currentMonth) ? currentMonth : sortedRecords[0].month;
  }

  const latestMonthRecords = latestMonth ? sortedRecords.filter(record => record.month === latestMonth) : [];
  const monthlySalaryAmount =
    Math.round(latestMonthRecords.reduce((sum, record) => sum + record.amount, 0) * 100) / 100;

  return {
    sortedRecords,
    totalAccumulated,
    latestMonth,
    monthlySalaryAmount,
    latestMonthCount: latestMonthRecords.length,
    distinctMonthsCount: months.size,
  };
}
