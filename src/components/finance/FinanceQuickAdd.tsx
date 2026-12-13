import { useRef } from 'react';
import { Plus, X, ChevronRight, Wallet, History, Plane, CalendarDays, SlidersHorizontal, CalendarClock, Sparkles } from 'lucide-react';
import type { FinanceTab } from '@/src/types/finance';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';

interface Props { onChoose: (section: FinanceTab, tool: string, selector: string) => void }

/** Routes to the original entry controls so validation and persistence stay shared. */
export function FinanceQuickAdd({ onChoose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const backdropDismiss = useDialogBackdropDismiss(() => dialog.current?.close());
  const actions: [string, FinanceTab, string, string, string][] = [
    ['Account or e-wallet', 'accounts', '', '[aria-label="Add holding"]', 'Cash, fixed deposit, stocks or EPF'],
    ['Income or expense budget', 'overview', '', '[data-finance-add="budget"]', 'Update monthly planning settings'],
    ['Bill or installment', 'planning', 'timeline', '[data-finance-add="installment"]', 'Add an installment or recurring bill in Planning'],
    ['Planned purchase', 'planning', 'timeline', '[data-finance-add="planned-purchase"]', 'Add a future cash-flow scenario'],
    ['Planned trip', 'planning', 'timeline', '[data-finance-add="trip"]', 'Add a trip budget to your forecast'],
    ['Purchase record', 'planning', 'timeline', '[aria-controls="purchase-history-form"]', 'Record a completed purchase in Purchase History'],
    ['Bucket list goal', 'planning', 'timeline', '#purchases-tab-bucket-list', 'Plan Tesla Model 3 or big milestone purchases'],
  ];
  const icons=[Wallet,SlidersHorizontal,CalendarDays,CalendarClock,Plane,History,Sparkles];
  const groups=[
    {title:'Accounts & budget',hint:'Balances & monthly limits',indexes:[0,1,2]},
    {title:'Purchases & trips',hint:'Future forecasts, bucket list & purchase history',indexes:[3,4,5,6]},
  ];
  return <>
    <button ref={trigger} type="button" className="finance-add-new" aria-label="+ Add New" title="Add New" onClick={() => dialog.current?.showModal()}><Plus aria-hidden="true" size={18} strokeWidth={2} /><span>Add</span></button>
    <dialog ref={dialog} className="finance-quick-add" aria-labelledby="finance-quick-add-title" onClose={() => trigger.current?.focus()} {...backdropDismiss}>
      <div className="finance-quick-add-heading"><div className="finance-quick-add-intro"><span className="finance-quick-add-mark"><Plus size={22} aria-hidden="true"/></span><div><span className="finance-quick-add-eyebrow">Finance workspace</span><h2 id="finance-quick-add-title">Add New</h2></div></div><button type="button" className="finance-quick-add-close" onClick={() => dialog.current?.close()} aria-label="Close quick add"><X size={20} aria-hidden="true"/></button></div>
      <p className="finance-quick-add-description">What would you like to add?</p>
      <div className="finance-quick-add-groups">{groups.map(group=><section className="finance-quick-add-group" key={group.title} aria-label={group.title}><header><h3>{group.title}</h3><span>{group.hint}</span></header><div className="finance-quick-add-options">{group.indexes.map(index=>{
        const [label,section,tool,selector,hint]=actions[index],Icon=icons[index];
        return <button key={label} type="button" onClick={() => { dialog.current?.close(); onChoose(section,tool,selector); }}><span className="finance-quick-add-action-icon"><Icon size={19} strokeWidth={1.75} aria-hidden="true"/></span><span className="finance-quick-add-action-copy"><strong>{label}</strong><span>{hint}</span></span><ChevronRight className="finance-quick-add-arrow" size={15} aria-hidden="true"/></button>;
      })}</div></section>)}</div>
    </dialog>
  </>;
}
