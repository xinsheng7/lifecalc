import type { ReactNode } from 'react';
import { officialDriverUrl } from '@/src/utils/f1OfficialProfiles';

export function F1DriverLink({ name, id, children }: { name: string; id?: string; children?: ReactNode }) {
  return <a className="f1-driver-link" href={officialDriverUrl(name, id)} target="_blank" rel="noopener noreferrer" aria-label={`${name} — official F1 profile (opens in a new tab)`} title="View official F1 driver profile ↗">{children ?? name}</a>;
}
