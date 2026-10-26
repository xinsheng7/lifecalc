import { F1Media } from './F1Media';
import { f1TeamStyle, resolveF1TeamId } from '@/src/utils/f1TeamTheme';
import { officialTeamUrl } from '@/src/utils/f1OfficialProfiles';
export function F1TeamLink({ name, id, logo = true, subtitle }: { name: string; id?: string; logo?: boolean; subtitle?: string }) {
  const displayName = resolveF1TeamId(name) === 'red_bull' ? 'Red Bull Racing' : name;
  return <a href={officialTeamUrl(name, id)} target="_blank" rel="noopener noreferrer" className="f1-team-link f1-team-themed" style={f1TeamStyle(name, id)} aria-label={`${displayName} — official F1 team profile (opens in a new tab)`} title="View official F1 team profile ↗">
    {logo ? <F1Media type="team" id={id} name={displayName} /> : null}<span>{displayName}{subtitle ? <small className="f1-nationality">{subtitle}</small> : null}</span>
  </a>;
}
