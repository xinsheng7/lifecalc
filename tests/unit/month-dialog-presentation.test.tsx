import {cleanup,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {TimelineMonthDialog} from '@/src/components/finance/TimelineMonthDialog';

afterEach(cleanup);
function show(income:number,expenses:number) {
 const opening=1000,closing=opening+income-expenses;
 render(<TimelineMonthDialog row={{month:'2026-11',opening,closing,income,expenses,interest:0,commitments:0,purchases:0}} baseIncome={income} adjusted={{income,baseExpenses:expenses,details:[]}} annualRate={0} householdExpenses={0} subscriptions={[]} subscriptionsIncluded={false} subscriptionTotal={0} commitments={[]} purchases={[]} onClose={vi.fn()}/>);
}
describe('monthly cash flow presentation',()=>{
 it('shows closing first, keeps breakdowns in one reading order and preserves totals',()=>{
  show(1000,800);expect(screen.getByLabelText('Monthly balance summary').textContent).toMatch(/^Closing balanceRM1,200.00/);expect(screen.getByRole('img')).toHaveAccessibleName('Net saved: RM200.00 (20%). Outflow: RM800.00 (80%).');
  expect(screen.getAllByRole('region').map(region=>region.getAttribute('aria-label'))).toEqual(['Monthly balance summary','Income Allocation','Month income','Month interest','Month expenses','Month installments','Month purchases','Month reconciliation']);
 });
 it('does not label a cash drawdown as net savings',()=>{show(100,300);expect(screen.getByRole('img')).toHaveAccessibleName('Income covered: RM100.00 (33.3%). Savings used: RM200.00 (66.7%).');});
 it('labels an income shortfall when closing falls below zero',()=>{show(100,3000);expect(screen.getByRole('img')).toHaveAccessibleName('Income covered: RM100.00 (3.3%). Income shortfall: RM2,900.00 (96.7%).');expect(screen.getByLabelText('Monthly balance summary')).toHaveTextContent('-RM1,900.00');});
 it('handles zero cash flow without invalid proportions or invented savings',()=>{show(0,0);const bar=screen.getByRole('img');expect(bar).toHaveAccessibleName('No income or outflow this month.');expect(bar).toHaveAttribute('data-empty','true');expect(bar.querySelector('span')?.style.width).toBe('0%');});
});
