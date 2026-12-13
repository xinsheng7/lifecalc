import type { ListItem } from '@/src/state/lists';

export const BUCKET_LIST_KEY = 'lifecalc.bucketList';

export type TeslaVariantId =
  | 'standard_rwd'
  | 'premium_rwd'
  | 'long_range_rwd'
  | 'performance_awd';

export type TeslaPaintId =
  | 'stealth_grey'
  | 'pearl_white'
  | 'diamond_black'
  | 'quicksilver'
  | 'ultra_red';

export interface TeslaModel3Variant {
  id: TeslaVariantId;
  name: string;
  shortName: string;
  basePriceMyr: number;
  drivetrain: string;
  motorOutputKw: number;
  horsepower: number;
  wltpRangeKm: number;
  zeroToHundredSec: number;
  annualRoadTaxMyr: number;
}

export interface TeslaPaintOption {
  id: TeslaPaintId;
  name: string;
  priceMyr: number;
}

export interface MalaysiaTeslaFees {
  orderFeeMyr: number;
  deliveryAdminFeeMyr: number;
  numberPlateFeeMyr: number;
  wallConnectorEstimateMyr: number;
}

export const TESLA_MODEL_3_MALAYSIA_FEES: MalaysiaTeslaFees = {
  orderFeeMyr: 1000,
  deliveryAdminFeeMyr: 500,
  numberPlateFeeMyr: 200,
  wallConnectorEstimateMyr: 3500,
};

export const TESLA_MODEL_3_VARIANTS: readonly TeslaModel3Variant[] = [
  {
    id: 'standard_rwd',
    name: 'Model 3 Standard RWD',
    shortName: 'Standard RWD',
    basePriceMyr: 149000,
    drivetrain: '62.5 kWh LFP, Rear-Wheel Drive',
    motorOutputKw: 208,
    horsepower: 279,
    wltpRangeKm: 534,
    zeroToHundredSec: 6.2,
    annualRoadTaxMyr: 280,
  },
  {
    id: 'premium_rwd',
    name: 'Model 3 Premium RWD',
    shortName: 'Premium RWD',
    basePriceMyr: 171000,
    drivetrain: '62.5 kWh, Rear-Wheel Drive',
    motorOutputKw: 208,
    horsepower: 279,
    wltpRangeKm: 520,
    zeroToHundredSec: 6.1,
    annualRoadTaxMyr: 280,
  },
  {
    id: 'long_range_rwd',
    name: 'Model 3 Premium Long Range RWD',
    shortName: 'Long Range RWD',
    basePriceMyr: 187000,
    drivetrain: 'Long Range, Rear-Wheel Drive',
    motorOutputKw: 235,
    horsepower: 315,
    wltpRangeKm: 750,
    zeroToHundredSec: 5.2,
    annualRoadTaxMyr: 335,
  },
  {
    id: 'performance_awd',
    name: 'Model 3 Performance AWD',
    shortName: 'Performance AWD',
    basePriceMyr: 232000,
    drivetrain: 'Dual-Motor All-Wheel Drive',
    motorOutputKw: 340,
    horsepower: 460,
    wltpRangeKm: 600,
    zeroToHundredSec: 3.1,
    annualRoadTaxMyr: 765,
  },
] as const;

export const TESLA_MODEL_3_PAINTS: readonly TeslaPaintOption[] = [
  { id: 'stealth_grey', name: 'Stealth Grey (Included)', priceMyr: 0 },
  { id: 'pearl_white', name: 'Pearl White Multi-Coat', priceMyr: 5000 },
  { id: 'diamond_black', name: 'Diamond Black', priceMyr: 5000 },
  { id: 'quicksilver', name: 'Quicksilver', priceMyr: 11000 },
  { id: 'ultra_red', name: 'Ultra Red', priceMyr: 11000 },
] as const;

export const MALAYSIA_EV_RATE_PRESETS = [
  { label: 'Promo EV', rate: 1.68, note: 'Bank campaign tier' },
  { label: 'Typical EV', rate: 2.3, note: 'Standard green HP' },
  { label: 'Standard HP', rate: 2.8, note: 'Regular hire purchase' },
] as const;

