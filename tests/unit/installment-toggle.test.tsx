import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {InstallmentManager} from '@/src/components/finance/InstallmentManager';
import {FinanceWorkflowContext} from '@/src/components/finance/FinanceWorkflowContext';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE} from '@/src/state/defaults';
import {activateLedger} from '@/src/utils/transactionLedger';
import {applyFinanceWorkflow,prepareCommitment,type WorkflowData} from '@/src/utils/financeWorkflows';
import type {WorkflowCommand} from '@/src/types/financeWorkflows';

afterEach(cleanup);
const date='2026-11-06',now=new Date(2026,10,6,12);
function initial():WorkflowData {return{finance:activateLedger({...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],id:'cash',balance:1000}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false}},'2026-11-01',now),lists:[prepareCommitment({id:'phone',kind:'commitment',name:'Phone',price:100,totalPrice:100,months:1,startMonth:'2026-11',done:false})]};}
const command=(patch:Partial<WorkflowCommand>):WorkflowCommand=>({id:'operation',kind:'cancel_plan',sourceId:'phone',accountId:'cash',date,amountCents:0,...patch});
function show(data:WorkflowData){
 const open=vi.fn(),update=vi.fn().mockResolvedValue(true);
 render(<FinanceWorkflowContext.Provider value={{open,enabled:true,purchaseOperations:{},purchasePlans:{}}}><InstallmentManager finance={data.finance} goals={DEFAULT_GOALS_STATE} items={data.lists} update={update} onGoals={vi.fn()}/></FinanceWorkflowContext.Provider>);
 fireEvent.click(screen.getByLabelText('Actions for Phone'));
 return{open,update,toggle:screen.getByRole('switch',{name:'Phone enabled',exact:true})};
}
describe('installment enabled toggle safeguards',()=>{
 it('keeps confirmation before disabling a linked schedule',()=>{
  const {open,update,toggle}=show(initial());expect(toggle).toBeChecked();fireEvent.click(toggle);expect(open).toHaveBeenCalledWith({kind:'cancel_plan',sourceId:'phone'});expect(update).not.toHaveBeenCalled();expect(toggle).toBeChecked();
 });
 it('re-enables a canceled plan by undoing only the cancellation, preserving actual payments',()=>{
  const canceled=applyFinanceWorkflow(initial(),command({id:'cancel'}),date,now);
  const {open,update,toggle}=show(canceled);expect(toggle).not.toBeChecked();fireEvent.click(toggle);expect(open).toHaveBeenCalledWith({kind:'undo',sourceId:'cancel'});expect(update).not.toHaveBeenCalled();expect(canceled.finance.holdings[0].balance).toBe(1000);
 });
 it('never uses the enable toggle to undo a completed real payment',()=>{
  const data=initial(),paid=applyFinanceWorkflow(data,command({id:'paid',kind:'installment',amountCents:10000,occurrence:data.lists[0].scheduledPayments![0].id}),date,now);
  const {open,update,toggle}=show(paid);expect(toggle).toBeDisabled();expect(screen.getByText(/Completed/)).toBeInTheDocument();fireEvent.click(toggle);expect(open).not.toHaveBeenCalled();expect(update).not.toHaveBeenCalled();expect(paid.finance.holdings[0].balance).toBe(900);
 });
});
