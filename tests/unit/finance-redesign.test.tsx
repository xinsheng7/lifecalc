import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CashHoldingsCard } from '@/src/components/finance/CashHoldingsCard';
import { PurchasePlanner } from '@/src/components/finance/PurchasePlanner';
import type { CashHolding, Purchase } from '@/src/types/finance';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import { calculateHoldingFutureValue, calculateFixedDepositMaturityValue, getFixedDepositDates, calculateScheduledPurchaseOpportunityCost, calculateInstallmentVsDiscountOpportunity, calculatePurchaseCommitment, getTrackedCommitment, getIncludedHoldings, getLiquidHoldings, calculatePortfolioBalance, calculatePortfolioAllocation } from '@/src/utils/yieldCalculator';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { DEFAULT_COMMUTE_STATE } from '@/src/state/defaults';
import { FinancePage } from '@/src/views/FinancePage';

afterEach(() => { cleanup(); vi.useRealTimers(); });
const cash: CashHolding = { id: 'cash', name: 'Savings', balance: 20000, annualRatePercent: 4, isEpf: false, fixedDepositTenureMonths: null };
const fd: CashHolding = { ...cash, id: 'fd', name: 'Deposit', balance: 12000, annualRatePercent: 6, fixedDepositTenureMonths: 6, placementDate: '2026-01-31' };
const purchase: Purchase = { name: 'Laptop', price: 1200, paymentMode: 'installment', downPayment: 0, monthlyPayment: 100, installmentMonths: 12, startDate: '2026-01-31', isActiveCommitment: false };
const today = new Date(2026, 0, 31, 12);