export const MALAYSIA_NCD_OPTIONS = [0, 25, 30, 38.33, 45, 55] as const;
export const MALAYSIA_TENURE_OPTIONS = [5, 7, 9] as const;

export interface BucketListItem {
  id: string;
  kind: 'tesla_model_3' | 'custom_goal';
  title: string;
  targetPriceMyr: number;
  variantId: TeslaVariantId;
  paintId: TeslaPaintId;
  downPaymentPercent: number;
  tenureYears: number;
  interestRatePercent: number;
  ncdPercent: number;
  customInsuranceMyr: number | null;
  monthlyChargingMyr: number;
  includeWallConnector: boolean;
  notes: string;
}

export interface BucketListState {
  activeId: string;
  items: BucketListItem[];
}

export function createDefaultTeslaBucketItem(): BucketListItem {
  return {
    id: 'tesla-model-3',
    kind: 'tesla_model_3',
    title: 'Tesla Model 3',
    targetPriceMyr: 149000,
    variantId: 'standard_rwd',
    paintId: 'stealth_grey',
    downPaymentPercent: 10,
    tenureYears: 7,
    interestRatePercent: 2.3,
    ncdPercent: 0,
    customInsuranceMyr: null,
    monthlyChargingMyr: 150,
    includeWallConnector: false,
    notes: 'Malaysia CBU EV plan (2026 JPJ kW road tax & bank hire purchase estimate).',
  };
}

export const DEFAULT_BUCKET_LIST_STATE: BucketListState = {
  activeId: 'tesla-model-3',
  items: [createDefaultTeslaBucketItem()],
};

const VALID_VARIANTS = new Set<TeslaVariantId>(TESLA_MODEL_3_VARIANTS.map((v) => v.id));
const VALID_PAINTS = new Set<TeslaPaintId>(TESLA_MODEL_3_PAINTS.map((p) => p.id));

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeBucketItem(raw: unknown, index: number): BucketListItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Partial<BucketListItem>;
  const defaults = createDefaultTeslaBucketItem();
  const kind = record.kind === 'custom_goal' ? 'custom_goal' : 'tesla_model_3';
  const id = typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `bucket-${index + 1}`;
  const title = typeof record.title === 'string' && record.title.trim()
    ? record.title.trim().slice(0, 120)
    : defaults.title;

  return {
    id,
    kind,
    title,
    targetPriceMyr: clampNumber(record.targetPriceMyr, defaults.targetPriceMyr, 0, 999_999_999),
    variantId: VALID_VARIANTS.has(record.variantId as TeslaVariantId) ? (record.variantId as TeslaVariantId) : defaults.variantId,
    paintId: VALID_PAINTS.has(record.paintId as TeslaPaintId) ? (record.paintId as TeslaPaintId) : defaults.paintId,
    downPaymentPercent: clampNumber(record.downPaymentPercent, defaults.downPaymentPercent, 10, 100),
    tenureYears: clampNumber(record.tenureYears, defaults.tenureYears, 1, 9),
    interestRatePercent: clampNumber(record.interestRatePercent, defaults.interestRatePercent, 0, 20),
    ncdPercent: clampNumber(record.ncdPercent, defaults.ncdPercent, 0, 55),
    customInsuranceMyr: typeof record.customInsuranceMyr === 'number' && Number.isFinite(record.customInsuranceMyr) && record.customInsuranceMyr >= 0
      ? Math.min(100_000, record.customInsuranceMyr)
      : null,
    monthlyChargingMyr: clampNumber(record.monthlyChargingMyr, defaults.monthlyChargingMyr, 0, 20_000),
    includeWallConnector: record.includeWallConnector === true,
    notes: typeof record.notes === 'string' ? record.notes.slice(0, 500) : '',
  };
}

