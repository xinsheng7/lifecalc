import { describe, expect, it } from 'vitest';
import { DEFAULT_FINANCE_STATE } from '../../src/state/defaults';
import { createSalaryRecord } from '../../src/state/salary';
import { applySalaryPostToFinance } from '../../src/state/salaryFinanceBridge';
import { calculateMalaysiaStatutory, summarizeSalaryPcb } from '../../src/utils/malaysiaTax';
import { activateLedger, assertReconciled } from '../../src/utils/transactionLedger';

describe('Malaysian statutory & LHDN tax estimator', () => {
  it('computes EPF employee/employer split, SOCSO, EIS, and LHDN reliefs', () => {
    const res = calculateMalaysiaStatutory({
      grossMonthly: 6000,
      reliefs: { lifestyle: 2500, medical: 1000, sspn: 3000, evAndSport: 500, zakat: 300 },
    });

    expect(res.epfEmployee).toBe(660); // 11% of 6000
    expect(res.epfEmployer).toBe(720); // 12% (> RM5,000)
    expect(res.epfTotal).toBe(1380);
    expect(res.socsoEmployee).toBe(29.75);
    expect(res.eisEmployee).toBe(11.9);
    // Annual gross = 72,000; reliefs = 9,000 + 4,000 (EPF cap) + 2,500 + 1,000 + 3,000 + 500 = 20,000 -> chargeable 52,000
    expect(res.totalReliefs).toBe(20000);
    expect(res.chargeableIncome).toBe(52000);
    expect(res.estimatedAnnualTax).toBeGreaterThan(0);
    expect(res.estimatedNetMonthly).toBeCloseTo(6000 - 660 - 29.75 - 11.9 - res.estimatedMonthlyPcb, 2);
  });

  it('uses 13% employer EPF when gross monthly salary is RM5,000 or below', () => {
    const res = calculateMalaysiaStatutory({ grossMonthly: 4500 });
    expect(res.epfEmployee).toBe(495);
    expect(res.epfEmployer).toBe(585); // 13%
  });

  it('summarizes monthly and total accumulated PCB across salary records', () => {
    expect(summarizeSalaryPcb([]).totalPcbPaid).toBe(0);

    const est5100 = calculateMalaysiaStatutory({ grossMonthly: 5100 }).estimatedMonthlyPcb;
    const est6000 = calculateMalaysiaStatutory({ grossMonthly: 6000 }).estimatedMonthlyPcb;

    // Single month auto-estimated from RM5,100
    const single = summarizeSalaryPcb([{ month: '2026-11', amount: 5100 }], undefined, '2026-11');
    expect(single.totalAccumulatedIncome).toBe(5100);
    expect(single.totalPcbPaid).toBe(est5100);
    expect(single.pcbSource).toBe('estimated');

    // Multi-month with same-month grouping, explicit logged PCB, and estimated month
    const multi = summarizeSalaryPcb([
      { month: '2026-10', amount: 5100 },
      { month: '2026-10', amount: 900 }, // same month grouped -> RM6,000 -> est6000
      { month: '2026-11', amount: 5100, pcb: 150 }, // explicit logged PCB
    ]);
    expect(multi.totalAccumulatedIncome).toBe(11100);
    expect(multi.totalPcbPaid).toBeCloseTo(est6000 + 150, 2);
    expect(multi.pcbSource).toBe('mixed');
    expect(multi.recordedMonthsCount).toBe(1);
    expect(multi.estimatedMonthsCount).toBe(1);
  });
});

describe('Salary -> Finance Activity & EPF posting', () => {
  it('posts net salary as income and adds EPF contribution while keeping the ledger reconciled', () => {
    const finance = activateLedger({
      ...DEFAULT_FINANCE_STATE,
      holdings: [
        { id: 'bank', name: 'Bank', balance: 2000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null },
        { id: 'epf', name: 'EPF', balance: 50000, annualRatePercent: 5.5, isEpf: true, fixedDepositTenureMonths: null },
      ],
    }, '2026-11-01');

    const record = createSalaryRecord(5100, '2026-11', 'November pay');
    const result = applySalaryPostToFinance({
      finance,
      salaryState: { records: [record] },
      recordId: record.id,
      cashAccountId: 'bank',
      epfHoldingId: 'epf',
      epfAddition: 1380,
      postDate: '2026-11-27',
      today: '2026-11-27',
    });

    assertReconciled(result.nextFinance);
    expect(result.nextFinance.holdings.find(h => h.id === 'bank')!.balance).toBe(7100);
    expect(result.nextFinance.holdings.find(h => h.id === 'epf')!.balance).toBe(51380);
    expect(result.record.postedToFinanceAt).toBeTruthy();

    expect(() =>
      applySalaryPostToFinance({
        finance: result.nextFinance,
        salaryState: result.nextSalaryState,
        recordId: record.id,
        cashAccountId: 'bank',
        epfHoldingId: 'epf',
        epfAddition: 1380,
        postDate: '2026-11-27',
        today: '2026-11-27',
      }),
    ).toThrow(/already posted/);
  });
});
