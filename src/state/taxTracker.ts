import {
  LHDN_CATEGORY_BY_ID,
  LHDN_RELIEF_CATEGORIES,
  type LhdnReliefCategoryId,
  type MalaysiaTaxYearSummary,
  type TaxReceiptInput,
  type TaxYearConfigInput,
} from '@/src/utils/malaysiaTax';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';

export const TAX_TRACKER_KEY = 'lifecalc.taxTracker';

/** Toggle to true to show the Tax & LHDN Finance tab and Salary LHDN estimator panel again. */
export const SHOW_TAX_AND_LHDN = false;

export type TaxReceipt = TaxReceiptInput;
export type TaxYearConfig = TaxYearConfigInput;

export interface TaxTrackerState {
  selectedYear: number;
  years: Record<string, TaxYearConfig>;
  receipts: TaxReceipt[];
}

export const DEFAULT_TAX_TRACKER_STATE: TaxTrackerState = {
  selectedYear: new Date().getFullYear(),
  years: {},
  receipts: [],
};

const VALID_CATEGORY_IDS = new Set<string>(LHDN_RELIEF_CATEGORIES.map(c => c.id));
const ISO_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const YEAR_KEY_RE = /^20\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE_RE.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}

export function isValidTaxCategory(value: unknown): value is LhdnReliefCategoryId {
  return typeof value === 'string' && VALID_CATEGORY_IDS.has(value);
}

export function createTaxReceiptId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tax-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createTaxReceipt(params: {
  taxYear: number;
  category: LhdnReliefCategoryId;
  title: string;
  amount: number;
  date?: string;
  merchant?: string;
  note?: string;
  now?: Date;
}): TaxReceipt {
  const now = params.now ?? new Date();
  const safeDate = isValidIsoDate(params.date) ? params.date : getLocalDateIso(now);
  const cleanAmount = Number.isFinite(params.amount) ? Math.max(0, Math.round(params.amount * 100) / 100) : 0;
  const merchant = params.merchant?.trim().slice(0, 100);
  const note = params.note?.trim().slice(0, 240);
  return {
    id: createTaxReceiptId(),
    taxYear: Number.isInteger(params.taxYear) && params.taxYear >= 2020 && params.taxYear <= 2040
      ? params.taxYear
      : now.getFullYear(),
    category: params.category,
    title: params.title.trim().slice(0, 140),
    amount: cleanAmount,
    date: safeDate,
    ...(merchant ? { merchant } : {}),
    ...(note ? { note } : {}),
    createdAt: now.toISOString(),
  };
}

export function normalizeTaxTrackerState(value: unknown): TaxTrackerState {
  if (!isRecord(value)) return DEFAULT_TAX_TRACKER_STATE;
  const currentYear = new Date().getFullYear();
  const selectedYear = typeof value.selectedYear === 'number'
    && Number.isInteger(value.selectedYear)
    && value.selectedYear >= 2020
    && value.selectedYear <= 2040
    ? value.selectedYear
    : currentYear;

  const years: Record<string, TaxYearConfig> = {};
  if (isRecord(value.years)) {
    for (const [yearKey, rawCfg] of Object.entries(value.years)) {
      if (!YEAR_KEY_RE.test(yearKey) || !isRecord(rawCfg)) continue;
      const cfg: TaxYearConfig = {};
      if (typeof rawCfg.annualGrossOverride === 'number' && Number.isFinite(rawCfg.annualGrossOverride) && rawCfg.annualGrossOverride >= 0) {
        cfg.annualGrossOverride = Math.round(rawCfg.annualGrossOverride * 100) / 100;
      }
      if (typeof rawCfg.bonusAmount === 'number' && Number.isFinite(rawCfg.bonusAmount) && rawCfg.bonusAmount >= 0) {
        cfg.bonusAmount = Math.round(rawCfg.bonusAmount * 100) / 100;
      }
      if (typeof rawCfg.pcbPaidYtd === 'number' && Number.isFinite(rawCfg.pcbPaidYtd) && rawCfg.pcbPaidYtd >= 0) {
        cfg.pcbPaidYtd = Math.round(rawCfg.pcbPaidYtd * 100) / 100;
      }
      if (typeof rawCfg.autoIncludeSalaryStatutory === 'boolean') {
        cfg.autoIncludeSalaryStatutory = rawCfg.autoIncludeSalaryStatutory;
      }
      if (Object.keys(cfg).length > 0) {
        years[yearKey] = cfg;
      }
    }
  }

  const seenIds = new Set<string>();
  const receipts: TaxReceipt[] = [];
  if (Array.isArray(value.receipts)) {
    for (const item of value.receipts) {
      if (!isRecord(item)) continue;
      if (typeof item.id !== 'string' || !item.id || seenIds.has(item.id)) continue;
      if (typeof item.taxYear !== 'number' || !Number.isInteger(item.taxYear) || item.taxYear < 2020 || item.taxYear > 2040) continue;
      if (!isValidTaxCategory(item.category)) continue;
      if (typeof item.title !== 'string' || !item.title.trim()) continue;
      if (typeof item.amount !== 'number' || !Number.isFinite(item.amount) || item.amount < 0) continue;
      if (!isValidIsoDate(item.date)) continue;
      seenIds.add(item.id);
      const merchant = typeof item.merchant === 'string' && item.merchant.trim() ? item.merchant.trim().slice(0, 100) : undefined;
      const note = typeof item.note === 'string' && item.note.trim() ? item.note.trim().slice(0, 240) : undefined;
      const createdAt = typeof item.createdAt === 'string' && Number.isFinite(Date.parse(item.createdAt))
        ? item.createdAt
        : `${item.date}T00:00:00.000Z`;
      receipts.push({
        id: item.id,
        taxYear: item.taxYear,
        category: item.category,
        title: item.title.trim().slice(0, 140),
        amount: Math.round(item.amount * 100) / 100,
        date: item.date,
        ...(merchant ? { merchant } : {}),
        ...(note ? { note } : {}),
        createdAt,
      });
    }
  }

  return { selectedYear, years, receipts };
}