export function normalizeBucketListState(raw: unknown): BucketListState {
  if (!raw || typeof raw !== 'object') return DEFAULT_BUCKET_LIST_STATE;
  const record = raw as Partial<BucketListState>;
  const parsed = Array.isArray(record.items)
    ? record.items.map(normalizeBucketItem).filter((item): item is BucketListItem => item !== null)
    : [];
  const items = parsed.length > 0 ? parsed : DEFAULT_BUCKET_LIST_STATE.items;
  const activeId = typeof record.activeId === 'string' && items.some((item) => item.id === record.activeId)
    ? record.activeId
    : items[0].id;
  return { activeId, items };
}

/**
 * Estimates comprehensive EV motor insurance in Peninsular Malaysia based on insured sum and NCD.
 * Reflects typical EV battery/special-perils loading (roughly RM3,500–RM9,000/yr across Model 3 trims).
 */
export function estimateMalaysiaEvInsurance(vehiclePriceMyr: number, ncdPercent: number): number {
  const safePrice = Math.max(0, vehiclePriceMyr);
  const safeNcd = Math.min(55, Math.max(0, ncdPercent));
  const basicTariff = safePrice * 0.034;
  const afterNcd = basicTariff * (1 - safeNcd / 100);
  const evPerilsAndWindscreen = 950;
  const sst = (afterNcd + evPerilsAndWindscreen) * 0.08;
  const stampDuty = 10;
  return Math.round(afterNcd + evPerilsAndWindscreen + sst + stampDuty);
}

/**
 * Computes annual Effective Interest Rate (EIR %) from a flat hire-purchase monthly installment.
 */
export function calculateEffectiveInterestRatePercent(
  principal: number,
  monthlyPayment: number,
  months: number,
): number {
  if (principal <= 0 || monthlyPayment <= 0 || months <= 0) return 0;
  if (monthlyPayment * months <= principal + 0.01) return 0;

  let low = 0;
  let high = 0.05; // 60% nominal annual ceiling
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    const factor = Math.pow(1 + mid, months);
    const pv = monthlyPayment * ((factor - 1) / (mid * factor));
    if (pv > principal) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return ((low + high) / 2) * 12 * 100;
}

export interface BucketPlanProfile {
  netMonthlyIncome: number;
  liquidCash: number;
  monthlySurplus: number;
  existingMonthlyCommitments: number;
}

export type AffordabilityTier = 'comfortable' | 'stretch' | 'heavy';

export interface BucketCarCalculation {
  isTesla: boolean;
  variant: TeslaModel3Variant | null;
  paint: TeslaPaintOption | null;
  basePrice: number;
  paintPrice: number;
  vehiclePrice: number;
  orderFee: number;
  deliveryAndPlateFees: number;
  statutoryAndOrderFees: number;
  annualRoadTax: number;
  annualInsurance: number;
  wallConnectorCost: number;
  onTheRoadYearOnePrice: number;
  downPaymentPercent: number;
  downPaymentAmount: number;
  loanPrincipal: number;
  tenureYears: number;
  tenureMonths: number;
  flatInterestRatePercent: number;
  effectiveInterestRatePercent: number;
  totalLoanInterest: number;
  totalLoanPayable: number;
  monthlyLoanInstallment: number;
  monthlyInsuranceAndRoadTax: number;
  monthlyChargingCost: number;
  totalMonthlyOwnershipCost: number;
  upfrontCashNeeded: number;
  cashAtDeliveryAfterBooking: number;
  totalCarAndLoanCost: number;
  totalLifetimeCostOverTenure: number;
  recommendedSalaryMinimum: number;
  recommendedSalaryComfortable: number;
  recommendedSalaryAnnualRule: number;
  recommendedSalaryAllIn: number;
  cashShortfall: number;
  monthsToSaveUpfront: number | null;
  carIncomeSharePercent: number | null;
  projectedTotalDsrPercent: number | null;
  affordabilityTier: AffordabilityTier;
}