describe('dated fixed deposits', () => {
  it('accrues only the unelapsed portion and stops on the actual maturity date', () => {
    const halfway = new Date(2026, 3, 30, 12);
    // Jan 31 to Jul 31 = 181 days; Apr 30 to Jul 31 = 92 days.
    expect(calculateHoldingFutureValue(fd, 0, 0, halfway)).toBe(12000);
    expect(calculateHoldingFutureValue(fd, 30, 1, halfway)).toBeCloseTo(12000 + 360 * 30 / 181, 6);
    expect(calculateHoldingFutureValue(fd, 92, undefined, halfway)).toBeCloseTo(12000 + 360 * 92 / 181, 6);
    expect(calculateHoldingFutureValue(fd, 1825, 60, halfway)).toBeCloseTo(12000 + 360 * 92 / 181, 6);
    expect(calculateFixedDepositMaturityValue(fd)).toBe(12360);
  });
  it('does not renew or add past earnings to matured accounts', () => {
    expect(calculateHoldingFutureValue(fd, 365, 12, new Date(2026, 7, 1))).toBe(12000);
    expect(calculateHoldingFutureValue(fd, 365, 12, new Date(2026, 6, 31))).toBe(12000);
  });
  it('clamps month ends, including leap years, and waits for future placements', () => {
    expect(getFixedDepositDates({ ...fd, fixedDepositTenureMonths: 1 }, today).maturity.toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(getFixedDepositDates({ ...fd, placementDate: '2028-01-31', fixedDepositTenureMonths: 1 }, today).maturity.toISOString().slice(0, 10)).toBe('2028-02-29');
    expect(calculateHoldingFutureValue({ ...fd, placementDate: '2026-06-01' }, 30, 1, today)).toBe(12000);
  });
  it('retains legacy undated simple-interest behavior', () => {
    expect(calculateHoldingFutureValue({ ...fd, placementDate: null }, 90, 3, today)).toBe(12180);
    expect(calculateHoldingFutureValue({ ...fd, placementDate: null }, 1825, 60, today)).toBe(12360);
  });
});

describe('payment strategy comparisons', () => {
  it('uses the same month-end-clamped due dates as the payoff schedule', () => {
    const plan = calculatePurchaseCommitment(purchase, 4000, 30, 2000, 20000, today);
    expect(plan.payoffSchedule[0].dueDate).toBe('2026-02-28');
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 27, today).paymentsMade).toBe(0);
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 28, today).paymentsMade).toBe(100);
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 28, today).lostInterest).toBe(0);
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 29, today).lostInterest).toBeCloseTo(100 * .04 / 365, 8);
  });
  it('waits for future starts and excludes past payments already reflected in balances', () => {
    const future = { ...purchase, startDate: '2026-06-01', downPayment: 200 };
    expect(calculateScheduledPurchaseOpportunityCost([cash], future, 30, today)).toMatchObject({ paymentsMade: 0, lostInterest: 0 });
    const afterOnePayment = new Date(2026, 2, 1, 12);
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 30, afterOnePayment)).toMatchObject({ paymentsMade: 100, paymentsRemaining: 1000 });
  });
  it('shows only the incremental interest difference as the zero-fee advantage', () => {
    const result = calculateInstallmentVsDiscountOpportunity([cash], purchase, 365, today);
    expect(result.installmentNetAdvantage).toBeCloseTo(result.discountCashLostInterest - result.installmentLostInterest, 8);
    expect(result.installmentNetAdvantage).toBeGreaterThan(0);
    expect(result.installmentNetAdvantage).toBeLessThan(result.discountCashLostInterest);
  });
  it('includes the entire long plan and financing fees at one common comparison date', () => {
    const long = { ...purchase, installmentMonths: 24, monthlyPayment: 60, cashDiscountPercent: 5 };
    const result = calculateInstallmentVsDiscountOpportunity([{ ...cash, annualRatePercent: 0 }], long, 365, today);
    expect(result.comparisonDays).toBe(730);
    expect(result.installmentTotalCost).toBe(1440);
    expect(result.discountCashTotalCost).toBe(1140);
    expect(result.installmentNetAdvantage).toBe(-300);
  });
  it('includes down payments in runway loss and excludes simulations from tracked burn', () => {
    const calc = calculatePurchaseCommitment({ ...purchase, downPayment: 2000 }, 4000, 30, 2000, 20000, today);
    expect(calc.runwayBeforeMonths).toBe(10);
    expect(calc.runwayDuringMonths).toBeCloseTo(18000 / 2100);
    expect(getTrackedCommitment(purchase, today).monthlyPayment).toBe(0);
    expect(getTrackedCommitment({ ...purchase, isActiveCommitment: true }, new Date(2026, 2, 1))).toEqual({ monthlyPayment: 100, remainingMonths: 11 });
    expect(getTrackedCommitment({ ...purchase, isActiveCommitment: true }, new Date(2027, 1, 1)).monthlyPayment).toBe(0);
    expect(calculateEmergencyRunway(20000, DEFAULT_FINANCE_STATE.runway, 0, 100).commitmentExpenses).toBe(100);
  });
  it('keeps EPF inclusion configurable without making retirement savings liquid', () => {
    const epf = { ...cash, id: 'epf', isEpf: true };
    expect(getIncludedHoldings([cash, epf], false)).toEqual([cash]);
    expect(getIncludedHoldings([cash, epf], true)).toHaveLength(2);
    expect(getLiquidHoldings([cash, epf, fd])).toEqual([cash]);
    expect(normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, purchase: { ...purchase, isActiveCommitment: true } }).purchase.isActiveCommitment).toBe(true);
  });
  it('filters EPF and stocks for the three views and retains legacy and backup settings', () => {
    const stock = { ...cash, id: 'stock', isStock: true, balance: 5000 };
    const epf = { ...cash, id: 'epf', isEpf: true, balance: 10000 };
    const holdings = [cash, fd, stock, epf];
    expect(calculatePortfolioBalance(getIncludedHoldings(holdings, false, true))).toBe(37000);
    expect(calculatePortfolioBalance(getIncludedHoldings(holdings, false, false))).toBe(32000);
    expect(calculatePortfolioBalance(getIncludedHoldings(holdings, true, true))).toBe(47000);
    expect(calculatePortfolioAllocation(holdings, false, false).stockBalance).toBe(0);
    expect(getLiquidHoldings(holdings)).toEqual([cash]);
    expect(DEFAULT_FINANCE_STATE).toMatchObject({ includeEpf: false, includeStock: false });
    expect(normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, includeStock: undefined }).includeStock).toBe(false);
    expect(normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, includeStock: true }).includeStock).toBe(true);
    expect(normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, includeEpf: true, includeStock: undefined }).includeStock).toBe(true);
    const finance = { ...DEFAULT_FINANCE_STATE, holdings, includeEpf: false, includeStock: false };
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, finance);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).finance?.includeStock).toBe(false);
  });
});

