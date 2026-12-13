import { NbaCupBadge } from './NbaCupBadge';
import { NbaGameCountdown } from './NbaGameCountdown';
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { FootballLogo } from '../football/FootballCommon';
import { NBA_FAVORITE_TEAM_ID } from '../../data/nbaTeams';
import { NBA_TEAM_DIRECTORY as NBA_TEAMS } from '../../data/nbaTeamDirectory';
import type { NbaGame, NbaSnapshot } from '../../types/nba';
import { nbaDate, nbaGameStatus, nbaMytDay, nbaSeasonLabel, nbaTime } from '../../utils/nba';

interface ScheduleDaySlot {
  day: string;
  endDay?: string;
  gapCount?: number;
  items: NbaGame[];
}

function buildScheduleDays(games: NbaGame[], showEmptyDays: boolean): ScheduleDaySlot[] {
  const days = new Map<string, NbaGame[]>();
  for (const game of games) {
    const day = nbaMytDay(game.date);
    days.set(day, [...(days.get(day) ?? []), game]);
  }
  const sorted = [...days].sort(([a], [b]) => a.localeCompare(b));
  if (!showEmptyDays || sorted.length < 2) return sorted.map(([day, items]) => ({ day, items }));
  const result: ScheduleDaySlot[] = [];
  for (let index = 0; index < sorted.length; index++) {
    const [day, items] = sorted[index];
    if (index > 0) {
      const prevMs = Date.parse(`${sorted[index - 1][0]}T12:00:00+08:00`);
      const nextMs = Date.parse(`${day}T12:00:00+08:00`);
      const gapDays: string[] = [];
      for (let cursor = prevMs + 86_400_000; cursor < nextMs; cursor += 86_400_000) {
        gapDays.push(nbaMytDay(cursor));
      }
      if (gapDays.length > 0 && gapDays.length <= 7) {
        for (const offDay of gapDays) result.push({ day: offDay, items: [] });
      } else if (gapDays.length > 7) {
        result.push({ day: gapDays[0], endDay: gapDays.at(-1), gapCount: gapDays.length, items: [] });
      }
    }
    result.push({ day, items });
  }
  return result;
}