export function calculateBucketPlan(
  item: BucketListItem,
  profile: BucketPlanProfile,
): BucketCarCalculation {
  const isTesla = item.kind === 'tesla_model_3';
  const variant = isTesla
    ? TESLA_MODEL_3_VARIANTS.find((entry) => entry.id === item.variantId) ?? TESLA_MODEL_3_VARIANTS[0]
    : null;
  const paint = isTesla
    ? TESLA_MODEL_3_PAINTS.find((entry) => entry.id === item.paintId) ?? TESLA_MODEL_3_PAINTS[0]
    : null;

  const basePrice = isTesla && variant ? variant.basePriceMyr : Math.max(0, item.targetPriceMyr);
  const paintPrice = isTesla && paint ? paint.priceMyr : 0;
  const vehiclePrice = basePrice + paintPrice;

  const orderFee = isTesla ? TESLA_MODEL_3_MALAYSIA_FEES.orderFeeMyr : 0;
  const deliveryAndPlateFees = isTesla
    ? TESLA_MODEL_3_MALAYSIA_FEES.deliveryAdminFeeMyr + TESLA_MODEL_3_MALAYSIA_FEES.numberPlateFeeMyr
    : 0;
  const statutoryAndOrderFees = orderFee + deliveryAndPlateFees;

  const annualRoadTax = isTesla && variant ? variant.annualRoadTaxMyr : 0;
  const annualInsurance = isTesla
    ? (item.customInsuranceMyr !== null ? item.customInsuranceMyr : estimateMalaysiaEvInsurance(vehiclePrice, item.ncdPercent))
    : (item.customInsuranceMyr ?? 0);
  const wallConnectorCost = isTesla && item.includeWallConnector
    ? TESLA_MODEL_3_MALAYSIA_FEES.wallConnectorEstimateMyr
    : 0;

  const onTheRoadYearOnePrice = vehiclePrice + statutoryAndOrderFees + annualRoadTax + annualInsurance;

  const downPaymentPercent = Math.min(100, Math.max(0, item.downPaymentPercent));
  const downPaymentAmount = vehiclePrice * (downPaymentPercent / 100);
  const loanPrincipal = Math.max(0, vehiclePrice - downPaymentAmount);

  const tenureYears = loanPrincipal > 0 ? Math.max(1, Math.min(9, Math.round(item.tenureYears))) : 0;
  const tenureMonths = tenureYears * 12;
  const flatInterestRatePercent = Math.max(0, item.interestRatePercent);

  const totalLoanInterest = loanPrincipal * (flatInterestRatePercent / 100) * tenureYears;
  const totalLoanPayable = loanPrincipal + totalLoanInterest;
  const monthlyLoanInstallment = tenureMonths > 0 ? totalLoanPayable / tenureMonths : 0;
  const effectiveInterestRatePercent = calculateEffectiveInterestRatePercent(
    loanPrincipal,
    monthlyLoanInstallment,
    tenureMonths,
  );

  const monthlyInsuranceAndRoadTax = (annualInsurance + annualRoadTax) / 12;
  const monthlyChargingCost = isTesla ? Math.max(0, item.monthlyChargingMyr) : 0;
  const totalMonthlyOwnershipCost = monthlyLoanInstallment + monthlyInsuranceAndRoadTax + monthlyChargingCost;

  const upfrontCashNeeded = downPaymentAmount + statutoryAndOrderFees + annualRoadTax + annualInsurance + wallConnectorCost;
  const cashAtDeliveryAfterBooking = Math.max(0, upfrontCashNeeded - orderFee);

  const totalCarAndLoanCost = downPaymentAmount + totalLoanPayable + statutoryAndOrderFees + annualRoadTax + annualInsurance + wallConnectorCost;
  const recurringYearsAfterFirst = Math.max(0, (tenureYears > 0 ? tenureYears : 1) - 1);
  const totalLifetimeCostOverTenure =
    totalCarAndLoanCost
    + (annualRoadTax + annualInsurance) * recurringYearsAfterFirst
    + monthlyChargingCost * (tenureMonths > 0 ? tenureMonths : 12);

  // Malaysia affordability rules
  const recommendedSalaryMinimum = monthlyLoanInstallment > 0 ? monthlyLoanInstallment / 0.3 : 0;
  const recommendedSalaryComfortable = monthlyLoanInstallment > 0 ? monthlyLoanInstallment / 0.2 : 0;
  const recommendedSalaryAnnualRule = vehiclePrice / 12;
  const recommendedSalaryAllIn = totalMonthlyOwnershipCost > 0 ? totalMonthlyOwnershipCost / 0.25 : 0;

  const liquidCash = Math.max(0, profile.liquidCash);
  const cashShortfall = Math.max(0, upfrontCashNeeded - liquidCash);
  const monthsToSaveUpfront = cashShortfall <= 0
    ? 0
    : profile.monthlySurplus > 0
      ? Math.ceil(cashShortfall / profile.monthlySurplus)
      : null;

  const netIncome = Math.max(0, profile.netMonthlyIncome);
  const carIncomeSharePercent = netIncome > 0 ? (monthlyLoanInstallment / netIncome) * 100 : null;
  const projectedTotalDsrPercent = netIncome > 0
    ? ((Math.max(0, profile.existingMonthlyCommitments) + monthlyLoanInstallment) / netIncome) * 100
    : null;

  let affordabilityTier: AffordabilityTier = 'comfortable';
  if (loanPrincipal === 0) {
    affordabilityTier = cashShortfall === 0 ? 'comfortable' : 'stretch';
  } else if (carIncomeSharePercent === null || projectedTotalDsrPercent === null) {
    affordabilityTier = 'heavy';
  } else if (carIncomeSharePercent <= 20 && projectedTotalDsrPercent <= 55) {
    affordabilityTier = 'comfortable';
  } else if (carIncomeSharePercent <= 30 && projectedTotalDsrPercent <= 65) {
    affordabilityTier = 'stretch';
  } else {
    affordabilityTier = 'heavy';
  }

  return {
    isTesla,
    variant,
    paint,
    basePrice,
    paintPrice,
    vehiclePrice,
    orderFee,
    deliveryAndPlateFees,
    statutoryAndOrderFees,
    annualRoadTax,
    annualInsurance,
    wallConnectorCost,
    onTheRoadYearOnePrice,
    downPaymentPercent,
    downPaymentAmount,
    loanPrincipal,
    tenureYears,
    tenureMonths,
    flatInterestRatePercent,
    effectiveInterestRatePercent,
    totalLoanInterest,
    totalLoanPayable,
    monthlyLoanInstallment,
    monthlyInsuranceAndRoadTax,
    monthlyChargingCost,
    totalMonthlyOwnershipCost,
    upfrontCashNeeded,
    cashAtDeliveryAfterBooking,
    totalCarAndLoanCost,
    totalLifetimeCostOverTenure,
    recommendedSalaryMinimum,
    recommendedSalaryComfortable,
    recommendedSalaryAnnualRule,
    recommendedSalaryAllIn,
    cashShortfall,
    monthsToSaveUpfront,
    carIncomeSharePercent,
    projectedTotalDsrPercent,
    affordabilityTier,
  };
}

/**
 * Builds or updates a Linked Planned Purchase entry in `lifecalc.lists` for the upfront cash required.
 */
export function upsertBucketPlannedPurchase(
  items: ListItem[],
  bucketItem: BucketListItem,
  upfrontCash: number,
  targetMonth: string,
): ListItem[] {
  const roundedAmount = Math.round(upfrontCash * 100) / 100;
  const linkedId = `bucket:${bucketItem.id}`;
  const label = `${bucketItem.title} (Upfront & Year 1 OTR)`;
  const existing = items.find((entry) => entry.linkedPurchaseId === linkedId && !entry.done);
  if (existing) {
    return items.map((entry) =>
      entry.id === existing.id
        ? {
            ...entry,
            name: label,
            price: roundedAmount,
            purchasePlan: {
              enabled: true,
              mode: 'cash',
              months: 1,
              month: targetMonth,
            },
          }
        : entry,
    );
  }
  return [
    ...items,
    {
      id: crypto.randomUUID(),
      name: label,
      kind: 'purchase',
      price: roundedAmount,
      done: false,
      linkedPurchaseId: linkedId,
      purchasePlan: {
        enabled: true,
        mode: 'cash',
        months: 1,
        month: targetMonth,
      },
    },
  ];
}
