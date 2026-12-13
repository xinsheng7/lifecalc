import type { FinanceState, SpendingCategory } from '@/src/types/finance';
import { inferSpendingCategory, isLedgerDate, moneyToCents, postTransaction, prepareFinanceWrite } from '@/src/utils/transactionLedger';

export type BankCsvFormat = 'auto' | 'maybank' | 'cimb' | 'tng' | 'mae';

export interface ParsedBankCsvRow {
  rowIndex: number;
  date: string; // YYYY-MM-DD
  description: string;
  kind: 'expense' | 'income';
  amountCents: number;
  category: SpendingCategory;
  duplicate: boolean;
  outOfRange: boolean;
  selected: boolean;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const cleaned = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"' && cleaned[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(v => v !== '')) rows.push(row);
  return rows;
}

export function parseBankDate(raw: string): string | null {
  const value = raw.trim().split(/\s+/)[0].replace(/,/g, '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && isLedgerDate(value)) return value;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw.trim());
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    const iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
    if (isLedgerDate(iso)) return iso;
  }
  const dMonY = /^(\d{1,2})[\s-]([A-Za-z]{3})[\s-](\d{4})/.exec(raw.trim());
  if (dMonY) {
    const month = MONTH_MAP[dMonY[2].toLowerCase()];
    if (month) {
      const iso = `${dMonY[3]}-${String(month).padStart(2, '0')}-${dMonY[1].padStart(2, '0')}`;
      if (isLedgerDate(iso)) return iso;
    }
  }
  return null;
}

function parseMoneyCell(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '--') return null;
  const negative = /^\(.*\)$/.test(trimmed) || /^-/.test(trimmed) || /\bDR\b/i.test(trimmed);
  const cleaned = trimmed.replace(/[()RMrm,\s]|DR|CR/gi, '').replace(/^[+-]/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const cents = moneyToCents(Number(cleaned));
  if (cents <= 0) return null;
  return negative ? -cents : cents;
}

