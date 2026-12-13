export interface MalaysiaTaxReliefs {
  lifestyle: number; // max RM2,500
  medical: number; // max RM10,000
  sspn: number; // max RM8,000
  evAndSport: number; // max RM2,500 (EV charging) + RM1,000 (sport) -> combined tracker up to RM3,500
  zakat: number; // direct 100% tax rebate
}

export interface MalaysiaStatutoryInput {
  grossMonthly: number;
  epfEmployeePercent?: number; // default 11%
  epfEmployerPercent?: number; // default auto (13% <= RM5,000, 12% > RM5,000)
  reliefs?: Partial<MalaysiaTaxReliefs>;
}

export interface MalaysiaStatutoryResult {
  grossMonthly: number;
  epfEmployee: number;
  epfEmployer: number;
  epfTotal: number;
  socsoEmployee: number;
  socsoEmployer: number;
  eisEmployee: number;
  eisEmployer: number;
  estimatedAnnualGross: number;
  estimatedAnnualTax: number;
  estimatedMonthlyPcb: number;
  estimatedNetMonthly: number;
  chargeableIncome: number;
  totalReliefs: number;
  cappedReliefs: {
    individual: number;
    epf: number;
    lifestyle: number;
    medical: number;
    sspn: number;
    evAndSport: number;
  };
}

export const DEFAULT_TAX_RELIEFS: MalaysiaTaxReliefs = {
  lifestyle: 0,
  medical: 0,
  sspn: 0,
  evAndSport: 0,
  zakat: 0,
};

