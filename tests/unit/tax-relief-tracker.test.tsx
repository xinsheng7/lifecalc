import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FinancePage } from '@/src/views/FinancePage';
import { DEFAULT_FINANCE_STATE } from '@/src/state/defaults';
import { SALARY_STORAGE_KEY } from '@/src/state/salary';
import { createTaxReceipt, normalizeTaxTrackerState, TAX_TRACKER_KEY } from '@/src/state/taxTracker';
import {
  calculateMalaysiaTaxYearSummary,
  getLhdnMarginalRate,
  mapTaxSummaryToSalaryReliefs,
} from '@/src/utils/malaysiaTax';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Malaysia LHDN tax year calculations', () => {
  it('computes marginal rate, category caps, exact relief tax savings, and refund vs PCB', () => {
    const receipts = [
      createTaxReceipt({ taxYear: 2026, category: 'lifestyle', title: 'MacBook', amount: 4000, date: '2026-03-10' }),
      createTaxReceipt({ taxYear: 2026, category: 'sports', title: 'Badminton racket', amount: 600, date: '2026-04-02' }),
      createTaxReceipt({ taxYear: 2026, category: 'medicalSelf', title: 'Dental checkup', amount: 500, date: '2026-05-15' }),
      createTaxReceipt({ taxYear: 2026, category: 'zakat', title: 'Zakat pendapatan', amount: 300, date: '2026-06-01' }),
    ];

    const summary = calculateMalaysiaTaxYearSummary({
      taxYear: 2026,
      receipts,
      yearConfig: {
        annualGrossOverride: 84_000, // RM7,000/month
        bonusAmount: 7_000,
        pcbPaidYtd: 4_500,
        autoIncludeSalaryStatutory: true,
      },
      now: new Date('2026-12-11T00:00:00Z'),
    });

    expect(summary.incomeSource).toBe('manual');
    expect(summary.totalAnnualIncome).toBe(91_000);
    // Lifestyle capped at RM2,500 (even though receipt is RM4,000)
    const lifestyle = summary.categories.find(c => c.meta.id === 'lifestyle')!;
    expect(lifestyle.rawTotal).toBe(4000);
    expect(lifestyle.claimedAmount).toBe(2500);
    expect(lifestyle.remainingQuota).toBe(0);
    expect(lifestyle.utilizationPercent).toBe(100);

    // Sports RM600 of RM1,000 cap -> RM400 remaining
    const sports = summary.categories.find(c => c.meta.id === 'sports')!;
    expect(sports.claimedAmount).toBe(600);
    expect(sports.remainingQuota).toBe(400);

    // Auto EPF capped at RM4,000 and SOCSO/EIS capped at RM350
    const epf = summary.categories.find(c => c.meta.id === 'epf')!;
    const socso = summary.categories.find(c => c.meta.id === 'socso')!;
    expect(epf.claimedAmount).toBe(4000);
    expect(socso.claimedAmount).toBe(350);

    // Total reliefs = 9,000 + 2,500 + 600 + 500 + 4,000 + 350 = 16,950 -> chargeable = 74,050 (19% bracket)
    expect(summary.totalReliefs).toBe(16_950);
    expect(summary.chargeableIncome).toBe(74_050);
    expect(summary.marginalRate).toBe(0.19);
    expect(getLhdnMarginalRate(74_050)).toBe(0.19);
    expect(summary.totalTaxSavedByReliefs).toBeGreaterThan(0);
    expect(summary.zakatRebate).toBe(300);
    expect(summary.estimatedBalance).toBeCloseTo(4500 - summary.estimatedAnnualTax, 2);
    expect(summary.daysLeftInYear).toBeGreaterThan(0);

    const mapped = mapTaxSummaryToSalaryReliefs(summary);
    expect(mapped).toEqual({
      lifestyle: 2500,
      medical: 500,
      sspn: 0,
      evAndSport: 600,
      zakat: 300,
    });
  });

  it('normalizes state and drops malformed or duplicate receipt entries', () => {
    const normalized = normalizeTaxTrackerState({
      selectedYear: 2026,
      years: { '2026': { annualGrossOverride: 72000 }, bad: { annualGrossOverride: 1000 } },
      receipts: [
        { id: 'r1', taxYear: 2026, category: 'lifestyle', title: 'Books', amount: 120, date: '2026-02-01' },
        { id: 'r1', taxYear: 2026, category: 'lifestyle', title: 'Duplicate', amount: 50, date: '2026-02-02' },
        { id: 'r2', taxYear: 2026, category: 'invalid-cat', title: 'Bad', amount: 50, date: '2026-02-02' },
      ],
    });
    expect(normalized.receipts).toHaveLength(1);
    expect(Object.keys(normalized.years)).toEqual(['2026']);
  });
});

describe('TaxReliefTracker UI inside FinancePage', () => {
  it('adds a deductible receipt, updates claimed quota, syncs to Salary, and supports undo on delete', async () => {
    render(<FinancePage routeTab="tax" />);

    expect(screen.queryByRole('tab', { name: 'Tax & LHDN' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tax & LHDN', level: 1 })).toBeInTheDocument();

    // Open Add receipt drawer for Lifestyle
    fireEvent.click(screen.getByRole('button', { name: 'Add receipt for Lifestyle' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Description'), { target: { value: 'Unifi broadband' } });
    fireEvent.change(within(dialog).getByLabelText('Receipt amount'), { target: { value: '1200' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add receipt' }));

    await waitFor(() => {
      expect(screen.getByText('Unifi broadband')).toBeInTheDocument();
      const lifestyleCard = screen.getByRole('article', { name: 'Lifestyle' });
      expect(within(lifestyleCard).getByText('RM1,200.00')).toBeInTheDocument();
      expect(within(lifestyleCard).getByText('RM1,300.00 remaining')).toBeInTheDocument();
    });

    // Persisted under lifecalc.taxTracker
    const saved = JSON.parse(localStorage.getItem(TAX_TRACKER_KEY) ?? '{}');
    expect(saved.receipts).toHaveLength(1);

    // Sync to Salary estimator
    fireEvent.click(screen.getByRole('button', { name: 'Sync to Salary' }));
    await waitFor(() => {
      const salarySaved = JSON.parse(localStorage.getItem(SALARY_STORAGE_KEY) ?? '{}');
      expect(salarySaved.taxReliefs?.lifestyle).toBe(1200);
    });

    // Delete and Undo
    fireEvent.click(screen.getByRole('button', { name: 'Delete receipt Unifi broadband' }));
    await waitFor(() => {
      expect(screen.queryByText('Unifi broadband')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(screen.getByText('Unifi broadband')).toBeInTheDocument();
    });
  });

  it('keeps Tax & LHDN tab hidden while integrating Total PCB paid and collapsible Tax & LHDN inside Salary', () => {
    localStorage.setItem('lifecalc.finance', JSON.stringify({ ...DEFAULT_FINANCE_STATE, activeTab: 'tax' }));
    render(<FinancePage />);

    expect(screen.queryByRole('tab', { name: 'Tax & LHDN' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Overview', selected: true })).toBeInTheDocument();

    cleanup();
    render(<FinancePage routeTab="salary" />);
    expect(screen.getByRole('heading', { name: 'Monthly salary records' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Total PCB paid' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'LHDN relief caps and remaining quota' })).not.toBeInTheDocument();

    const toggleButton = screen.getByRole('button', { name: 'Show Tax & LHDN' });
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleButton);

    expect(screen.getByRole('button', { name: 'Hide Tax & LHDN' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'LHDN relief caps and remaining quota' })).toBeInTheDocument();
  });
});