describe('finance editing', () => {
  it('opens the missing monthly subscription date from Upcoming payments',async()=>{
    const originalScroll=HTMLElement.prototype.scrollIntoView;HTMLElement.prototype.scrollIntoView=vi.fn();
    try{
      localStorage.setItem('lifecalc.finance',JSON.stringify({...DEFAULT_FINANCE_STATE,holdings:[cash],subscriptions:[{id:'monthly-sub',name:'Monthly cloud',amount:17,billingCycle:'monthly',category:'other',isActive:true}]}));
      render(<FinancePage routeTab="overview"/>);
      const panel=screen.getByRole('region',{name:'Upcoming payments'});
      fireEvent.click(within(panel).getByText('1 schedule needs a payment date'));
      fireEvent.click(within(panel).getByRole('button',{name:'Add date →'}));
      await vi.waitFor(()=>expect(screen.getByLabelText('Next billing date')).toHaveFocus());
      fireEvent.change(screen.getByLabelText('Next billing date'),{target:{value:'2026-12-15'}});
      expect(JSON.parse(localStorage.getItem('lifecalc.finance')!).subscriptions[0].renewalDate ?? null).toBeNull();
      expect(screen.getByRole('heading', { name: 'Balance timeline' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button',{name:'Save subscription'}));
      await vi.waitFor(()=>expect(JSON.parse(localStorage.getItem('lifecalc.finance')!).subscriptions[0].renewalDate).toBe('2026-12-15'));
      expect(JSON.parse(localStorage.getItem('lifecalc.finance')!).holdings[0].balance).toBe(cash.balance);
    }finally{HTMLElement.prototype.scrollIntoView=originalScroll;localStorage.removeItem('lifecalc.finance');}
  });
  it('shares the overview balance selection with Accounts and saves it',()=>{
    const stock={...cash,id:'stock',name:'Shares',isStock:true,balance:5000};
    const epf={...cash,id:'epf',name:'EPF',isEpf:true,balance:10000};
    localStorage.setItem('lifecalc.finance',JSON.stringify({...DEFAULT_FINANCE_STATE,includeEpf:false,includeStock:true,holdings:[cash,stock,epf]}));
    const {container}=render(<FinancePage routeTab="overview"/>);
    const amount=()=>container.querySelector('.portfolio-header-summary > strong');
    expect(amount()).toHaveTextContent('RM25,000.00');
    fireEvent.click(screen.getByRole('radio',{name:'Cash + FD'}));
    expect(amount()).toHaveTextContent('RM20,000.00');
    fireEvent.click(screen.getByRole('radio',{name:'All assets'}));
    expect(amount()).toHaveTextContent('RM35,000.00');
    expect(JSON.parse(localStorage.getItem('lifecalc.finance')!)).toMatchObject({includeEpf:true,includeStock:true});
    fireEvent.click(screen.getByRole('tab',{name:'Accounts'}));
    expect(screen.getByRole('radio',{name:'Include all'})).toBeChecked();
    localStorage.removeItem('lifecalc.finance');
  });
  it('opens the matching budget field from timeline links without saving drafts',async()=>{
    const originalScroll=HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView=vi.fn();
    const finance={...DEFAULT_FINANCE_STATE,holdings:[cash],runway:{...DEFAULT_FINANCE_STATE.runway,monthlyBaseExpenses:400,monthlyHouseholdContribution:500,monthlyInvestment:1000}};
    localStorage.setItem('lifecalc.finance',JSON.stringify(finance));
    const {container}=render(<FinancePage routeTab="timeline"/>);
    for(const [title,id] of [['Edit monthly budget · base living expenses','runway-base-expenses'],['Edit household contribution','runway-household-contribution'],['Edit monthly investment','runway-monthly-investment']]){
      fireEvent.click(screen.getByTitle(title));
      await vi.waitFor(()=>expect(document.getElementById(id)).toHaveFocus());
      fireEvent.change(document.getElementById(id)!,{target:{value:'999'}});
      fireEvent.click(screen.getByRole('button',{name:'Cancel',exact:true}));
      expect(JSON.parse(localStorage.getItem('lifecalc.finance')!).runway).toMatchObject(finance.runway);
      fireEvent.click(screen.getByRole('tab',{name:'Planning'}));
    }
    fireEvent.click(screen.getByTitle('Manage subscriptions and bills'));
    expect(within(container.querySelector('.timeline-payment-management')!).getByRole('tab',{name:'Subscriptions & bills'})).toHaveAttribute('aria-selected','true');
    localStorage.removeItem('lifecalc.finance');
    HTMLElement.prototype.scrollIntoView=originalScroll;
  });
  it('opens the add menu by hover or click and closes with Escape', () => {
    render(<CashHoldingsCard holdings={[cash]} includeEpf={false} onIncludeEpfChange={() => {}} onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: 'Add holding' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    expect(screen.getByRole('menu', { name: 'Add holding' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Add EPF' })).toBeInTheDocument();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'Add holding' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
  it('updates and saves the Finance tracked balance for each inclusion option', () => {
    const stock = { ...cash, id: 'stock', name: 'Shares', isStock: true, balance: 5000 };
    const epf = { ...cash, id: 'epf', name: 'EPF', isEpf: true, balance: 10000 };
    localStorage.setItem('lifecalc.finance', JSON.stringify({ ...DEFAULT_FINANCE_STATE, includeStock: true, holdings: [cash, stock, epf] }));
    const { container } = render(<FinancePage routeTab="cash" />);
    const amount = () => container.querySelector('.finance-accounts-context dd');
    expect(amount()).toHaveTextContent('RM25,000.00');
    fireEvent.click(screen.getByRole('radio', { name: 'Exclude EPF & stocks' }));
    expect(amount()).toHaveTextContent('RM20,000.00');
    expect(JSON.parse(localStorage.getItem('lifecalc.finance')!).includeStock).toBe(false);
    fireEvent.click(screen.getByRole('radio', { name: 'Include all' }));
    expect(amount()).toHaveTextContent('RM35,000.00');
    expect(JSON.parse(localStorage.getItem('lifecalc.finance')!)).toMatchObject({ includeStock: true, includeEpf: true });
    localStorage.removeItem('lifecalc.finance');
  });
  it('offers three inclusion choices and marks excluded stocks in the balance list', () => {
    const stock = { ...cash, id: 'stock', name: 'Shares', isStock: true, balance: 5000 };
    const epf = { ...cash, id: 'epf', name: 'EPF', isEpf: true, balance: 10000 };
    function Harness() {
      const [mode, setMode] = useState({ epf: false, stock: true });
      return <CashHoldingsCard holdings={[cash, stock, epf]} includeEpf={mode.epf} includeStock={mode.stock} onIncludeEpfChange={epf => setMode({ epf, stock: true })} onInclusionChange={(epf, stock) => setMode({ epf, stock })} onChange={() => {}} />;
    }
    render(<Harness />);
    const cashRow = () => screen.getByRole('button', { name: 'Edit Savings' }).closest('tr')!;
    const stockRow = () => screen.getByRole('button', { name: 'Edit Shares' }).closest('tr')!;
    const epfRow = () => screen.getByRole('button', { name: 'Edit EPF' }).closest('tr')!;
    expect(screen.getByRole('radio', { name: 'Exclude EPF' })).toBeChecked();
    expect(cashRow()).not.toHaveClass('is-excluded');
    expect(stockRow()).not.toHaveClass('is-excluded');
    expect(epfRow()).toHaveClass('is-excluded');
    expect(epfRow()).toHaveAttribute('data-excluded', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Exclude EPF & stocks' }));
    expect(screen.getByRole('radio', { name: 'Exclude EPF & stocks' })).toBeChecked();
    expect(screen.queryByRole('img', { name: /Portfolio allocation/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', {name:'Your holdings 3 accounts'})).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Account details/ })).not.toBeInTheDocument();
    expect(stockRow()).toHaveClass('is-excluded');
    expect(stockRow()).toHaveAttribute('data-excluded', 'true');
    expect(within(stockRow()).getByText('Excluded from totals')).toHaveClass('compact-excluded-badge');
    expect(epfRow()).toHaveClass('is-excluded');
    fireEvent.click(screen.getByRole('radio', { name: 'Include all' }));
    expect(screen.getByRole('radio', { name: 'Include all' })).toBeChecked();
    expect(stockRow()).not.toHaveClass('is-excluded');
    expect(stockRow()).not.toHaveAttribute('data-excluded');
    expect(epfRow()).not.toHaveClass('is-excluded');
    expect(epfRow()).not.toHaveAttribute('data-excluded');
  });
  it('edits balances explicitly in a drawer, converts accounts and undoes deletion', async () => {
    function Harness() {
      const [holdings, setHoldings] = useState([cash, fd]);
      return <CashHoldingsCard holdings={holdings} onChange={setHoldings} includeEpf={false} onIncludeEpfChange={() => {}} />;
    }
    render(<Harness />);
    expect(screen.queryByRole('button', { name: /Account details/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Account name' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name:'Edit Savings balance'}));
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '12345.67' } });
    expect(screen.getAllByLabelText('Account name')).toHaveLength(1);
    expect(screen.getByLabelText('Balance')).toHaveValue(12345.67);
    fireEvent.click(screen.getByRole('button', {name:'Save account'}));
    await screen.findByRole('button',{name:'Edit Savings balance'});
    await vi.waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button',{name:'Edit Savings balance'})).toHaveTextContent('RM12,345.67');
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Savings' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Convert to FD' }));
    expect(within(screen.getByRole('button',{name:'Edit Savings'}).closest('tr')!).getByText('FD 12M')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Deposit' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove Deposit' }));
    expect(screen.queryByRole('button', { name: 'Actions for Deposit' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(screen.getByRole('button', { name: 'Actions for Deposit' })).toBeInTheDocument();
  });
  it('shows each fixed deposit remaining duration beside its account name with full maturity date in the tooltip', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 15, 12));
    const maturedFd: CashHolding = { ...fd, id: 'fd-matured', name: 'Matured FD', fixedDepositTenureMonths: 2, placementDate: '2026-01-31' };
    const dueTodayFd: CashHolding = { ...fd, id: 'fd-today', name: 'Today FD', fixedDepositTenureMonths: 1, placementDate: '2026-03-15' };
    render(<CashHoldingsCard holdings={[cash, fd, maturedFd, dueTodayFd]} includeEpf={false} onIncludeEpfChange={() => {}} onChange={() => {}} />);

    const depositRow = screen.getByRole('button', { name: 'Edit Deposit' }).closest('tr')!;
    expect(within(depositRow).getByText('+RM360.00 /entire term')).toBeInTheDocument();
    const depositBadge = within(depositRow).getByRole('button', { name: 'Deposit: Matures 31 Jul 2026' });
    expect(depositBadge).toHaveTextContent('3m 16d');
    fireEvent.mouseEnter(depositBadge.closest('.info-tooltip')!);
    expect(depositBadge).toHaveAttribute('aria-expanded', 'true');
    expect(within(depositRow).getByRole('tooltip', { hidden: true })).toHaveTextContent('Matures 31 Jul 2026');

    const maturedRow = screen.getByRole('button', { name: 'Edit Matured FD' }).closest('tr')!;
    const maturedBadge = within(maturedRow).getByRole('button', { name: 'Matured FD: Matured 31 Mar 2026' });
    expect(maturedBadge).toHaveTextContent('Matured');
    expect(within(maturedRow).getByRole('tooltip', { hidden: true })).toHaveTextContent('Matured 31 Mar 2026');

    const todayRow = screen.getByRole('button', { name: 'Edit Today FD' }).closest('tr')!;
    const todayBadge = within(todayRow).getByRole('button', { name: 'Today FD: Matures today · 15 Apr 2026' });
    expect(todayBadge).toHaveTextContent('Today');
    expect(within(todayRow).getByRole('tooltip', { hidden: true })).toHaveTextContent('Matures today · 15 Apr 2026');

    const savingsRow = screen.getByRole('button', { name: 'Edit Savings' }).closest('tr')!;
    expect(savingsRow.querySelector('.compact-fd-maturity-tip')).toBeNull();
    expect(within(savingsRow).getByText(/\+RM.*\/day/)).toBeInTheDocument();
  });
  it('scrolls directly to Planned Purchases or Purchase History in Planning when clicked from Overview', async () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      cb(0);
      return 1;
    });
    const scrollSpy = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollSpy;
    try {
      const onRouteTabChange = vi.fn();
      render(<FinancePage routeTab="overview" onRouteTabChange={onRouteTabChange} />);

      fireEvent.click(screen.getByRole('button', { name: 'Open planner →' }));
      expect(onRouteTabChange).toHaveBeenLastCalledWith('planning');
      expect(screen.getByRole('tab', { name: 'Planned Purchases' })).toHaveAttribute('aria-selected', 'true');
      expect(scrollSpy).toHaveBeenCalled();
      expect(scrollSpy.mock.instances.at(-1)).toHaveClass('timeline-purchases-workspace');

      scrollSpy.mockClear();
      fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));
      fireEvent.click(screen.getByRole('button', { name: 'View purchase history →' }));
      expect(onRouteTabChange).toHaveBeenLastCalledWith('planning');
      expect(screen.getByRole('tab', { name: 'Purchase History' })).toHaveAttribute('aria-selected', 'true');
      expect(scrollSpy).toHaveBeenCalled();
      expect(scrollSpy.mock.instances.at(-1)).toHaveClass('timeline-purchases-workspace');

      scrollSpy.mockClear();
      fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));
      fireEvent.click(screen.getByRole('button', { name: 'Manage payments →' }));
      expect(onRouteTabChange).toHaveBeenLastCalledWith('planning');
      expect(screen.getByRole('heading', { name: 'Balance timeline' })).toBeInTheDocument();
      const paymentDisclosure = document.querySelector<HTMLDetailsElement>('.timeline-payment-disclosure')!;
      expect(paymentDisclosure.open).toBe(true);
      expect(within(paymentDisclosure).getByRole('tab', { name: 'Installments' })).toHaveAttribute('aria-selected', 'true');
      expect(scrollSpy).toHaveBeenCalled();
      expect(scrollSpy.mock.instances.at(-1)).toHaveClass('timeline-payment-disclosure');
    } finally {
      rafSpy.mockRestore();
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });
  it('shows up to 5 recent purchases in Overview with a navigation link for the remaining items', () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      cb(0);
      return 1;
    });
    const scrollSpy = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollSpy;
    const records = Array.from({ length: 7 }, (_, i) => ({
      id: `hist-${i + 1}`,
      kind: 'history' as const,
      name: `Purchase ${i + 1}`,
      price: (i + 1) * 100,
      done: true,
      purchasedOn: `2026-11-0${i + 1}`,
    }));
    localStorage.setItem('lifecalc.lists', JSON.stringify(records));
    try {
      render(<FinancePage routeTab="overview" />);
      const panel = screen.getByRole('region', { name: 'Recent purchases' });
      expect(within(panel).getAllByRole('listitem')).toHaveLength(5);
      expect(within(panel).getByText('+2 older')).toBeInTheDocument();
      expect(within(panel).getByText('Shopping-list prices may be estimates.')).toBeInTheDocument();
      expect(within(panel).getAllByRole('button')).toHaveLength(1);
      fireEvent.click(within(panel).getByRole('button', { name: 'View all 7 in purchase history →' }));
      expect(screen.getByRole('tab', { name: 'Purchase History' })).toHaveAttribute('aria-selected', 'true');
      expect(scrollSpy.mock.instances.at(-1)).toHaveClass('timeline-purchases-workspace');
    } finally {
      rafSpy.mockRestore();
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
      localStorage.removeItem('lifecalc.lists');
    }
  });
  it('shows Next FD maturity under Emergency runway on Overview and links to the FD ladder', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 15, 12));
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      cb(0);
      return 1;
    });
    const scrollSpy = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollSpy;
    const fds: CashHolding[] = [
      { ...fd, id: 'fd-1', name: 'FD1', fixedDepositTenureMonths: 9, placementDate: '2026-01-31' },
      { ...fd, id: 'fd-2', name: 'FD2', fixedDepositTenureMonths: 3, placementDate: '2026-02-15' },
      { ...fd, id: 'fd-3', name: 'FD3', fixedDepositTenureMonths: 6, placementDate: '2026-01-31' },
      { ...fd, id: 'fd-4', name: 'FD4', fixedDepositTenureMonths: 12, placementDate: '2026-01-31' },
    ];
    localStorage.setItem('lifecalc.finance', JSON.stringify({ ...DEFAULT_FINANCE_STATE, holdings: [cash, ...fds] }));
    try {
      render(<FinancePage routeTab="overview" />);
      const fdPanel = screen.getByRole('region', { name: 'Next FD maturity' });
      expect(within(fdPanel).getByText('All 4 FDs')).toBeInTheDocument();
      expect(within(fdPanel).getByText('+3 more')).toBeInTheDocument();
      expect(within(fdPanel).getAllByRole('listitem')).toHaveLength(1);
      expect(within(fdPanel).getByText('FD2')).toBeInTheDocument();
      expect(within(fdPanel).getByText(/\+RM.*\/entire term/)).toBeInTheDocument();
      fireEvent.click(within(fdPanel).getByRole('button', { name: 'View all 4 in FD ladder →' }));
      expect(screen.getByRole('heading', { name: '12-Month FD maturity ladder' })).toBeInTheDocument();
      expect(scrollSpy.mock.instances.at(-1)).toHaveClass('fd-ladder-card');
    } finally {
      rafSpy.mockRestore();
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
      localStorage.removeItem('lifecalc.finance');
    }
  });
  it('opens Subscriptions & bills inside the unified Planning workspace for /finance/subscriptions', () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      cb(0);
      return 1;
    });
    const scrollSpy = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollSpy;
    try {
      render(<FinancePage routeTab="subscriptions" />);
      expect(screen.getByRole('heading', { name: 'Balance timeline' })).toBeInTheDocument();
      const paymentDisclosure = document.querySelector<HTMLDetailsElement>('.timeline-payment-disclosure')!;
      expect(paymentDisclosure.open).toBe(true);
      expect(within(paymentDisclosure).getByRole('tab', { name: 'Subscriptions & bills' })).toHaveAttribute('aria-selected', 'true');
      expect(scrollSpy.mock.instances.at(-1)).toHaveClass('timeline-payment-disclosure');
    } finally {
      rafSpy.mockRestore();
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });
  it('never saves presets or draft edits; tracking and stopping require explicit actions', () => {
    const onSave = vi.fn();
    const saved = { ...purchase, isActiveCommitment: true };
    render(<PurchasePlanner holdings={[cash]} purchase={saved} onSave={onSave} monthlyIncome={4000} hourlyTimeValue={30} monthlyBurnRate={2000} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ MacBook Air/ }));
    fireEvent.change(screen.getByLabelText('Purchase price'), { target: { value: '2400' } });
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Tracked: Laptop/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save as active commitment' }));
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'MacBook Air', price: 2400, monthlyPayment: 200, isActiveCommitment: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop tracking' }));
    expect(onSave).toHaveBeenLastCalledWith({ ...saved, isActiveCommitment: false });
  });
  it('anchors a new tracked plan to today so its payoff date cannot drift after reload', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 11, 0, 30));
    const onSave = vi.fn();
    render(<PurchasePlanner holdings={[cash]} purchase={{ ...purchase, startDate: null }} onSave={onSave} monthlyIncome={4000} hourlyTimeValue={30} monthlyBurnRate={2000} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as active commitment' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ startDate: '2026-10-11', isActiveCommitment: true }));
    const dates = calculatePurchaseCommitment({ ...purchase, startDate: null }, 4000, 30, 2000, 20000, new Date(2026, 9, 11, 0, 30));
    expect(dates.startDate).toBe('2026-10-11');
  });
  it('places Emergency runway and current status in Overview, Growth projection & FD ladder (without Transactions/Legacy records) in Activity, and Balance timeline in Planning', () => {
    render(<FinancePage routeTab="overview" />);
    expect(screen.getByRole('heading', { name: 'Emergency runway & burn rate' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Monthly net cash flow' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Planned purchases & trips' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cash earmarked by purpose' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(screen.getByRole('heading', { name: 'Growth projection' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '12-Month FD maturity ladder' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Transactions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Purchase history & legacy records' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Planning' }));
    for (const label of ['Wishlist & shopping', 'Bills & installments', 'Emergency runway', 'Growth forecast', 'FD ladder']) {
      expect(screen.queryByRole('button', { name: new RegExp(`^${label}`) })).not.toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { name: 'Balance timeline' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Planned Trips' })).toBeInTheDocument();
  });
});
