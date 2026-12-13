import { useEffect, useState } from 'react';
import { nbaDate, nbaTime } from '../../utils/nba';
export function NbaGameCountdown({date,opponent}:{date:string;opponent:string}){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{
  const update=()=>{if(!document.hidden)setNow(Date.now());};
  const interval=window.setInterval(update,1000);document.addEventListener('visibilitychange',update);window.addEventListener('focus',update);
  return()=>{clearInterval(interval);document.removeEventListener('visibilitychange',update);window.removeEventListener('focus',update);};
 },[]);
 const seconds=Math.max(0,Math.ceil((Date.parse(date)-now)/1000));
 const days=Math.floor(seconds/86400),clock=[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
 return <span className="nba-game-countdown" title={`Scheduled tip-off: ${nbaDate(date)}, ${nbaTime(date)} MYT`}><small>{seconds?'Starts in':'Scheduled start reached'}</small><span role="timer" aria-live="off" aria-label={`76ers tip-off countdown against ${opponent}`}>{seconds?`${days?days+'d ':''}${clock}`:'Awaiting tip-off'}</span></span>;
}
