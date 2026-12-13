import { useEffect, useState } from 'react';
import { CalendarClock, MapPin } from 'lucide-react';
import { FootballDialog } from '../football/FootballCommon';
import { NbaCupBadge } from './NbaCupBadge';
import { NbaGameTeams } from './NbaGameCard';
import { NbaGameLeaders } from './NbaGameLeaders';
import type { NbaGame, NbaSnapshot, NbaTeam } from '../../types/nba';
import { nbaDate, nbaGameStatus, nbaIsStale, nbaSeasonLabel, nbaSnapshotValid, nbaTime } from '../../utils/nba';

const overviewCache = new Map<string, NbaSnapshot>();
const overviewPending = new Map<string, Promise<NbaSnapshot>>();
function loadNbaOverview(id: string) {
  const saved = overviewCache.get(id);
  if (saved && !nbaIsStale(saved, Date.now())) return Promise.resolve(saved);
  const pending = overviewPending.get(id); if (pending) return pending;
  const task = (async () => {
    const response = await fetch(`/api/nba/game?id=${encodeURIComponent(id)}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error('Extra box score details are unavailable. Showing the schedule report.');
    const raw: unknown = await response.json();
    if (!nbaSnapshotValid(raw) || raw.games.length !== 1 || raw.games[0].id !== id) throw new Error('Extra box score details could not be validated.');
    overviewCache.set(id, raw);
    for (const key of overviewCache.keys()) if (overviewCache.size > 40 && key !== id) overviewCache.delete(key);
    return raw;
  })().finally(() => overviewPending.delete(id));
  overviewPending.set(id, task);
  return task;
}
function sameNbaReport(game: NbaGame, extra: NbaGame) {
  return extra.id === game.id && Date.parse(extra.date) === Date.parse(game.date) && extra.home.id === game.home.id && extra.away.id === game.away.id && extra.home.score === game.home.score && extra.away.score === game.away.score && extra.state === game.state && (!game.seasonType || game.seasonType === 'unknown' || extra.seasonType === game.seasonType);
}
function mergeGame(base: NbaGame, detail: NbaGame): NbaGame {
  const merge = (team: NbaTeam, extra: NbaTeam): NbaTeam => ({
    ...team, periods: extra.periods?.length ? extra.periods : team.periods,
    statistics: { ...extra.statistics, ...Object.fromEntries(Object.entries(team.statistics ?? {}).filter(([, value]) => value !== undefined)) },
    leaders: team.leaders ? Object.fromEntries((['points', 'rebounds', 'assists'] as const).map(stat => [stat, extra.leaders?.[stat]?.length ? extra.leaders[stat] : team.leaders![stat]])) as NbaTeam['leaders'] : extra.leaders,
  });
  return { ...base, nbaCup: detail.nbaCup ?? base.nbaCup, home: merge(base.home, detail.home), away: merge(base.away, detail.away) };
}

export function NbaGameOverview({ game, snapshot, now, onClose }: { game: NbaGame; snapshot: NbaSnapshot; now: number; onClose: () => void }) {
  const [detail, setDetail] = useState<NbaSnapshot>();
  const [loading, setLoading] = useState(false), [error, setError] = useState<string>();
  useEffect(() => {
    if (!/^\d+$/.test(game.id) || !['in', 'post'].includes(game.state)) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const value = await loadNbaOverview(game.id);
        const extra = value.games[0];
        if (!sameNbaReport(game, extra)) throw new Error('The box score and schedule differ. Refresh NBA data to get the latest report.');
        if (active) { setDetail(value); setError(value.warning); }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Extra box score details are unavailable.');
      } finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [game]);
  const matchedDetail = detail && sameNbaReport(game, detail.games[0]) ? detail : undefined;
  const shown = matchedDetail ? mergeGame(game, matchedDetail.games[0]) : game;
  const periods = Math.max(4, ...[shown.away, shown.home].flatMap(team => team.periods?.map(entry => entry.period) ?? []));
  const scored = ['in', 'post'].includes(shown.state);
  const stale = nbaIsStale(snapshot, now);
  const updatedAt = matchedDetail?.fetchedAt ?? snapshot.fetchedAt;
  return <FootballDialog title="Game overview" className="nba-dialog" onClose={onClose}>
    <p className="nba-detail-status">{nbaGameStatus(shown, snapshot, now)} · {nbaSeasonLabel(shown.seasonType)}{shown.season ? ` · ${shown.season}` : ''}</p>
    {shown.nbaCup ? <p className="nba-cup-detail"><NbaCupBadge label={shown.nbaCup} showLabel /></p> : null}
    <NbaGameTeams game={shown} />
    <dl className="nba-overview-date" aria-label="Game details">
      <div className="nba-overview-meta-item">
        <span className="nba-overview-meta-icon" aria-hidden="true"><CalendarClock size={16} /></span>
        <div className="nba-overview-meta-body">
          <dt>Tip-off</dt>
          <dd><time dateTime={shown.date}>{nbaDate(shown.date)} · {shown.timeConfirmed ? `${nbaTime(shown.date)} MYT` : 'Time TBC'}</time></dd>
        </div>
      </div>
      <div className="nba-overview-meta-item">
        <span className="nba-overview-meta-icon" aria-hidden="true"><MapPin size={16} /></span>
        <div className="nba-overview-meta-body">
          <dt>Arena</dt>
          <dd className={shown.venue ? undefined : 'nba-overview-meta-missing'}>{shown.venue ?? 'Venue not reported'}</dd>
        </div>
      </div>
    </dl>
    {scored ? <section className="nba-periods" aria-label="Quarter-by-quarter score">
      <h3>Quarter scores</h3>
      <div className="nba-period-scroll" role="region" aria-label="Quarter scores table" tabIndex={0}><table><thead><tr><th scope="col">Team</th>{Array.from({ length: periods }, (_, index) => <th scope="col" key={index}>{index < 4 ? `Q${index + 1}` : index === 4 ? 'OT' : `${index - 3}OT`}</th>)}<th scope="col">TOT</th></tr></thead><tbody>{[shown.away, shown.home].map(team => <tr key={team.id}><th scope="row">{team.abbreviation}</th>{Array.from({ length: periods }, (_, index) => <td key={index}>{team.periods?.find(entry => entry.period === index + 1)?.score ?? '—'}</td>)}<td><strong>{team.score ?? '—'}</strong></td></tr>)}</tbody></table></div>
      {![shown.home, shown.away].every(team => team.periods?.length) ? <p className="nba-context">Missing or inconsistent period scores are shown as —.</p> : null}
    </section> : null}
    <NbaGameLeaders game={shown} />
    {scored ? <details className="nba-team-statistics"><summary>Team statistics</summary><table aria-label="Team statistics"><thead><tr><th scope="col">Stat</th><th scope="col">{shown.away.abbreviation}</th><th scope="col">{shown.home.abbreviation}</th></tr></thead><tbody>{([
      ['Field goal %', 'fieldGoalPct', true], ['3PT %', 'threePointPct', true], ['Rebounds', 'rebounds', false], ['Turnovers', 'turnovers', false],
    ] as const).map(([label, key, percentage]) => <tr key={key}><th scope="row">{label}</th>{[shown.away, shown.home].map(team => <td key={team.id}>{team.statistics?.[key] !== undefined ? `${team.statistics[key]}${percentage ? '%' : ''}` : '—'}</td>)}</tr>)}</tbody></table></details> : null}
    {loading || error ? <p className="nba-context" role="status">{loading ? 'Loading full box score…' : error}</p> : null}
    {stale ? <p className="nba-context">Saved provider report. Current game status may have changed.</p> : null}
    <p className="nba-context">Updated {nbaDate(updatedAt)}, {nbaTime(updatedAt)} MYT</p>
    {shown.url ? <a className="football-button nba-external" href={shown.url} target="_blank" rel="noreferrer">View full box score ↗</a> : null}
  </FootballDialog>;
}
