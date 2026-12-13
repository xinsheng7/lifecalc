import { FootballYellowCardDetails } from './FootballYellowCardDetails';
import { InfoTooltip } from '../common/InfoTooltip';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode, MouseEvent, KeyboardEvent } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ScrollRegion } from '../common/ScrollRegion';
import type { FootballPlayer, FootballPlayerIdentity } from '../../types/footballPlayers';

export function FootballSavedStatsIcon(){
  return <span className="football-saved-stats-icon" role="img" aria-label="Saved stats (cached, not live)" title="Saved stats (cached, not live)"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="10" cy="10" r="8"/><path d="m6 10 2.5 2.5L14 7" strokeLinecap="round" strokeLinejoin="round"/></svg></span>;
}

export type FootballPlayerSort = {key:'player'|'goals'|'assists'|'appearances'|'totalShots'|'shotsOnTarget'|'yellowCards';direction:'asc'|'desc'};
const statValue=(player:FootballPlayer|undefined,key:Exclude<FootballPlayerSort['key'],'player'>)=>player?.[key];

export function sortFootballPlayers(favorites:FootballPlayerIdentity[],players:FootballPlayer[],sort?:FootballPlayerSort){
  if(!sort)return favorites;
  const collator=new Intl.Collator(undefined,{sensitivity:'base',numeric:true});
  const value=(id:string)=>{const p=players.find(p=>p.id===id);return sort.key==='player'?undefined:statValue(p,sort.key);};
  return favorites.map((player,index)=>({player,index})).sort((a,b)=>{
    if(sort.key==='player')return collator.compare(a.player.name,b.player.name)*(sort.direction==='asc'?1:-1)||a.index-b.index;
    const left=value(a.player.id),right=value(b.player.id);
    if(left===undefined||right===undefined)return left===right?a.index-b.index:left===undefined?1:-1;
    return (left-right)*(sort.direction==='asc'?1:-1)||a.index-b.index;
  }).map(p=>p.player);
}
function PlayerRow({favorite,disabled,children,onMenu}:{favorite:FootballPlayerIdentity;disabled:boolean;onMenu:(favorite:FootballPlayerIdentity,event:MouseEvent<HTMLTableRowElement>|KeyboardEvent<HTMLTableRowElement>)=>void;children:(handle:ReactNode)=>ReactNode}){
  const {setNodeRef,setActivatorNodeRef,attributes,listeners,transform,transition,isDragging}=useSortable({id:favorite.id,disabled});
  const handle=<button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} className="football-player-list-drag" disabled={disabled} aria-label={`Reorder ${favorite.name}`} title={disabled?'Restore saved order to reorder players':'Space to pick up; arrow keys to move; Escape to cancel'}><span aria-hidden="true">⠿</span></button>;
  return <tr ref={setNodeRef} onContextMenu={event=>onMenu(favorite,event)} onKeyDown={event=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10')onMenu(favorite,event);}} style={{transform:CSS.Transform.toString(transform),transition}} data-player-id={favorite.id} data-dragging={isDragging||undefined}>{children(handle)}</tr>;
}
interface Props{
 favorites:FootballPlayerIdentity[];players:FootballPlayer[];loading:boolean;ready:boolean;
 onReorder:(id:string,target:string)=>void;onRetry:()=>void;
 renderNext:(player:FootballPlayer)=>ReactNode;renderIdentity:(player:FootballPlayer,info:ReactNode)=>ReactNode;renderRecent:(player:FootballPlayer)=>ReactNode;onRemove:(favorite:FootballPlayerIdentity)=>void;
}
export function FootballPlayerList({favorites,players,loading,ready,onReorder,onRetry,renderNext,renderIdentity,renderRecent,onRemove}:Props){
  const [sort,setSort]=useState<FootballPlayerSort>();const [announcement,setAnnouncement]=useState('');
  const [menu,setMenu]=useState<{favorite:FootballPlayerIdentity;x:number;y:number;trigger:HTMLElement|null}>();
  const menuRef=useRef<HTMLDivElement>(null),listRef=useRef<HTMLDivElement>(null);
  const closeMenu=(restore=false)=>{if(restore){if(menu?.trigger?.isConnected)menu.trigger.focus({preventScroll:true});else listRef.current?.querySelector<HTMLElement>('.football-player-list-scroll')?.focus({preventScroll:true});}setMenu(undefined);};
  const openMenu=(favorite:FootballPlayerIdentity,event:MouseEvent<HTMLTableRowElement>|KeyboardEvent<HTMLTableRowElement>)=>{
    if(!ready)return;event.preventDefault();event.stopPropagation();const bounds=event.currentTarget.getBoundingClientRect();const target=event.target instanceof Element?event.target.closest<HTMLElement>('button'):null;
    setMenu({favorite,x:'clientX' in event?event.clientX:bounds.left+24,y:'clientY' in event?event.clientY:bounds.top+bounds.height/2,trigger:target??event.currentTarget.querySelector<HTMLElement>('button')});
  };
  useLayoutEffect(()=>{const element=menuRef.current;if(!menu||!element)return;const box=element.getBoundingClientRect();element.style.left=Math.max(8,Math.min(menu.x,innerWidth-box.width-8))+'px';element.style.top=Math.max(8,Math.min(menu.y,innerHeight-box.height-8))+'px';element.querySelector<HTMLElement>('button')?.focus({preventScroll:true});},[menu]);
  useEffect(()=>{if(!menu)return;const outside=(event:PointerEvent)=>{if(!menuRef.current?.contains(event.target as Node))setMenu(undefined);};const key=(event:globalThis.KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();if(menu.trigger?.isConnected)menu.trigger.focus({preventScroll:true});setMenu(undefined);}if(['Tab','PageDown','PageUp'].includes(event.key))setMenu(undefined);};const dismiss=()=>setMenu(undefined);window.addEventListener('pointerdown',outside);window.addEventListener('keydown',key);window.addEventListener('wheel',dismiss,{passive:true,capture:true});window.addEventListener('touchmove',dismiss,{passive:true,capture:true});window.addEventListener('resize',dismiss);return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',key);window.removeEventListener('wheel',dismiss,true);window.removeEventListener('touchmove',dismiss,true);window.removeEventListener('resize',dismiss);};},[menu]);
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:6}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}));
  const rows=sortFootballPlayers(favorites,players,sort);
  const header=(key:FootballPlayerSort['key'],label:string)=> <th scope="col" data-stat={key} aria-sort={sort?.key===key?sort.direction==='asc'?'ascending':'descending':undefined} data-sorted={sort?.key===key||undefined}><button type="button" aria-label={`Sort by ${key==='player'?'player name':key==='appearances'?'appearances':key==='totalShots'?'shots':key==='shotsOnTarget'?'shots on target':key==='yellowCards'?'yellow cards':key}`} onClick={()=>setSort(current=>({key,direction:current?.key===key?current.direction==='asc'?'desc':'asc':key==='player'?'asc':'desc'}))}>{label}<span className="football-player-list-sort-arrow" aria-hidden="true">{sort?.key===key?sort.direction==='asc'?'↑':'↓':'↕'}</span></button></th>;
  return <div className="football-player-list" ref={listRef}>
    <p className="football-hidden-stats-note">More statistics are available in player details.</p><div className="football-player-list-bar"><p className="football-player-list-metric-key"><span><b>Apps</b> appearances</span><span><b>Shots</b> total shots</span><span><b>SOT</b> shots on target</span><span><b>YC</b> yellow cards</span><span><b>—</b> not reported</span></p><div className="football-player-list-tools"><span className="football-player-list-order-label">{sort?'Sorted view · saved order unchanged':'Custom order'}</span><InfoTooltip className="football-player-list-help" label="How to reorder players" trigger={<span>ⓘ How to reorder</span>} explanation="Drag a player’s handle to change the saved order. With a keyboard, focus the handle, press Space, use the arrow keys, then press Space to drop or Escape to cancel. Restore saved order before dragging a sorted list. Right-click a player or press Shift+F10 for removal options. Edit my players also supports removal on touch devices."/>{sort&&<button type="button" className="football-button" onClick={()=>setSort(undefined)}>Restore saved order</button>}</div></div>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over})=>{if(!sort&&over&&active.id!==over.id){onReorder(String(active.id),String(over.id));setAnnouncement(`${favorites.find(p=>p.id===active.id)?.name} moved to position ${favorites.findIndex(p=>p.id===over.id)+1}.`);}}}>
      <SortableContext items={rows.map(p=>p.id)} strategy={verticalListSortingStrategy}>
      <ScrollRegion label="Football player statistics table" className="football-player-list-scroll" shellClassName="football-player-list-shell" scrollbar="subtle" cueLabels={{back:'Previous statistics',forward:'More statistics'}}>
        <table className="football-player-list-table" aria-label="Football player league statistics">
          <colgroup><col className="football-player-list-person-col"/>{(['goals','assists','appearances','totalShots','shotsOnTarget','yellowCards'] as const).map(key=><col key={key} data-stat={key} className="football-player-list-stat-col"/>)}<col className="football-player-list-right-col"/></colgroup>
          <thead><tr>{header('player','Player')}{header('goals','Goals')}{header('assists','Assists')}{header('appearances','Apps')}{header('totalShots','Shots')}{header('shotsOnTarget','SOT')}{header('yellowCards','YC')}<th scope="col">Recent matches<small>Last 5 · ← Newest <span className="football-player-list-visually-hidden">· Next match</span></small></th></tr></thead>
          <tbody>{rows.map(favorite=>{const player=players.find(p=>p.id===favorite.id),waiting=!player&&(!ready||loading);return <PlayerRow onMenu={openMenu} key={favorite.id} favorite={favorite} disabled={!!sort||!ready}>{handle=><>
            <th scope="row"><div className="football-player-list-person">{handle}<div className="football-player-list-copy">{player?<>{renderIdentity(player, <InfoTooltip className="football-player-league-help" label={`League and data details for ${player.name}`} trigger={player.cached?<FootballSavedStatsIcon/>:<span aria-hidden="true">ⓘ</span>} explanation={<span className="football-player-league-details"><span className="football-tip-head"><strong className="football-tip-title">{player.league||'League not reported'}</strong><span className="football-tip-pill">{player.season||'Season not reported'}</span></span><span className={player.cached?'football-tip-note is-cached':'football-tip-note'}>{player.cached?'Saved stats (cached, not live)':'Statistics for the reported league season'}</span></span>}/>)}{player.error&&<span className="football-player-list-error">Some stats unavailable <button type="button" onClick={onRetry} disabled={loading}>Retry</button></span>}</>:<><strong>{favorite.name}</strong><span className="football-player-list-scope">{waiting?'Loading player stats…':'Stats unavailable'}</span>{!waiting&&<button type="button" className="football-button" onClick={onRetry}>Try again</button>}</>}</div></div></th>
            {(['goals','assists','appearances','totalShots','shotsOnTarget','yellowCards'] as const).map(key=>{const value=statValue(player,key);return <td key={key} data-stat={key} data-sorted={sort?.key===key||undefined} title={key==='totalShots'?'Total shots this league season':key==='shotsOnTarget'?'Shots on target this league season':undefined} aria-label={value===undefined?waiting?'Loading stats':'Not reported':String(value)}>{value===undefined?'—':key==='yellowCards'?value===0?'-':<InfoTooltip className="football-yellow-card-help" label={`${favorite.name}: ${value} yellow cards`} trigger={<span className="football-yellow-cards" role="img" aria-label={`${value} yellow ${value===1?'card':'cards'} this league season`}>{Array.from({length:value},(_,index)=><span key={index} className="football-yellow-card" aria-hidden="true"/>)}</span>} explanation={player?<FootballYellowCardDetails player={player}/>: 'Match-level details unavailable'}/>:value.toLocaleString()}</td>;})}
            <td className="football-player-list-recent"><div className="football-player-list-right-grid"><div className="football-player-list-form-slot">{player?renderRecent(player):<span className="football-context">{waiting?'Loading matches…':'Not available'}</span>}</div><div className="football-player-list-next-slot">{player?renderNext(player):<span className="football-player-next-empty">Next match unavailable</span>}</div></div></td>
          </>}</PlayerRow>;})}</tbody>
        </table>
      </ScrollRegion>
      </SortableContext>
    </DndContext>{menu&&createPortal(<div ref={menuRef} role="menu" aria-label={`${menu.favorite.name} actions`} className="football-player-context-menu" style={{position:'fixed',left:menu.x,top:menu.y}}><button type="button" role="menuitem" aria-label={`Remove ${menu.favorite.name} from favorites`} onClick={()=>{listRef.current?.querySelector<HTMLElement>('.football-player-list-scroll')?.focus({preventScroll:true});onRemove(menu.favorite);setAnnouncement(`${menu.favorite.name} removed from My Players.`);closeMenu();}}>Remove from My Players</button></div>,document.body)}<p className="football-player-list-visually-hidden" role="status" aria-live="polite">{announcement}</p>
  </div>;
}
