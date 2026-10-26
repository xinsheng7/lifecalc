import type { KeyboardEventHandler } from 'react';
import type { FOOTBALL_COMPETITIONS } from '../../data/footballCompetitions';
import type { FootballCompetitionData } from '../../types/football';
import { footballFriendlyDate, footballLateNight } from '../../utils/football';
import { LoadingLabel } from '../common/LoadingIndicator';
import { FootballLeagueInfo, FootballLogo, FootballNight } from './FootballCommon';
import { FootballStar } from './FootballFavorites';
import './footballLeagueCard.css';

type Competition = typeof FOOTBALL_COMPETITIONS[number];
const shortNames: Record<string, string> = {
  'uefa.champions': 'Champions League',
  'uefa.europa': 'Europa League',
  'uefa.nations': 'Nations League',
  'uefa.euro': 'EURO',
  'fifa.world': 'World Cup',
};

export function FootballLeagueCard({ competition, data, now, loading, ready, followed, selected, onExplore, onToggle, onTable, onTableKeyDown }: {
  competition: Competition; data?: FootballCompetitionData; now: number; loading: boolean; ready: boolean;
  followed: boolean; selected: boolean; onExplore: () => void; onToggle: () => void;
  onTable: () => void; onTableKeyDown: KeyboardEventHandler<HTMLButtonElement>;
}) {
  const next = data?.matches.filter(match => match.state === 'pre' && Date.parse(match.date) >= now).sort((a, b) => Date.parse(a.date) - Date.parse(b.date))[0];
  const name = shortNames[competition.id] ?? competition.name;
  const organiser = competition.id.startsWith('uefa.') ? 'UEFA' : competition.id.startsWith('fifa.') ? 'FIFA' : competition.region;
  return <article className="football-competition-wrap" data-league-id={competition.id} data-followed={followed || undefined} data-selected={selected || undefined} data-inactive={!next && !loading || undefined}>
    <div className="football-league-heading">
      <FootballLogo src={data?.logo} name={competition.name} />
      <div className="football-competition-copy">
        <span className="football-league-organiser">{organiser}</span>
        <button type="button" className="football-competition" onClick={onExplore} aria-label={`Explore ${competition.name}`} title={competition.name}>{name}</button>
      </div>
    </div>
    <div className="football-league-meta">
      <span className="football-league-next">{next ? <><span>Next: {footballFriendlyDate(next.date, now, next.timeConfirmed)}{!next.timeConfirmed ? ' · Time not set' : ''}</span>{footballLateNight(next) ? <FootballNight /> : null}</> : loading ? <LoadingLabel>Checking next match…</LoadingLabel> : 'No match listed'}</span>
      <FootballLeagueInfo name={competition.name} explanation={`${competition.name}. ${competition.guide}`} />
    </div>
    {followed ? <div className="football-league-actions"><button type="button" role="tab" id={`football-table-tab-${competition.id}`} className="football-view-table" aria-label={name} aria-selected={selected} aria-controls={`football-table-panel-${competition.id}`} tabIndex={selected ? 0 : -1} onClick={onTable} onKeyDown={onTableKeyDown}>{selected ? 'Viewing table ↓' : 'View table →'}</button></div> : null}
    <FootballStar name={competition.name} selected={followed} disabled={!ready} onClick={onToggle} />
  </article>;
}
