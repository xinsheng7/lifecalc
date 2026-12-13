import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import './playerViewTransition.css';

/** One immediate, interruptible Grid/List transition shared by sports modules. */
export function PlayerViewTransition({view,children}:{view:'grid'|'list';children:ReactNode}){
  const content=useRef<HTMLDivElement>(null);
  const previous=useRef(view);
  useLayoutEffect(()=>{
    const changed=previous.current!==view;previous.current=view;
    const element=content.current,preference=matchMedia('(prefers-reduced-motion: reduce)');
    if(!changed||!element||preference.matches||typeof element.animate!=='function')return;
    const animation=element.animate([{opacity:.65,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'});
    const stop=()=>{if(preference.matches)animation.cancel();};
    preference.addEventListener('change',stop);
    return()=>{animation.cancel();preference.removeEventListener('change',stop);};
  },[view]);
  return <div ref={content} className="sports-player-view-content" data-view={view}>{children}</div>;
}
