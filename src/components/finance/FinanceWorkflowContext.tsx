import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { WorkflowCommand } from '@/src/types/financeWorkflows';
export interface WorkflowRequest { kind:WorkflowCommand['kind']; sourceId?:string }
export const FinanceWorkflowContext=createContext<{open:(request:WorkflowRequest)=>void; enabled:boolean; purchaseOperations:Record<string,string>; purchasePlans:Record<string,string>}|null>(null);
export const useFinanceWorkflow=()=>useContext(FinanceWorkflowContext);
export function WorkflowButton({request,children,disabled=false}: {request:WorkflowRequest;children:ReactNode;disabled?:boolean}){
  const workflow=useFinanceWorkflow();if(!workflow?.enabled)return null;
  return <button type="button" className="workflow-trigger work-log-tool-button" disabled={disabled} onClick={()=>workflow.open(request)}>{children}</button>;
}
