import { WorkflowButton } from '@/src/components/finance/FinanceWorkflowContext';
import { useState } from 'react';
import { PurchaseOpportunityCard } from './PurchaseOpportunityCard';
import type { CashHolding, Purchase } from '@/src/types/finance';
import { getLocalDateIso } from '@/src/utils/formatters';

interface Props {
  holdings: CashHolding[];
  purchase: Purchase;
  monthlyIncome: number;
  hourlyTimeValue: number;
  monthlyBurnRate: number;
  onSave: (purchase: Purchase) => void;
}

/** Drafts never write financial records. Only explicit tracking actions reach onSave. */
export function PurchasePlanner({ purchase, onSave, ...props }: Props) {
  const [draft, setDraft] = useState<Purchase | null>(null);
  const simulation = draft ?? { ...purchase, isActiveCommitment: false, startDate: null };
  return <>{purchase.paymentMode==='installment'&&purchase.isActiveCommitment!==false&&purchase.startDate&&<div className="account-workflow-actions"><WorkflowButton request={{kind:'installment',sourceId:purchase.ledgerPlanId??'finance-purchase'}}>Record tracked installment</WorkflowButton></div>}<PurchaseOpportunityCard {...props} purchase={simulation} savedPurchase={purchase}
    onChange={update => setDraft(current => typeof update === 'function' ? update(current ?? simulation) : update)}
    onTrack={() => onSave({ ...simulation, startDate: simulation.startDate || getLocalDateIso(), isActiveCommitment: true })}
    onStopTracking={() => onSave({ ...purchase, isActiveCommitment: false })}
    onLoadSaved={() => setDraft({ ...purchase, isActiveCommitment: false })}
    onNewSimulation={() => setDraft({ ...simulation, startDate: null, isActiveCommitment: false })} /></>;
}