export function parseBankCsv(
  csvText: string,
  format: BankCsvFormat,
  finance: FinanceState,
  accountId: string,
  today: string,
): ParsedBankCsvRow[] {
  const rows = parseCsvLines(csvText);
  if (!rows.length) return [];

  const headerIndex = rows.findIndex(r =>
    r.some(c => /date/i.test(c))
    && r.some(c => /(desc|detail|merchant|particular|remark|transaction|reference)/i.test(c) || /(amount|debit|credit|withdrawal|deposit)/i.test(c)),
  );

  const headers = headerIndex >= 0 ? rows[headerIndex].map(h => h.toLowerCase()) : [];
  const dataRows = headerIndex >= 0 ? rows.slice(headerIndex + 1) : rows;

  const findCol = (patterns: RegExp[]) => headers.findIndex(h => patterns.some(p => p.test(h)));
  let dateCol = findCol([/transaction date/i, /^date/i, /posting date/i, /time/i]);
  let descCol = findCol([/description/i, /transaction details?/i, /merchant/i, /particular/i, /reference/i, /details/i, /remark/i]);
  const debitCol = findCol([/debit/i, /withdrawal/i, /money out/i, /outflow/i, /paid out/i]);
  const creditCol = findCol([/credit/i, /deposit/i, /money in/i, /inflow/i, /paid in/i]);
  let amountCol = findCol([/amount/i, /value/i, /rm/i]);
  const typeCol = findCol([/type/i, /dr\/cr/i, /status/i]);

  if (dateCol < 0) dateCol = 0;
  if (descCol < 0) descCol = format === 'tng' ? 2 : 1;
  if (debitCol < 0 && creditCol < 0 && amountCol < 0) amountCol = 2;

  const reversedIds = new Set(finance.ledger?.entries.filter(e => e.kind === 'reversal').map(e => e.reversesId) ?? []);
  const existingEntries = (finance.ledger?.entries ?? []).filter(e => e.kind !== 'reversal' && !reversedIds.has(e.id));
  const cutover = finance.ledger?.cutoverDate ?? today;

  const parsed: ParsedBankCsvRow[] = [];
  dataRows.forEach((cols, idx) => {
    const date = parseBankDate(cols[dateCol] ?? '');
    if (!date) return;
    const rawDesc = (cols[descCol] ?? '').replace(/\s+/g, ' ').trim() || `Bank entry #${idx + 1}`;
    let kind: 'expense' | 'income' = 'expense';
    let amountCents = 0;

    if (debitCol >= 0 || creditCol >= 0) {
      const debit = debitCol >= 0 ? parseMoneyCell(cols[debitCol] ?? '') : null;
      const credit = creditCol >= 0 ? parseMoneyCell(cols[creditCol] ?? '') : null;
      if (debit && Math.abs(debit) > 0) {
        kind = 'expense';
        amountCents = Math.abs(debit);
      } else if (credit && Math.abs(credit) > 0) {
        kind = 'income';
        amountCents = Math.abs(credit);
      }
    } else if (amountCol >= 0) {
      const val = parseMoneyCell(cols[amountCol] ?? '');
      if (!val) return;
      const typeCell = typeCol >= 0 ? (cols[typeCol] ?? '').toLowerCase() : '';
      const isCredit = val > 0 && (/\b(cr|credit|receive|refund|top ?up|reload|cashback|interest|salary|in)\b/i.test(typeCell) || (format !== 'tng' && format !== 'mae' && !cols[amountCol].includes('-')));
      if (format === 'tng' || format === 'mae' || cols[amountCol].includes('-') || /\(.*\)/.test(cols[amountCol])) {
        kind = val < 0 || /\b(payment|pay|transfer out|spend|debit|dr)\b/i.test(typeCell) ? 'expense' : 'income';
      } else {
        kind = isCredit && !/\b(dr|debit|payment|purchase|spend)\b/i.test(typeCell) ? 'income' : 'expense';
      }
      amountCents = Math.abs(val);
    }

    if (!amountCents) return;
    const signedDelta = kind === 'expense' ? -amountCents : amountCents;
    const normDesc = rawDesc.toLowerCase().replace(/[^a-z0-9]/g, '');
    const duplicate = existingEntries.some(entry =>
      entry.date === date
      && entry.legs.some(leg => leg.accountId === accountId && leg.deltaCents === signedDelta)
      && (entry.description.toLowerCase().replace(/[^a-z0-9]/g, '') === normDesc || normDesc.length >= 6 && entry.description.toLowerCase().replace(/[^a-z0-9]/g, '').includes(normDesc.slice(0, 10))),
    );
    const outOfRange = date < cutover || date > today;
    parsed.push({
      rowIndex: idx,
      date,
      description: rawDesc.slice(0, 250),
      kind,
      amountCents,
      category: kind === 'expense' ? inferSpendingCategory(rawDesc) : 'other',
      duplicate,
      outOfRange,
      selected: !duplicate && !outOfRange,
    });
  });

  return parsed;
}

export function applyImportedCsvRows(
  finance: FinanceState,
  accountId: string,
  rows: ParsedBankCsvRow[],
  today: string,
  now = new Date(),
): { nextFinance: FinanceState; importedCount: number } {
  const chosen = rows.filter(r => r.selected && !r.outOfRange && r.amountCents > 0);
  if (!chosen.length) throw new Error('Select at least one valid row within the ledger date range to import.');
  let next = finance;
  for (const row of chosen) {
    next = postTransaction(next, {
      id: `csv:${crypto.randomUUID()}`,
      kind: row.kind,
      accountId,
      amountCents: row.amountCents,
      date: row.date,
      description: row.description,
      ...(row.kind === 'expense' ? { category: row.category } : {}),
    }, today, now);
  }
  return { nextFinance: prepareFinanceWrite(finance, next, today, now), importedCount: chosen.length };
}
