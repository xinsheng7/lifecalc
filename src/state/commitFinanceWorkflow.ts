import { getStorageClient, saveStorageBatch } from '@/src/state/storageClient';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { EMPTY_LISTS, LISTS_KEY, isLists } from '@/src/state/lists';
import { getLocalDateIso } from '@/src/utils/formatters';
import { applyFinanceWorkflow } from '@/src/utils/financeWorkflows';
import type { WorkflowData } from '@/src/utils/financeWorkflows';
import type { WorkflowCommand } from '@/src/types/financeWorkflows';
import { prepareFinanceWrite } from '@/src/utils/transactionLedger';

export async function commitFinanceWorkflow(command:WorkflowCommand,expected:WorkflowData):Promise<boolean>{
  const commit=()=>{
    const client=getStorageClient();const raw=client.read('lifecalc.finance'),rawLists=client.read(LISTS_KEY);
    const finance=raw===null?DEFAULT_FINANCE_STATE:normalizeFinanceState(JSON.parse(raw));
    const lists:unknown=rawLists===null?EMPTY_LISTS:JSON.parse(rawLists);
    if(!isLists(lists))throw new Error('Shopping data could not be read. Restore a backup before continuing.');
    const current={finance,lists};
    // An acknowledged operation can be retried even if the review snapshot is older.
    const completed=command.kind==='undo'?finance.workflows?.reversedOperationIds.includes(command.sourceId):finance.workflows?.operations.some(o=>o.id===command.id&&o.signature===JSON.stringify(command));
    if(!completed&&JSON.stringify(current)!==JSON.stringify(expected))throw new Error('Records changed since the review. Review the latest amounts before confirming again.');
    const next=applyFinanceWorkflow(current,command,getLocalDateIso());
    const prepared=prepareFinanceWrite(finance,next.finance,getLocalDateIso());
    return saveStorageBatch({'lifecalc.finance':prepared,[LISTS_KEY]:next.lists});
  };
  return navigator.locks?navigator.locks.request('lifecalc-finance-edits',commit).then(v=>v):commit();
}
