import { LoadingImage } from '../common/LoadingIndicator';
import { useState } from 'react';
import media from '@/src/data/f1Media.json';
import { F1Icon } from './F1Icon';
import { resolveF1TeamId } from '@/src/utils/f1TeamTheme';
export { resolveF1TeamId } from '@/src/utils/f1TeamTheme';

export function F1Media({ id, name, type, eager = false }: { id?: string; name: string; type: 'driver' | 'team'; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const teamId = id && id in media.teams ? id : resolveF1TeamId(name);
  const src = type === 'driver' ? (media.drivers as Record<string, string>)[id ?? ''] : (media.teams as Record<string, string>)[teamId];
  return <span data-driver={type === 'driver' ? id : undefined} className={`f1-media ${type === 'driver' ? 'f1-portrait' : 'f1-team-logo'}${id === 'tsunoda' ? ' f1-square-portrait' : ''}`}>
    {src && !failed ? <LoadingImage src={src} alt={`${name} ${type === 'driver' ? 'portrait' : 'logo'}`} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />
      : <F1Icon name={type} />}
  </span>;
}
