import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FinanceTimeline } from '@/src/components/finance/FinanceTimeline';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '@/src/state/defaults';
import { LISTS_KEY } from '@/src/state/lists';
import {
  BUCKET_LIST_KEY,
  calculateBucketPlan,
  calculateEffectiveInterestRatePercent,
  createDefaultTeslaBucketItem,
  estimateMalaysiaEvInsurance,
} from '@/src/utils/bucketList';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('Malaysia Tesla Model 3 bucket list calculations', () => {
  it('computes accurate hire purchase, OTR, recommended salary, and readiness for Standard RWD', () => {
    const item = createDefaultTeslaBucketItem();
    const result = calculateBucketPlan(item, {
      netMonthlyIncome: 8000,
      liquidCash: 45000,
      monthlySurplus: 2500,
      existingMonthlyCommitments: 500,
    });

    expect(result.basePrice).toBe(149000);
    expect(result.statutoryAndOrderFees).toBe(1700);
    expect(result.annualRoadTax).toBe(280);
    expect(result.downPaymentAmount).toBe(14900);
    expect(result.loanPrincipal).toBe(134100);
    // 134,100 * 2.3% * 7 = 21,590.10 -> total 155,690.10 / 84 = 1,853.4535...
    expect(result.totalLoanInterest).toBeCloseTo(21590.1, 2);
    expect(result.monthlyLoanInstallment).toBeCloseTo(1853.45, 2);
    expect(result.effectiveInterestRatePercent).toBeGreaterThan(4.2);
    expect(result.effectiveInterestRatePercent).toBeLessThan(4.6);

    // Recommended net salary benchmarks
    expect(result.recommendedSalaryComfortable).toBeCloseTo(result.monthlyLoanInstallment / 0.2, 2);
    expect(result.recommendedSalaryMinimum).toBeCloseTo(result.monthlyLoanInstallment / 0.3, 2);
    expect(result.recommendedSalaryAnnualRule).toBeCloseTo(149000 / 12, 2);

    // 45,000 liquid cash covers 14,900 down + 1,700 fees + 280 road tax + ~6,506 insurance
    expect(result.cashShortfall).toBe(0);
    expect(result.monthsToSaveUpfront).toBe(0);
    // 1853.45 / 8000 = 23.17% -> stretch (between 20% and 30%)
    expect(result.affordabilityTier).toBe('stretch');
  });

  it('updates road tax, paint, NCD insurance, and wall connector for Performance AWD', () => {
    const item = {
      ...createDefaultTeslaBucketItem(),
      variantId: 'performance_awd' as const,
      paintId: 'ultra_red' as const,
      ncdPercent: 55,
      includeWallConnector: true,
    };

    const ins0 = estimateMalaysiaEvInsurance(243000, 0);
    const ins55 = estimateMalaysiaEvInsurance(243000, 55);
    expect(ins55).toBeLessThan(ins0);

    const result = calculateBucketPlan(item, {
      netMonthlyIncome: 16000,
      liquidCash: 20000,
      monthlySurplus: 4000,
      existingMonthlyCommitments: 1000,
    });

    expect(result.basePrice).toBe(232000);
    expect(result.paintPrice).toBe(11000);
    expect(result.vehiclePrice).toBe(243000);
    expect(result.annualRoadTax).toBe(765);
    expect(result.wallConnectorCost).toBe(3500);
    expect(result.cashShortfall).toBeGreaterThan(0);
    expect(result.monthsToSaveUpfront).toBe(Math.ceil(result.cashShortfall / 4000));
    expect(result.affordabilityTier).toBe('comfortable');
  });

  it('handles 100% cash purchase and zero-interest EIR cleanly', () => {
    expect(calculateEffectiveInterestRatePercent(100000, 100000 / 60, 60)).toBe(0);
    const item = {
      ...createDefaultTeslaBucketItem(),
      downPaymentPercent: 100,
    };
    const result = calculateBucketPlan(item, {
      netMonthlyIncome: 8000,
      liquidCash: 200000,
      monthlySurplus: 3000,
      existingMonthlyCommitments: 0,
    });
    expect(result.loanPrincipal).toBe(0);
    expect(result.monthlyLoanInstallment).toBe(0);
    expect(result.totalLoanInterest).toBe(0);
    expect(result.affordabilityTier).toBe('comfortable');
  });
});

describe('Finance > Planning Bucket List UI', () => {
  it('displays Tesla Model 3 under Bucket List tab, updates variants live, and syncs upfront cash to Planned Purchases', async () => {
    const onChange = vi.fn().mockResolvedValue(true);
    render(<FinanceTimeline finance={DEFAULT_FINANCE_STATE} goals={DEFAULT_GOALS_STATE} onChange={onChange} />);

    const bucketTab = screen.getByRole('tab', { name: /Bucket List/i });
    fireEvent.click(bucketTab);

    const panel = screen.getByRole('tabpanel', { name: /Bucket List/i });
    expect(within(panel).getByRole('heading', { name: 'Bucket List Planner' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Tesla Model 3/i })).toHaveAttribute('aria-pressed', 'true');
    expect(within(panel).getByText('24–48 hrs approval')).toBeInTheDocument();

    // Switch to Long Range RWD (RM187,000)
    fireEvent.click(within(panel).getByRole('radio', { name: /Long Range RWD/i }));
    expect(within(panel).getAllByText('RM187,000.00').length).toBeGreaterThan(0);
    expect(JSON.parse(window.localStorage.getItem(BUCKET_LIST_KEY)!).items[0].variantId).toBe('long_range_rwd');

    // Add upfront cash to Planned Purchases
    fireEvent.click(within(panel).getByRole('button', { name: /Add upfront to Planned Purchases/i }));
    await vi.waitFor(() => {
      expect(within(panel).getByRole('button', { name: /Update in Planned Purchases/i })).toBeInTheDocument();
    });

    const lists = JSON.parse(window.localStorage.getItem(LISTS_KEY)!);
    expect(lists).toHaveLength(1);
    expect(lists[0].name).toContain('Tesla Model 3');
    expect(lists[0].linkedPurchaseId).toBe('bucket:tesla-model-3');
  });
});
