import {useEffect,useId,useRef,useState} from 'react';
import {MoreHorizontal} from 'lucide-react';

/** Native top-layer menu: touch/keyboard accessible, Escape and outside-click dismissal. */
export function StockActions({label,actions}:{label:string;actions:{label:string;accessibleLabel?:string;onSelect:()=>void;danger?:boolean}[]}) {
 const id=useId(),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false);
 function close(restore=false){menu.current?.hidePopover();if(restore)trigger.current?.focus({preventScroll:true});}
 useEffect(()=>{
  if(!open)return;
  const dismiss=(event:Event)=>{if(event.target instanceof Node&&menu.current?.contains(event.target))return;menu.current?.hidePopover();};
  window.addEventListener('scroll',dismiss,true);window.addEventListener('resize',dismiss);
  return()=>{window.removeEventListener('scroll',dismiss,true);window.removeEventListener('resize',dismiss);};
 },[open]);
 return <><button ref={trigger} className="ui-icon-button stock-actions-trigger" type="button" aria-label={label} aria-haspopup="menu" aria-controls={id} aria-expanded={open} onClick={()=>{
  if(open)return close(true);
  const rect=trigger.current!.getBoundingClientRect(),node=menu.current!,height=actions.length*44+16;
  node.style.left=`${Math.max(12,Math.min(rect.right-192,innerWidth-204))}px`;
  node.style.top=`${Math.max(12,rect.bottom+height+8<=innerHeight?rect.bottom+4:rect.top-height-4)}px`;
  node.showPopover();queueMicrotask(()=>node.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true}));
 }}><MoreHorizontal size={18} aria-hidden="true"/></button><div id={id} ref={menu} popover="auto" role="menu" aria-label={label} className="stock-actions-menu" onToggle={event=>setOpen((event.nativeEvent as ToggleEvent).newState==='open')} onKeyDown={event=>{
  if(event.key==='Escape'){event.preventDefault();close(true);return;}
  if(event.key==='Tab'){close();return;}
  const items=[...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')],index=items.indexOf(document.activeElement as HTMLButtonElement);
  const next=event.key==='ArrowDown'?(index+1)%items.length:event.key==='ArrowUp'?(index+items.length-1)%items.length:event.key==='Home'?0:event.key==='End'?items.length-1:null;
  if(next!==null){event.preventDefault();items[next]?.focus();}
 }}>{actions.map(action=><button key={action.label} type="button" role="menuitem" aria-label={action.accessibleLabel} className={action.danger?'stock-action-danger':''} onClick={()=>{close(true);action.onSelect();}}>{action.label}</button>)}</div></>;
}
