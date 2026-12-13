import { useId, useLayoutEffect, useRef } from 'react';
import type { FormEventHandler, ReactNode } from 'react';
import { X } from 'lucide-react';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import './ui-system.css';

export function AppDrawer({ open, title, subtitle, eyebrow, onClose, children, footer, onSubmit, busy=false, className='', id:dialogId }: { open:boolean; title:string; subtitle?:string; eyebrow?:string; onClose:()=>void; children:ReactNode; footer?:ReactNode; onSubmit?:FormEventHandler<HTMLFormElement>; busy?:boolean; className?:string; id?:string }) {
  const ref=useRef<HTMLDialogElement>(null), id=useId();
  const suppressClose=useRef(false);
  const backdropDismiss=useDialogBackdropDismiss(onClose, busy);
  useLayoutEffect(()=>{
    if(!open || !ref.current)return;
    const node=ref.current, previous=document.activeElement;
    suppressClose.current=false;
    const unlock=openModalWithScrollLock(node);
    const field=node.querySelector<HTMLElement>('input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled])');
    field?.focus({preventScroll:true});
    return ()=>{suppressClose.current=true;if(node.open)node.close();unlock();if(previous instanceof HTMLElement && previous.isConnected)previous.focus({preventScroll:true});};
  },[open]);
  if(!open)return null;
  const content=<><header className="ui-drawer-header">{subtitle||eyebrow?<div className="ui-drawer-title">{eyebrow&&<p className="ui-drawer-eyebrow">{eyebrow}</p>}<h2 id={id}>{title}</h2>{subtitle&&<p className="ui-drawer-subtitle">{subtitle}</p>}</div>:<h2 id={id}>{title}</h2>}<button type="button" className="ui-icon-button" aria-label={`Close ${title}`} disabled={busy} onClick={onClose}><X size={18} aria-hidden="true"/></button></header><div className="ui-drawer-body">{children}</div>{footer&&<footer className="ui-drawer-footer">{footer}</footer>}</>;
  return <dialog ref={ref} id={dialogId} className={`ui-drawer ${className}`} aria-labelledby={id} aria-busy={busy} onClose={()=>{if(!suppressClose.current && ref.current?.open===false)onClose();}} onCancel={event=>{if(busy)event.preventDefault();}} {...backdropDismiss}>
    {onSubmit?<form className="ui-drawer-frame" aria-label={title} onSubmit={onSubmit}>{content}</form>:<div className="ui-drawer-frame">{content}</div>}
  </dialog>;
}
export function DrawerActions({ onCancel, busy=false, label='Save changes', form }: { onCancel:()=>void; busy?:boolean; label?:string; form?:string }) {
  return <><button type="button" className="ui-button ui-secondary" disabled={busy} onClick={onCancel}>Cancel</button><button type="submit" form={form} className="ui-button ui-primary" disabled={busy}>{busy?'Saving…':label}</button></>;
}