export function NbaScheduleTable({ games, snapshot, now, teamId, showEmptyDays = true, onOpen }: { games: NbaGame[]; snapshot: NbaSnapshot; now: number; teamId?: string; showEmptyDays?: boolean; onOpen: (id: string) => void }) {
  const root=useRef<HTMLDivElement>(null);
  const [stickyTop,setStickyTop]=useState(0);
  useLayoutEffect(()=>{
    const header=document.querySelector<HTMLElement>('.mobile-header');
    const measure=()=>setStickyTop(root.current?.closest('[role="dialog"]')?0:header?.getBoundingClientRect().height??0);
    measure();const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;if(header&&observer)observer.observe(header);window.addEventListener('resize',measure);
    return()=>{observer?.disconnect();window.removeEventListener('resize',measure);};
  },[]);
  if (!games.length) return null;
  const hasCountdown=games.some(game=>(game.home.id===NBA_FAVORITE_TEAM_ID||game.away.id===NBA_FAVORITE_TEAM_ID)&&game.state==='pre'&&game.timeConfirmed);
  const hasCup = games.some(game => Boolean(game.nbaCup));
  const selectedTeamName = teamId ? NBA_TEAMS.find(item => item.id === teamId)?.name : undefined;
  const slots = buildScheduleDays(games, showEmptyDays);
  return <div ref={root} className="nba-schedule-days nba-schedule-table-shell" style={{'--nba-date-sticky-top':stickyTop+'px'} as CSSProperties}>
    {slots.map(({ day, endDay, gapCount, items }) => {
      const dateLabel = endDay
        ? `${nbaDate(`${day}T12:00:00+08:00`)} – ${nbaDate(`${endDay}T12:00:00+08:00`)}`
        : nbaDate(items[0]?.date ?? `${day}T12:00:00+08:00`);
      if (!items.length) {
        const offMessage = selectedTeamName
          ? (gapCount ? `No games for ${selectedTeamName} (${gapCount} days off)` : `No game for ${selectedTeamName} on this day`)
          : (gapCount ? `No games for your followed teams (${gapCount} days off)` : 'No games for your followed teams on this day');
        return <section className="nba-schedule-day nba-schedule-day-off" key={`off-${day}`} aria-label={dateLabel}>
          <header className="nba-schedule-day-heading nba-schedule-day-heading-off"><h3><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4.5" width="14" height="13" rx="2"/><path d="M6 2v5m8-5v5M3 9h14"/></svg><time dateTime={day}>{dateLabel}</time></h3><span className="nba-schedule-day-count">No games</span></header>
          <p className="nba-schedule-off-note">{offMessage}</p>
        </section>;
      }
      return <section className="nba-schedule-day" key={day} aria-label={dateLabel}>
      <header className="nba-schedule-day-heading"><h3><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4.5" width="14" height="13" rx="2"/><path d="M6 2v5m8-5v5M3 9h14"/></svg><time dateTime={day}>{dateLabel}</time></h3><span className="nba-schedule-day-count" title="Number of games shown for this date">{items.length} {items.length===1?'game':'games'}</span></header>
      <table className="nba-schedule-table" aria-label={`Game schedule in Malaysia time: ${dateLabel}`} role="table">
        <colgroup><col className="nba-col-time"/><col className="nba-col-matchup"/>{hasCountdown&&<col className="nba-col-countdown"/>}</colgroup>
        <thead><tr role="row"><th scope="col" role="columnheader">Time (MYT)</th><th scope="col" role="columnheader">{teamId?'Opponent':'Matchup'}</th>{hasCountdown&&<th scope="col" role="columnheader">76ers countdown</th>}</tr></thead>
        <tbody>{[...items].sort((a,b)=>a.date.localeCompare(b.date)).map(game=>{
        const team = [game.home, game.away].find(side => side.id === teamId);
        const opponent = team?.id === game.home.id ? game.away : game.home;
        const favorite = game.home.id === NBA_FAVORITE_TEAM_ID || game.away.id === NBA_FAVORITE_TEAM_ID;
        const status = nbaGameStatus(game, snapshot, now);
        return <tr key={game.id} role="row" className={`nba-schedule-row${favorite ? ' nba-schedule-row-favorite' : ''}`} onClick={event => { event.currentTarget.querySelector('button')?.focus({ preventScroll: true }); onOpen(game.id); }}>
          <td className="nba-schedule-outcome" data-label="Time (MYT)" role="cell"><time dateTime={game.date}>{game.timeConfirmed?nbaTime(game.date):'Time TBC'}</time>{game.state!=='pre'||status!=='Scheduled'?<small>{status}</small>:null}</td>
          <td className="nba-schedule-matchup-cell" data-label={team ? 'Opponent' : 'Matchup'} role="cell">
            <button type="button" className="nba-schedule-open" aria-label={`Open ${game.away.name} at ${game.home.name}`} aria-description={`${nbaDate(game.date)} · ${nbaSeasonLabel(game.seasonType)}${game.nbaCup ? `, ${game.nbaCup}` : ''}`} onClick={event => { event.stopPropagation(); onOpen(game.id); }}>
              {team ? <><span className="nba-schedule-location" aria-label={team.id === game.home.id ? 'Home game' : 'Away game'}>{team.id === game.home.id ? 'vs' : '@'}</span><FootballLogo src={opponent.logo} name={opponent.abbreviation} /><span>{opponent.name}</span>{game.nbaCup ? <NbaCupBadge label={game.nbaCup} /> : null}</> : <><span className="nba-schedule-matchup"><span><FootballLogo src={game.away.logo} name={game.away.abbreviation} />{game.away.name}</span><span className="nba-schedule-at">at</span><span><FootballLogo src={game.home.logo} name={game.home.abbreviation} />{game.home.name}</span></span>{hasCup ? game.nbaCup ? <NbaCupBadge label={game.nbaCup} /> : <span className="nba-cup-slot" aria-hidden="true" /> : null}</>}
            </button>
          </td>
          {hasCountdown&&<td className="nba-schedule-countdown-cell" role="cell">{favorite&&game.state==='pre'&&game.timeConfirmed?<NbaGameCountdown date={game.date} opponent={game.home.id===NBA_FAVORITE_TEAM_ID?game.away.name:game.home.name}/>:null}</td>}
        </tr>;
      })}</tbody>
    </table></section>;
    })}
  </div>;
}
