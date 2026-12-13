import type {FootballPlayer} from '../../types/footballPlayers';
import {footballCalendarDate, footballDate} from '../../utils/football';
export function FootballYellowCardDetails({player,compact=true,now}:{player:FootballPlayer;compact?:boolean;now?:number}){
 const records=player.yellowCardMatches??[],known=records.reduce((sum,match)=>sum+match.yellowCards,0),consistent=player.yellowCards!==undefined&&known<=player.yellowCards;
 const shown=consistent?(compact?records.slice(0,5):records):[];
 if(!compact){
  return <span className="football-yellow-card-details">
   <span className="football-yellow-card-summary"><strong>{player.yellowCards} yellow {player.yellowCards===1?'card':'cards'}</strong>{player.league||player.season?<span>{[player.league,player.season].filter(Boolean).join(' ')}</span>:null}</span>
   {shown.length?<><span role="list">{shown.map(match=><span role="listitem" key={match.id}><span className="football-yellow-card-match"><strong>vs {match.opponent}</strong><span className="football-yellow-card-date">{footballCalendarDate(match.date,now)}</span></span><span className="football-yellow-card-icons" aria-label={`${match.yellowCards} yellow ${match.yellowCards===1?'card':'cards'}`}>{Array.from({length:match.yellowCards},(_,index)=><span key={index} className="football-yellow-card-mini" aria-hidden="true"/>)}</span></span>)}</span>{!player.yellowCardHistoryComplete&&<span>Showing {known} of {player.yellowCards} cards.</span>}</>:<span>Match-level yellow-card details are unavailable in this report.</span>}
   <small>League matches only (excl. cup &amp; international).{player.cached?' Saved report.':''}</small>
  </span>;
 }
 return <span className="football-yellow-card-details">
  <span className="football-tip-head football-yellow-card-tip-head">
   <strong className="football-tip-title">{player.yellowCards} yellow {player.yellowCards===1?'card':'cards'}</strong>
   <span className="football-tip-pill">{[player.league??'Reported league',player.season].filter(Boolean).join(' · ')}</span>
  </span>
  {shown.length?<>
   <span role="list">{shown.map(match=><span role="listitem" key={match.id}><span className="football-yellow-card-match"><strong>vs {match.opponent}</strong><span className="football-yellow-card-date">{footballDate(match.date,false)}</span></span><span className="football-yellow-card-icons" aria-label={`${match.yellowCards} yellow ${match.yellowCards===1?'card':'cards'}`}>{Array.from({length:match.yellowCards},(_,index)=><span key={index} className="football-yellow-card-mini" aria-hidden="true"/>)}</span></span>)}</span>
   {records.length>5&&<span className="football-tip-sub">+{records.length-5} more games. Open player details for the full history.</span>}
   <span className="football-yellow-card-tip-status" data-complete={player.yellowCardHistoryComplete?'yes':'no'}>{player.yellowCardHistoryComplete?'All season cards accounted for.':`Showing known records for ${known} of ${player.yellowCards} cards; other match details are unavailable.`}</span>
  </>:<span className="football-tip-note">Match-level yellow-card details are unavailable in this report.</span>}
  <small className="football-tip-disclaimer">Each yellow icon represents one card. League games only; cup and international games are excluded.{player.cached?' Saved report; not live.':''}</small>
 </span>;
}