export function isTaxTrackerState(value: unknown): value is TaxTrackerState {
  if (!isRecord(value)) return false;
  if (typeof value.selectedYear !== 'number' || !Number.isInteger(value.selectedYear) || value.selectedYear < 2020 || value.selectedYear > 2040) {
    return false;
  }
  if (!isRecord(value.years) || !Array.isArray(value.receipts)) return false;
  for (const [yearKey, rawCfg] of Object.entries(value.years)) {
    if (!YEAR_KEY_RE.test(yearKey) || !isRecord(rawCfg)) return false;
    for (const numKey of ['annualGrossOverride', 'bonusAmount', 'pcbPaidYtd'] as const) {
      const numVal = rawCfg[numKey];
      if (numVal !== undefined && (typeof numVal !== 'number' || !Number.isFinite(numVal) || numVal < 0)) return false;
    }
    if (rawCfg.autoIncludeSalaryStatutory !== undefined && typeof rawCfg.autoIncludeSalaryStatutory !== 'boolean') return false;
  }
  const seenIds = new Set<string>();
  for (const item of value.receipts) {
    if (!isRecord(item)) return false;
    if (typeof item.id !== 'string' || !item.id || seenIds.has(item.id)) return false;
    if (typeof item.taxYear !== 'number' || !Number.isInteger(item.taxYear) || item.taxYear < 2020 || item.taxYear > 2040) return false;
    if (!isValidTaxCategory(item.category)) return false;
    if (typeof item.title !== 'string' || !item.title.trim()) return false;
    if (typeof item.amount !== 'number' || !Number.isFinite(item.amount) || item.amount < 0) return false;
    if (!isValidIsoDate(item.date)) return false;
    if (item.merchant !== undefined && typeof item.merchant !== 'string') return false;
    if (item.note !== undefined && typeof item.note !== 'string') return false;
    seenIds.add(item.id);
  }
  return true;
}

export function formatTaxYearSummaryText(summary: MalaysiaTaxYearSummary, receipts: readonly TaxReceipt[]): string {
  const lines = [
    `Malaysia LHDN Tax Summary — YA ${summary.taxYear}`,
    `Total Annual Income: ${formatCurrency(summary.totalAnnualIncome)}`,
    `Total Tax Reliefs (incl. RM9,000 self): ${formatCurrency(summary.totalReliefs)}`,
    `Chargeable Income: ${formatCurrency(summary.chargeableIncome)}`,
    `Marginal Tax Bracket: ${(summary.marginalRate * 100).toFixed(0)}%`,
    `Estimated Annual Tax: ${formatCurrency(summary.estimatedAnnualTax)}`,
    `Estimated Tax Saved by Reliefs: ${formatCurrency(summary.totalTaxSavedByReliefs)}`,
    '',
    'Relief Breakdown:',
    ...summary.categories
      .filter(c => c.claimedAmount > 0 || c.receiptCount > 0)
      .map(c => {
        const capLabel = c.meta.cap === null ? 'Rebate' : `Cap ${formatCurrency(c.meta.cap)}`;
        return `- ${c.meta.label}: ${formatCurrency(c.claimedAmount)} (${capLabel}, Est. tax saved ${formatCurrency(c.estimatedTaxSaved)})`;
      }),
  ];
  const yearReceipts = receipts
    .filter(r => r.taxYear === summary.taxYear)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (yearReceipts.length > 0) {
    lines.push('', `Receipts (${yearReceipts.length}):`);
    for (const r of yearReceipts) {
      const cat = LHDN_CATEGORY_BY_ID[r.category]?.shortLabel ?? r.category;
      lines.push(`- ${r.date} | ${cat} | ${r.title}${r.merchant ? ` (${r.merchant})` : ''}: ${formatCurrency(r.amount)}`);
    }
  }
  return lines.join('\n');
}
