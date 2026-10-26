import { LoadingImage } from '../common/LoadingIndicator';
import { useState } from 'react';
import flags from '@/src/data/f1CountryFlags.json';

export function F1CountryFlag({ country }: { country: string }) {
  const [failed, setFailed] = useState(false);
  const src = (flags as Record<string, string>)[country];
  return src && !failed ? <LoadingImage className="f1-country-flag" src={src} alt={`${country} flag`} width={32} height={22}
    loading="lazy" decoding="async" onError={() => setFailed(true)} /> : null;
}
