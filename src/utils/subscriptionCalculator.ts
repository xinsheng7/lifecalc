import type {
  SubscriptionBillingCycle,
  SubscriptionCalculation,
  SubscriptionCategory,
  SubscriptionItem,
} from '@/src/types/finance';
import { getLocalDateIso } from '@/src/utils/formatters';

export const SUBSCRIPTION_CATEGORIES: Array<{ id: SubscriptionCategory; label: string; icon: string }> = [
  { id: 'utilities', label: 'Utilities & Telco', icon: '⚡' },
  { id: 'entertainment', label: 'Entertainment & Media', icon: '🎬' },
  { id: 'fitness', label: 'Gym & Fitness', icon: '🏋️' },
  { id: 'insurance', label: 'Insurance & Takaful', icon: '🛡️' },
  { id: 'software', label: 'Cloud & Software', icon: '☁️' },
  { id: 'lifestyle', label: 'Memberships & Lifestyle', icon: '☕' },
  { id: 'other', label: 'Other Recurring', icon: '📦' },
];

export const SUBSCRIPTION_PRESETS: Array<Omit<SubscriptionItem, 'id'>> = [
  {
    name: 'Home Fiber Broadband (Unifi / Time)',
    amount: 139,
    billingCycle: 'monthly',
    category: 'utilities',
    isActive: true,
    notes: '500Mbps home internet',
  },
  {
    name: 'Mobile Postpaid Plan (5G)',
    amount: 70,
    billingCycle: 'monthly',
    category: 'utilities',
    isActive: true,
    notes: 'Unlimited data & calls',
  },
  {
    name: 'Netflix Premium (4K)',
    amount: 55,
    billingCycle: 'monthly',
    category: 'entertainment',
    isActive: true,
    notes: 'Family 4-screen plan',
  },
  {
    name: 'Spotify Premium Family',
    amount: 23.8,
    billingCycle: 'monthly',
    category: 'entertainment',
    isActive: true,
    notes: 'Music streaming',
  },
  {
    name: 'Gym / Fitness Club',
    amount: 180,
    billingCycle: 'monthly',
    category: 'fitness',
    isActive: true,
    notes: 'Anytime / Celebrity Fitness',
  },
  {
    name: 'Car Takaful & Insurance',
    amount: 1400,
    billingCycle: 'annual',
    category: 'insurance',
    renewalDate: '2026-11-15',
    isActive: true,
    notes: 'Comprehensive car coverage',
  },
  {
    name: 'iCloud+ / Google One (2TB)',
    amount: 42.9,
    billingCycle: 'monthly',
    category: 'software',
    isActive: true,
    notes: 'Cloud backup & photos',
  },
  {
    name: 'Credit Card Annual Fee',
    amount: 300,
    billingCycle: 'annual',
    category: 'lifestyle',
    renewalDate: '2026-12-01',
    isActive: true,
    notes: 'Annual card maintenance',
  },
];

export function calculateMonthlyEquivalent(amount: number, billingCycle: SubscriptionBillingCycle): number {
  const safeAmount = Math.max(0, amount);
  return billingCycle === 'annual' ? safeAmount / 12 : safeAmount;
}

export function calculateCapitalRequiredToFund(monthlyCost: number, annualYieldPercent: number): number {
  const safeMonthly = Math.max(0, monthlyCost);
  const safeRate = Math.max(0, annualYieldPercent);
  if (safeRate <= 0) return 0;
  const annualCost = safeMonthly * 12;
  return annualCost / (safeRate / 100);
}

export function calculateWorkHoursForSubscription(monthlyCost: number, hourlyRate: number): number {
  const safeMonthly = Math.max(0, monthlyCost);
  const safeRate = Math.max(0, hourlyRate);
  if (safeRate <= 0) return 0;
  return safeMonthly / safeRate;
}

/** Active subscriptions whose optional start date has arrived (or was never set). */
export function startedActiveSubscriptions(items: SubscriptionItem[], today = getLocalDateIso()): SubscriptionItem[] {
  return items.filter((item) => item.isActive && (!item.startDate || item.startDate <= today));
}

/** Active subscriptions that should be counted in a forecast month (start month inclusive). */
export function subscriptionsActiveInMonth(items: SubscriptionItem[], month: string): SubscriptionItem[] {
  return items.filter((item) => item.isActive && (!item.startDate || item.startDate.slice(0, 7) <= month));
}

export function subscriptionMonthlyTotalForMonth(items: SubscriptionItem[], month: string): number {
  return subscriptionsActiveInMonth(items, month).reduce(
    (sum, item) => sum + calculateMonthlyEquivalent(item.amount, item.billingCycle),
    0,
  );
}

function parseDaysUntilDate(dateIsoString: string): number | null {
  if (!dateIsoString || !/^\d{4}-\d{2}-\d{2}$/.test(dateIsoString)) return null;
  const targetDate = new Date(`${dateIsoString}T00:00:00.000Z`);
  if (!Number.isFinite(targetDate.getTime())) return null;

  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const diffMs = targetDate.getTime() - todayUtc.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

function formatRenewalDate(dateIsoString: string): string {
  if (!dateIsoString || !/^\d{4}-\d{2}-\d{2}$/.test(dateIsoString)) return 'Date not set';
  const [year, month, day] = dateIsoString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function calculateSubscriptionTotals(
  items: SubscriptionItem[],
  weightedYield = 3.8,
  hourlyRate = 30,
): SubscriptionCalculation {
  const today = getLocalDateIso();
  const activeItems = startedActiveSubscriptions(items, today);
  const scheduledCount = items.filter((item) => item.isActive && !!item.startDate && item.startDate > today).length;
  let monthlyTotal = 0;
  let annualTotal = 0;

  const categoryBreakdown: Record<SubscriptionCategory, number> = {
    utilities: 0,
    entertainment: 0,
    fitness: 0,
    insurance: 0,
    software: 0,
    lifestyle: 0,
    other: 0,
  };

  const upcomingRenewals: Array<{
    item: SubscriptionItem;
    daysUntil: number;
    formattedDate: string;
  }> = [];

  for (const item of activeItems) {
    const monthlyEq = calculateMonthlyEquivalent(item.amount, item.billingCycle);
    monthlyTotal += monthlyEq;
    annualTotal += monthlyEq * 12;
    categoryBreakdown[item.category] = (categoryBreakdown[item.category] || 0) + monthlyEq;

    if (item.renewalDate) {
      const daysUntil = parseDaysUntilDate(item.renewalDate);
      if (daysUntil !== null) {
        upcomingRenewals.push({
          item,
          daysUntil,
          formattedDate: formatRenewalDate(item.renewalDate),
        });
      }
    }
  }

  // Sort upcoming renewals: nearest upcoming first
  upcomingRenewals.sort((a, b) => a.daysUntil - b.daysUntil);

  const capitalRequiredToFund = calculateCapitalRequiredToFund(monthlyTotal, weightedYield);
  const workHoursPerMonth = calculateWorkHoursForSubscription(monthlyTotal, hourlyRate);

  return {
    monthlyTotal,
    annualTotal,
    activeCount: activeItems.length,
    scheduledCount,
    capitalRequiredToFund,
    workHoursPerMonth,
    categoryBreakdown,
    upcomingRenewals,
  };
}
