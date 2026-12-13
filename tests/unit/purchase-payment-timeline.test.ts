import { describe, expect, it } from 'vitest';
import {
  buildPaymentTimeline,
  buildPurchaseSchedule,
  DEFAULT_BILLING_CYCLE_SETTINGS,
  formatCountdown,
  isPaymentCheckerEntry,
  normalizeBillingCycleSettings,
  normalizePaymentCheckerEntries,
  toggleInstallmentCharged,
  toggleInstallmentPaid,
} from '@/src/utils/purchasePaymentTimeline';
import type { PaymentCheckerEntry } from '@/src/utils/purchasePaymentTimeline';

describe('purchase payment timeline calculation', () => {
  it('calculates Credit Card statement on the 13th and due date on the 3rd of the following month', () => {
    const onCutoff: PaymentCheckerEntry = {
      id: 'cc-13',
      name: 'Groceries',
      price: 150,
      purchasedOn: '2026-11-13',
      paymentMethod: 'credit_card',
    };
    const afterCutoff: PaymentCheckerEntry = {
      id: 'cc-14',
      name: 'Keyboard',
      price: 300,
      purchasedOn: '2026-11-14',
      paymentMethod: 'credit_card',
    };

    expect(buildPurchaseSchedule(onCutoff, DEFAULT_BILLING_CYCLE_SETTINGS, '2026-11-01')).toEqual([
      expect.objectContaining({
        kind: 'cash_due',
        channel: 'credit_card',
        statementDate: '2026-11-13',
        dueDate: '2026-12-03',
        amount: 150,
      }),
    ]);

    expect(buildPurchaseSchedule(afterCutoff, DEFAULT_BILLING_CYCLE_SETTINGS, '2026-11-01')).toEqual([
      expect.objectContaining({
        kind: 'cash_due',
        channel: 'credit_card',
        statementDate: '2026-12-13',
        dueDate: '2027-01-03',
        amount: 300,
      }),
    ]);
  });

  it('supports SPayLater Direct in calendar-month mode and cutoff-day mode', () => {
    const earlyNov: PaymentCheckerEntry = {
      id: 'sp-5',
      name: 'Desk mat',
      price: 45,
      purchasedOn: '2026-11-05',
      paymentMethod: 'spaylater',
    };
    const lateNov: PaymentCheckerEntry = {
      id: 'sp-26',
      name: 'Cable',
      price: 30,
      purchasedOn: '2026-11-26',
      paymentMethod: 'spaylater',
    };

    expect(buildPurchaseSchedule(earlyNov, DEFAULT_BILLING_CYCLE_SETTINGS)[0].dueDate).toBe('2026-12-20');
    expect(buildPurchaseSchedule(lateNov, DEFAULT_BILLING_CYCLE_SETTINGS)[0].dueDate).toBe('2026-12-20');

    const cutoffSettings = normalizeBillingCycleSettings({
      ...DEFAULT_BILLING_CYCLE_SETTINGS,
      spayLaterCycleMode: 'cutoff_day',
      spayLaterCutoffDay: 10,
      spayLaterDueDay: 20,
    });
    expect(buildPurchaseSchedule({ ...earlyNov, purchasedOn: '2026-11-10' }, cutoffSettings)[0].dueDate).toBe('2026-11-20');
    expect(buildPurchaseSchedule({ ...earlyNov, purchasedOn: '2026-11-11' }, cutoffSettings)[0].dueDate).toBe('2026-12-20');
  });

  it('chains SPayLater -> Credit Card two-month deferral and handles year rollover', () => {
    const novPurchase: PaymentCheckerEntry = {
      id: 'sp-cc-nov',
      name: 'Headphones',
      price: 250,
      purchasedOn: '2026-11-26',
      paymentMethod: 'spaylater_cc',
    };

    const novEvents = buildPurchaseSchedule(novPurchase, DEFAULT_BILLING_CYCLE_SETTINGS, '2026-11-26');
    expect(novEvents).toHaveLength(2);
    expect(novEvents[0]).toMatchObject({
      kind: 'spaylater_transfer',
      dueDate: '2026-12-20',
      windowStartDate: '2026-12-14',
      statementDate: '2027-01-13',
      cashDueDate: '2027-02-03',
    });
    expect(novEvents[1]).toMatchObject({
      kind: 'cash_due',
      channel: 'credit_card',
      dueDate: '2027-02-03',
      statementDate: '2027-01-13',
      transferWindow: { start: '2026-12-14', end: '2026-12-20' },
    });

    const decPurchase: PaymentCheckerEntry = {
      ...novPurchase,
      id: 'sp-cc-dec',
      purchasedOn: '2026-12-10',
    };
    const decEvents = buildPurchaseSchedule(decPurchase, DEFAULT_BILLING_CYCLE_SETTINGS, '2026-12-10');
    expect(decEvents[0]).toMatchObject({
      kind: 'spaylater_transfer',
      windowStartDate: '2027-01-14',
      dueDate: '2027-01-20',
      cashDueDate: '2027-03-03',
    });
    expect(decEvents[1]).toMatchObject({
      kind: 'cash_due',
      dueDate: '2027-03-03',
      statementDate: '2027-02-13',
    });
  });

  it('allocates multi-month installments accurately across consecutive months without double-counting transfers', () => {
    const phone: PaymentCheckerEntry = {
      id: 'phone-3x',
      name: 'Phone',
      price: 1000,
      purchasedOn: '2026-11-26',
      paymentMethod: 'spaylater_cc',
      installmentMonths: 3,
    };

    const timeline = buildPaymentTimeline([phone], DEFAULT_BILLING_CYCLE_SETTINGS, {
      todayIso: '2026-11-26',
      includeTransfers: true,
    });

    const cashEvents = buildPurchaseSchedule(phone, DEFAULT_BILLING_CYCLE_SETTINGS).filter(e => e.kind === 'cash_due');
    expect(cashEvents.map(e => [e.dueDate, e.amount])).toEqual([
      ['2027-02-03', 333.33],
      ['2027-03-03', 333.33],
      ['2027-04-03', 333.34],
    ]);

    expect(timeline.totalUnpaidCashDue).toBe(1000);
    expect(timeline.unpaidBillCount).toBe(3);
    expect(timeline.firstActionKind).toBe('transfer');

    const decMonth = timeline.months.find(m => m.monthKey === '2026-12')!;
    expect(decMonth.transferTotal).toBe(333.33);
    expect(decMonth.cashDueTotal).toBe(0);

    const febMonth = timeline.months.find(m => m.monthKey === '2027-02')!;
    expect(febMonth.cashDueTotal).toBe(333.33);
    expect(febMonth.transferTotal).toBe(333.34);
  });

  it('tracks CC step charged state separately from cash paid state and orders firstActionKind chronologically', () => {
    const spayCc: PaymentCheckerEntry = {
      id: 'sp-cc-1',
      name: 'Shoes',
      price: 600,
      purchasedOn: '2026-11-26',
      paymentMethod: 'spaylater_cc',
      installmentMonths: 2,
    };

    const chargedFirst = toggleInstallmentCharged(spayCc, 1, true);
    expect(chargedFirst.chargedInstallments).toEqual([1]);
    expect(chargedFirst.paid).toBeUndefined();
    expect(chargedFirst.paidInstallments).toBeUndefined();

    const timelineAfterCharge = buildPaymentTimeline([chargedFirst], DEFAULT_BILLING_CYCLE_SETTINGS, {
      todayIso: '2026-12-18',
    });

    // Cash total remains full RM600 because CC bill has not been paid in cash yet
    expect(timelineAfterCharge.totalUnpaidCashDue).toBe(600);
    // Next transfer advances to installment 2 (14–20 Jan 2027), which comes BEFORE cash due (3 Feb 2027)
    expect(timelineAfterCharge.nextTransferAction?.windowStartDate).toBe('2027-01-14');
    expect(timelineAfterCharge.firstActionKind).toBe('transfer');

    // If installment 2 is also charged, only cash due remains -> firstActionKind becomes 'cash'
    const chargedAll = toggleInstallmentCharged(chargedFirst, 2, true);
    const timelineCashNext = buildPaymentTimeline([chargedAll], DEFAULT_BILLING_CYCLE_SETTINGS, {
      todayIso: '2026-12-18',
    });
    expect(timelineCashNext.nextTransferAction).toBeNull();
    expect(timelineCashNext.firstActionKind).toBe('cash');
    expect(timelineCashNext.totalUnpaidCashDue).toBe(600);
  });

  it('formats countdowns accurately for future dates, open windows, today, and overdue', () => {
    expect(formatCountdown('2026-12-14', '2026-11-26', '2026-12-20')).toBe('in 18 days');
    expect(formatCountdown('2026-12-14', '2026-12-13', '2026-12-20')).toBe('tomorrow');
    expect(formatCountdown('2026-12-14', '2026-12-17', '2026-12-20')).toBe('open (3 days left)');
    expect(formatCountdown('2026-12-14', '2026-12-20', '2026-12-20')).toBe('last day today');
    expect(formatCountdown('2026-12-14', '2026-12-22', '2026-12-20')).toBe('2 days overdue');

    expect(formatCountdown('2026-12-03', '2026-12-03')).toBe('today');
    expect(formatCountdown('2026-12-03', '2026-12-02')).toBe('tomorrow');
    expect(formatCountdown('2026-12-03', '2026-12-04')).toBe('1 day overdue');
  });

  it('combines direct Credit Card and deferred SPayLater->CC purchases sharing the same Credit Card bill due date', () => {
    const spayCc: PaymentCheckerEntry = {
      id: 'sp-cc',
      name: 'Shoes',
      price: 200,
      purchasedOn: '2026-11-26',
      paymentMethod: 'spaylater_cc',
    };
    const directCc: PaymentCheckerEntry = {
      id: 'direct-cc',
      name: 'Dinner',
      price: 120,
      purchasedOn: '2026-12-15',
      paymentMethod: 'credit_card',
    };

    const timeline = buildPaymentTimeline([spayCc, directCc], DEFAULT_BILLING_CYCLE_SETTINGS, {
      todayIso: '2026-11-26',
    });

    const feb = timeline.months.find(m => m.monthKey === '2027-02')!;
    const ccBatch = feb.batches.find(b => b.kind === 'cash_due' && b.dueDate === '2027-02-03')!;
    expect(ccBatch.totalAmount).toBe(320);
    expect(ccBatch.events.map(e => e.itemName)).toEqual(['Shoes', 'Dinner']);
    expect(ccBatch.subtitle).toContain('Includes direct CC & deferred SPayLater');
  });

  it('toggles partial and full installment completion cleanly', () => {
    const entry: PaymentCheckerEntry = {
      id: 'split-3',
      name: 'Chair',
      price: 900,
      purchasedOn: '2026-11-26',
      paymentMethod: 'credit_card',
      installmentMonths: 3,
      paid: false,
    };

    const after1 = toggleInstallmentPaid(entry, 1, true);
    expect(after1.paidInstallments).toEqual([1]);
    expect(after1.paid).toBe(false);

    const after2 = toggleInstallmentPaid(after1, 2, true);
    expect(after2.paidInstallments).toEqual([1, 2]);

    const after3 = toggleInstallmentPaid(after2, 3, true);
    expect(after3.paid).toBe(true);
    expect(after3.paidInstallments).toBeUndefined();

    const unchecked2 = toggleInstallmentPaid(after3, 2, false);
    expect(unchecked2.paid).toBe(false);
    expect(unchecked2.paidInstallments).toEqual([1, 3]);
  });

  it('clamps billing days to shorter months like February', () => {
    const customSettings = normalizeBillingCycleSettings({
      ...DEFAULT_BILLING_CYCLE_SETTINGS,
      spayLaterDueDay: 31,
    });
    const janBuy: PaymentCheckerEntry = {
      id: 'feb-clamp',
      name: 'Lamp',
      price: 80,
      purchasedOn: '2027-01-15',
      paymentMethod: 'spaylater',
    };
    expect(buildPurchaseSchedule(janBuy, customSettings)[0].dueDate).toBe('2027-02-28');
  });

  it('validates and normalizes standalone PaymentCheckerEntry records including chargedInstallments', () => {
    const valid: PaymentCheckerEntry = {
      id: 'p1',
      name: 'Monitor',
      price: 1200,
      purchasedOn: '2026-11-26',
      paymentMethod: 'spaylater_cc',
      installmentMonths: 3,
      paidInstallments: [1],
      chargedInstallments: [1, 2],
      paid: false,
    };
    expect(isPaymentCheckerEntry(valid)).toBe(true);
    expect(normalizePaymentCheckerEntries([valid, valid, { ...valid, id: 'bad', price: 0 }])).toEqual([valid]);

    expect(isPaymentCheckerEntry({ ...valid, paymentMethod: 'crypto' })).toBe(false);
    expect(isPaymentCheckerEntry({ ...valid, installmentMonths: 0 })).toBe(false);
    expect(isPaymentCheckerEntry({ ...valid, installmentMonths: 61 })).toBe(false);
    expect(isPaymentCheckerEntry({ ...valid, paidInstallments: [4] })).toBe(false);
    expect(isPaymentCheckerEntry({ ...valid, chargedInstallments: [4] })).toBe(false);
    expect(isPaymentCheckerEntry({ ...valid, chargedInstallments: [2, 2] })).toBe(false);
    expect(isPaymentCheckerEntry({ ...valid, purchasedOn: '2026-02-30' })).toBe(false);
  });
});