// Resident individual progressive brackets (YA 2024/2025/2026 LHDN schedule).
const LHDN_BRACKETS: Array<{ upTo: number; rate: number }> = [
  { upTo: 5_000, rate: 0 },
  { upTo: 20_000, rate: 0.01 },
  { upTo: 35_000, rate: 0.03 },
  { upTo: 50_000, rate: 0.06 },
  { upTo: 70_000, rate: 0.11 },
  { upTo: 100_000, rate: 0.19 },
  { upTo: 400_000, rate: 0.25 },
  { upTo: 600_000, rate: 0.26 },
  { upTo: 2_000_000, rate: 0.28 },
  { upTo: Infinity, rate: 0.30 },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

export function calculateProgressiveLhdnTax(chargeableIncome: number): number {
  if (!Number.isFinite(chargeableIncome) || chargeableIncome <= 0) return 0;
  let remaining = chargeableIncome;
  let prevCap = 0;
  let tax = 0;
  for (const bracket of LHDN_BRACKETS) {
    if (remaining <= 0) break;
    const width = bracket.upTo === Infinity ? remaining : Math.min(remaining, bracket.upTo - prevCap);
    tax += width * bracket.rate;
    remaining -= width;
    prevCap = bracket.upTo;
  }
  return round2(tax);
}

export function getLhdnMarginalRate(chargeableIncome: number): number {
  if (!Number.isFinite(chargeableIncome) || chargeableIncome <= 0) return 0;
  for (const bracket of LHDN_BRACKETS) {
    if (chargeableIncome <= bracket.upTo) return bracket.rate;
  }
  return 0.30;
}

export type LhdnReliefCategoryId =
  | 'lifestyle'
  | 'sports'
  | 'evCharging'
  | 'medicalSelf'
  | 'medicalParents'
  | 'sspn'
  | 'educationSelf'
  | 'epf'
  | 'lifeInsurance'
  | 'educationMedicalInsurance'
  | 'prs'
  | 'socso'
  | 'zakat';

export interface LhdnReliefCategoryMeta {
  id: LhdnReliefCategoryId;
  label: string;
  shortLabel: string;
  cap: number | null;
  isRebate?: boolean;
  examples: string;
}

export const LHDN_RELIEF_CATEGORIES: readonly LhdnReliefCategoryMeta[] = [
  {
    id: 'lifestyle',
    label: 'Lifestyle',
    shortLabel: 'Lifestyle',
    cap: 2500,
    examples: 'Books, PC, smartphone, tablet, home internet, personal courses',
  },
  {
    id: 'sports',
    label: 'Sports & fitness',
    shortLabel: 'Sports',
    cap: 1000,
    examples: 'Sports gear, gym membership, court rental, competition entry fees',
  },
  {
    id: 'evCharging',
    label: 'EV charging & green',
    shortLabel: 'EV charging',
    cap: 2500,
    examples: 'Home EV wallbox installation, EV charging subscriptions, composting machine',
  },
  {
    id: 'medicalSelf',
    label: 'Medical (self & spouse)',
    shortLabel: 'Medical self',
    cap: 10000,
    examples: 'Full checkup, dental, vaccination, serious illness, mental health consultation',
  },
  {
    id: 'medicalParents',
    label: 'Parents medical & care',
    shortLabel: 'Parents care',
    cap: 8000,
    examples: 'Parents medical treatment, dental, checkups, special needs, carer fees',
  },
  {
    id: 'sspn',
    label: 'SSPN net deposit',
    shortLabel: 'SSPN',
    cap: 8000,
    examples: 'Net annual deposits into Skim Simpanan Pendidikan Nasional',
  },
  {
    id: 'educationSelf',
    label: 'Self-education fees',
    shortLabel: 'Self-education',
    cap: 7000,
    examples: 'Approved degree, Masters, PhD, or upskilling courses',
  },
  {
    id: 'epf',
    label: 'EPF / KWSP contributions',
    shortLabel: 'EPF',
    cap: 4000,
    examples: 'Mandatory and voluntary employee EPF contributions',
  },
  {
    id: 'lifeInsurance',
    label: 'Life insurance / voluntary EPF',
    shortLabel: 'Life & voluntary EPF',
    cap: 3000,
    examples: 'Life insurance, family takaful, or additional voluntary EPF contributions',
  },
  {
    id: 'educationMedicalInsurance',
    label: 'Medical & education insurance',
    shortLabel: 'Medical insurance',
    cap: 4000,
    examples: 'Personal or family medical card and education insurance premiums',
  },
  {
    id: 'prs',
    label: 'PRS & deferred annuity',
    shortLabel: 'PRS',
    cap: 3000,
    examples: 'Private Retirement Scheme contributions and deferred annuity premiums',
  },
  {
    id: 'socso',
    label: 'SOCSO & EIS',
    shortLabel: 'SOCSO / EIS',
    cap: 350,
    examples: 'Employee PERKESO and EIS statutory contributions',
  },
  {
    id: 'zakat',
    label: 'Zakat / Fitrah',
    shortLabel: 'Zakat rebate',
    cap: null,
    isRebate: true,
    examples: '100% direct tax rebate against LHDN tax payable',
  },
] as const;

export const LHDN_CATEGORY_BY_ID: Record<LhdnReliefCategoryId, LhdnReliefCategoryMeta> = Object.fromEntries(
  LHDN_RELIEF_CATEGORIES.map(category => [category.id, category]),
) as Record<LhdnReliefCategoryId, LhdnReliefCategoryMeta>;

export interface TaxReceiptInput {
  id: string;
  taxYear: number;
  category: LhdnReliefCategoryId;
  title: string;
  amount: number;
  date: string;
  merchant?: string;
  note?: string;
  createdAt: string;
}

export interface TaxYearConfigInput {
  annualGrossOverride?: number;
  bonusAmount?: number;
  pcbPaidYtd?: number;
  autoIncludeSalaryStatutory?: boolean;
}

export interface TaxCategoryBreakdown {
  meta: LhdnReliefCategoryMeta;
  receiptTotal: number;
  autoStatutoryAmount: number;
  rawTotal: number;
  claimedAmount: number;
  remainingQuota: number | null;
  utilizationPercent: number;
  estimatedTaxSaved: number;
  potentialExtraSavings: number;
  receiptCount: number;
}

export interface MalaysiaTaxYearSummary {
  taxYear: number;
  incomeSource: 'manual' | 'salary-records' | 'salary-annualized' | 'none';
  annualGrossIncome: number;
  bonusAmount: number;
  totalAnnualIncome: number;
  salaryMonthsRecorded: number;
  individualRelief: number;
  totalOptionalReliefs: number;
  totalReliefs: number;
  chargeableIncome: number;
  marginalRate: number;
  effectiveRate: number;
  taxBeforeRebates: number;
  smallIncomeRebate: number;
  zakatRebate: number;
  estimatedAnnualTax: number;
  taxWithoutOptionalReliefs: number;
  totalTaxSavedByReliefs: number;
  potentialExtraSavings: number;
  pcbPaid: number;
  pcbSource: 'manual' | 'salary-records' | 'salary-estimated' | 'none';
  estimatedBalance: number; // positive = estimated refund, negative = estimated tax top-up
  daysLeftInYear: number;
  categories: TaxCategoryBreakdown[];
}

export interface TaxYearSalarySource {
  month: string;
  amount: number;
  grossAmount?: number;
  epfEmployee?: number;
  socsoEmployee?: number;
  eisEmployee?: number;
  pcb?: number;
}

export interface MonthlySalaryPcbEntry {
  month: string; // YYYY-MM
  incomeTotal: number;
  grossTotal: number;
  pcbAmount: number;
  pcbSource: 'recorded' | 'estimated';
  recordCount: number;
}

export interface SalaryPcbSummary {
  months: MonthlySalaryPcbEntry[];
  totalAccumulatedIncome: number;
  totalPcbPaid: number;
  latestMonth: string | null;
  latestMonthPcb: number;
  latestMonthPcbSource: 'recorded' | 'estimated' | 'none';
  recordedMonthsCount: number;
  estimatedMonthsCount: number;
  pcbSource: 'recorded' | 'mixed' | 'estimated' | 'none';
}

export function summarizeSalaryPcb(
  records: readonly TaxYearSalarySource[],
  reliefs?: Partial<MalaysiaTaxReliefs>,
  currentMonth?: string,
): SalaryPcbSummary {
  const byMonth = new Map<string, TaxYearSalarySource[]>();
  for (const record of records) {
    const existing = byMonth.get(record.month);
    if (existing) existing.push(record);
    else byMonth.set(record.month, [record]);
  }

  const months: MonthlySalaryPcbEntry[] = [...byMonth.entries()]
    .map(([month, monthRecords]) => {
      const incomeTotal = round2(monthRecords.reduce((sum, r) => sum + Math.max(0, r.amount), 0));
      const grossTotal = round2(monthRecords.reduce((sum, r) => sum + Math.max(0, r.grossAmount ?? r.amount), 0));
      const hasRecordedPcb = monthRecords.some(
        r => typeof r.pcb === 'number' && Number.isFinite(r.pcb) && r.pcb >= 0,
      );
      const pcbAmount = hasRecordedPcb
        ? round2(monthRecords.reduce((sum, r) => sum + (typeof r.pcb === 'number' && Number.isFinite(r.pcb) && r.pcb >= 0 ? r.pcb : 0), 0))
        : calculateMalaysiaStatutory({ grossMonthly: grossTotal, reliefs }).estimatedMonthlyPcb;
      return {
        month,
        incomeTotal,
        grossTotal,
        pcbAmount,
        pcbSource: hasRecordedPcb ? ('recorded' as const) : ('estimated' as const),
        recordCount: monthRecords.length,
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month));

  const totalAccumulatedIncome = round2(months.reduce((sum, entry) => sum + entry.incomeTotal, 0));
  const totalPcbPaid = round2(months.reduce((sum, entry) => sum + entry.pcbAmount, 0));
  const latestEntry = currentMonth
    ? (months.find(entry => entry.month === currentMonth) ?? months[0] ?? null)
    : (months[0] ?? null);
  const recordedMonthsCount = months.filter(entry => entry.pcbSource === 'recorded').length;
  const estimatedMonthsCount = months.length - recordedMonthsCount;
  const pcbSource: SalaryPcbSummary['pcbSource'] =
    months.length === 0
      ? 'none'
      : recordedMonthsCount === months.length
        ? 'recorded'
        : estimatedMonthsCount === months.length
          ? 'estimated'
          : 'mixed';

  return {
    months,
    totalAccumulatedIncome,
    totalPcbPaid,
    latestMonth: latestEntry?.month ?? null,
    latestMonthPcb: latestEntry?.pcbAmount ?? 0,
    latestMonthPcbSource: latestEntry?.pcbSource ?? 'none',
    recordedMonthsCount,
    estimatedMonthsCount,
    pcbSource,
  };
}

function computeNetTax(chargeableIncome: number, zakatRebate: number): {
  taxBeforeRebates: number;
  smallIncomeRebate: number;
  zakatApplied: number;
  netTax: number;
} {
  const safeChargeable = Math.max(0, chargeableIncome);
  const taxBeforeRebates = calculateProgressiveLhdnTax(safeChargeable);
  const smallIncomeRebate = safeChargeable > 0 && safeChargeable <= 35_000
    ? Math.min(taxBeforeRebates, 400)
    : 0;
  const afterSmallRebate = Math.max(0, taxBeforeRebates - smallIncomeRebate);
  const zakatApplied = round2(Math.min(afterSmallRebate, Math.max(0, zakatRebate)));
  const netTax = round2(Math.max(0, afterSmallRebate - zakatApplied));
  return { taxBeforeRebates, smallIncomeRebate, zakatApplied, netTax };
}

export function calculateMalaysiaTaxYearSummary(params: {
  taxYear: number;
  receipts: readonly TaxReceiptInput[];
  yearConfig?: TaxYearConfigInput;
  salaryRecords?: readonly TaxYearSalarySource[];
  salaryReliefs?: Partial<MalaysiaTaxReliefs>;
  now?: Date;
}): MalaysiaTaxYearSummary {
  const { taxYear, receipts, yearConfig = {}, salaryRecords = [], salaryReliefs, now = new Date() } = params;
  const yearPrefix = `${taxYear}-`;
  const yearSalary = salaryRecords.filter(r => r.month.startsWith(yearPrefix));
  const salaryMonths = new Set(yearSalary.map(r => r.month));
  const salaryMonthsRecorded = salaryMonths.size;

  const bonusAmount = round2(Math.max(0, Number.isFinite(yearConfig.bonusAmount) ? yearConfig.bonusAmount! : 0));
  let annualGrossIncome = 0;
  let incomeSource: MalaysiaTaxYearSummary['incomeSource'] = 'none';

  if (typeof yearConfig.annualGrossOverride === 'number' && Number.isFinite(yearConfig.annualGrossOverride) && yearConfig.annualGrossOverride >= 0) {
    annualGrossIncome = round2(yearConfig.annualGrossOverride);
    incomeSource = 'manual';
  } else if (yearSalary.length > 0) {
    const recordedSum = yearSalary.reduce((sum, r) => sum + (r.grossAmount ?? r.amount), 0);
    if (salaryMonthsRecorded >= 12) {
      annualGrossIncome = round2(recordedSum);
      incomeSource = 'salary-records';
    } else {
      annualGrossIncome = round2((recordedSum / Math.max(1, salaryMonthsRecorded)) * 12);
      incomeSource = 'salary-annualized';
    }
  }

  const totalAnnualIncome = round2(annualGrossIncome + bonusAmount);
  const autoStatutory = yearConfig.autoIncludeSalaryStatutory !== false;

  let autoEpf = 0;
  let autoSocso = 0;
  if (yearSalary.length > 0) {
    const recordedEpf = yearSalary.reduce((sum, r) => sum + (r.epfEmployee ?? 0), 0);
    const recordedSocso = yearSalary.reduce((sum, r) => sum + (r.socsoEmployee ?? 0) + (r.eisEmployee ?? 0), 0);
    if (autoStatutory) {
      autoEpf = recordedEpf > 0
        ? round2(recordedEpf)
        : (annualGrossIncome > 0 ? Math.ceil((annualGrossIncome / 12) * 0.11) * 12 : 0);
      autoSocso = recordedSocso > 0
        ? round2(recordedSocso)
        : (annualGrossIncome > 0 ? round2((Math.min(29.75, Math.min(annualGrossIncome / 12, 6000) * 0.005) + Math.min(11.9, Math.min(annualGrossIncome / 12, 6000) * 0.002)) * 12) : 0);
    }
  } else if (autoStatutory && annualGrossIncome > 0) {
    const monthlyEst = annualGrossIncome / 12;
    autoEpf = Math.ceil(monthlyEst * 0.11) * 12;
    const insured = Math.min(monthlyEst, 6000);
    autoSocso = round2((Math.min(29.75, insured * 0.005) + Math.min(11.9, insured * 0.002)) * 12);
  }

  const yearReceipts = receipts.filter(r => r.taxYear === taxYear);
  const byCat = new Map<LhdnReliefCategoryId, { total: number; count: number }>();
  for (const r of yearReceipts) {
    const cur = byCat.get(r.category) ?? { total: 0, count: 0 };
    cur.total = round2(cur.total + Math.max(0, r.amount));
    cur.count += 1;
    byCat.set(r.category, cur);
  }

  const individualRelief = 9000;
  const rawCategories = LHDN_RELIEF_CATEGORIES.map(meta => {
    const entry = byCat.get(meta.id) ?? { total: 0, count: 0 };
    const autoStatutoryAmount = meta.id === 'epf' ? autoEpf : meta.id === 'socso' ? autoSocso : 0;
    const rawTotal = round2(entry.total + autoStatutoryAmount);
    const claimedAmount = meta.cap === null ? rawTotal : round2(Math.min(meta.cap, rawTotal));
    const remainingQuota = meta.cap === null ? null : round2(Math.max(0, meta.cap - claimedAmount));
    const utilizationPercent = meta.cap === null
      ? (claimedAmount > 0 ? 100 : 0)
      : Math.min(100, Math.round((claimedAmount / meta.cap) * 100));
    return {
      meta,
      receiptTotal: entry.total,
      autoStatutoryAmount,
      rawTotal,
      claimedAmount,
      remainingQuota,
      utilizationPercent,
      receiptCount: entry.count,
    };
  });

  const totalOptionalReliefs = round2(
    rawCategories
      .filter(c => !c.meta.isRebate)
      .reduce((sum, c) => sum + c.claimedAmount, 0),
  );
  const zakatTotal = rawCategories.find(c => c.meta.id === 'zakat')?.claimedAmount ?? 0;

  const totalReliefs = round2(individualRelief + totalOptionalReliefs);
  const chargeableIncome = round2(Math.max(0, totalAnnualIncome - totalReliefs));
  const marginalRate = getLhdnMarginalRate(chargeableIncome);
  const net = computeNetTax(chargeableIncome, zakatTotal);
  const effectiveRate = totalAnnualIncome > 0 ? round2((net.netTax / totalAnnualIncome) * 100) : 0;

  // Baseline tax with only automatic RM9,000 individual relief (no optional reliefs or zakat)
  const baselineChargeable = round2(Math.max(0, totalAnnualIncome - individualRelief));
  const baselineNet = computeNetTax(baselineChargeable, 0);
  const totalTaxSavedByReliefs = round2(Math.max(0, baselineNet.netTax - net.netTax));

  // Per-category exact tax saved (removing just this category's relief) & potential extra savings (filling remaining cap)
  const categories: TaxCategoryBreakdown[] = rawCategories.map(cat => {
    if (cat.meta.isRebate) {
      const withoutThis = computeNetTax(chargeableIncome, 0);
      return {
        ...cat,
        estimatedTaxSaved: round2(Math.max(0, withoutThis.netTax - net.netTax)),
        potentialExtraSavings: 0,
      };
    }
    const withoutThis = computeNetTax(chargeableIncome + cat.claimedAmount, zakatTotal);
    const estimatedTaxSaved = round2(Math.max(0, withoutThis.netTax - net.netTax));
    const withRemaining = cat.remainingQuota && cat.remainingQuota > 0
      ? computeNetTax(Math.max(0, chargeableIncome - cat.remainingQuota), zakatTotal)
      : net;
    const potentialExtraSavings = round2(Math.max(0, net.netTax - withRemaining.netTax));
    return {
      ...cat,
      estimatedTaxSaved,
      potentialExtraSavings,
    };
  });

  // Aggregate potential extra savings if ALL remaining capped quotas were claimed
  const totalRemainingQuota = rawCategories
    .filter(c => !c.meta.isRebate && c.remainingQuota !== null)
    .reduce((sum, c) => sum + (c.remainingQuota ?? 0), 0);
  const bestCaseNet = computeNetTax(Math.max(0, chargeableIncome - totalRemainingQuota), zakatTotal);
  const potentialExtraSavings = round2(Math.max(0, net.netTax - bestCaseNet.netTax));

  let pcbPaid = 0;
  let pcbSource: MalaysiaTaxYearSummary['pcbSource'] = 'none';
  if (typeof yearConfig.pcbPaidYtd === 'number' && Number.isFinite(yearConfig.pcbPaidYtd) && yearConfig.pcbPaidYtd >= 0) {
    pcbPaid = round2(yearConfig.pcbPaidYtd);
    pcbSource = 'manual';
  } else if (yearSalary.length > 0) {
    const yearPcb = summarizeSalaryPcb(yearSalary, salaryReliefs);
    if (yearPcb.totalPcbPaid > 0) {
      pcbPaid = yearPcb.totalPcbPaid;
      pcbSource = yearPcb.pcbSource === 'recorded' ? 'salary-records' : 'salary-estimated';
    }
  }

  const estimatedBalance = round2(pcbPaid - net.netTax);

  const endOfYearUtc = Date.UTC(taxYear, 11, 31, 23, 59, 59);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeftInYear = Math.max(0, Math.ceil((endOfYearUtc - todayUtc) / 86_400_000));

  return {
    taxYear,
    incomeSource,
    annualGrossIncome,
    bonusAmount,
    totalAnnualIncome,
    salaryMonthsRecorded,
    individualRelief,
    totalOptionalReliefs,
    totalReliefs,
    chargeableIncome,
    marginalRate,
    effectiveRate,
    taxBeforeRebates: net.taxBeforeRebates,
    smallIncomeRebate: net.smallIncomeRebate,
    zakatRebate: net.zakatApplied,
    estimatedAnnualTax: net.netTax,
    taxWithoutOptionalReliefs: baselineNet.netTax,
    totalTaxSavedByReliefs,
    potentialExtraSavings,
    pcbPaid,
    pcbSource,
    estimatedBalance,
    daysLeftInYear,
    categories,
  };
}

export function mapTaxSummaryToSalaryReliefs(summary: MalaysiaTaxYearSummary): MalaysiaTaxReliefs {
  const byId = Object.fromEntries(summary.categories.map(c => [c.meta.id, c.claimedAmount])) as Record<LhdnReliefCategoryId, number>;
  return {
    lifestyle: Math.min(2500, byId.lifestyle ?? 0),
    medical: Math.min(10000, round2((byId.medicalSelf ?? 0) + (byId.medicalParents ?? 0))),
    sspn: Math.min(8000, byId.sspn ?? 0),
    evAndSport: Math.min(3500, round2((byId.evCharging ?? 0) + (byId.sports ?? 0))),
    zakat: byId.zakat ?? 0,
  };
}

export function calculateMalaysiaStatutory(input: MalaysiaStatutoryInput): MalaysiaStatutoryResult {
  const gross = Math.max(0, Number.isFinite(input.grossMonthly) ? input.grossMonthly : 0);
  const empRate = input.epfEmployeePercent ?? 11;
  const erRate = input.epfEmployerPercent ?? (gross <= 5000 ? 13 : 12);

  // KWSP Third Schedule rounds contributions up to the nearest ringgit for ordinary ranges.
  const epfEmployee = gross > 0 ? Math.ceil(gross * (empRate / 100)) : 0;
  const epfEmployer = gross > 0 ? Math.ceil(gross * (erRate / 100)) : 0;
  const epfTotal = epfEmployee + epfEmployer;

  // PERKESO & SIP wage ceiling RM6,000/month.
  const insuredWage = Math.min(gross, 6000);
  const socsoEmployee = gross > 0 ? round2(Math.min(29.75, insuredWage * 0.005)) : 0;
  const socsoEmployer = gross > 0 ? round2(Math.min(104.15, insuredWage * 0.0175)) : 0;
  const eisEmployee = gross > 0 ? round2(Math.min(11.9, insuredWage * 0.002)) : 0;
  const eisEmployer = eisEmployee;

  const r = input.reliefs ?? {};
  const individual = 9000;
  const annualEpfEmployee = epfEmployee * 12;
  const epfRelief = Math.min(4000, annualEpfEmployee);
  const lifestyle = Math.min(2500, Math.max(0, r.lifestyle ?? 0));
  const medical = Math.min(10000, Math.max(0, r.medical ?? 0));
  const sspn = Math.min(8000, Math.max(0, r.sspn ?? 0));
  const evAndSport = Math.min(3500, Math.max(0, r.evAndSport ?? 0));
  const zakat = Math.max(0, r.zakat ?? 0);

  const totalReliefs = round2(individual + epfRelief + lifestyle + medical + sspn + evAndSport);
  const estimatedAnnualGross = round2(gross * 12);
  const chargeableIncome = round2(Math.max(0, estimatedAnnualGross - totalReliefs));

  let annualTax = calculateProgressiveLhdnTax(chargeableIncome);
  if (chargeableIncome > 0 && chargeableIncome <= 35_000) {
    annualTax = Math.max(0, annualTax - 400);
  }
  annualTax = round2(Math.max(0, annualTax - zakat));

  const estimatedMonthlyPcb = round2(annualTax / 12);
  const estimatedNetMonthly = round2(Math.max(0, gross - epfEmployee - socsoEmployee - eisEmployee - estimatedMonthlyPcb));

  return {
    grossMonthly: round2(gross),
    epfEmployee,
    epfEmployer,
    epfTotal,
    socsoEmployee,
    socsoEmployer,
    eisEmployee,
    eisEmployer,
    estimatedAnnualGross,
    estimatedAnnualTax: annualTax,
    estimatedMonthlyPcb,
    estimatedNetMonthly,
    chargeableIncome,
    totalReliefs,
    cappedReliefs: { individual, epf: epfRelief, lifestyle, medical, sspn, evAndSport },
  };
}
