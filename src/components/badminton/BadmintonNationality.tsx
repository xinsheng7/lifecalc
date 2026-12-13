import { useState } from 'react';
import { BADMINTON_COUNTRIES } from '../../data/badmintonCountries';

export function BadmintonNationality({ code }: { code: string }) {
  const country = BADMINTON_COUNTRIES[code];
  const [failed, setFailed] = useState(false);
  const showFlag = !!country && !failed;
  return <span className="badminton-nationality" title={country?.name ?? code}>
    {showFlag ? <img className="badminton-country-flag" src={country.flag} alt={`${country.name} flag`} width={20} height={14} loading="lazy" decoding="async" onError={() => setFailed(true)} /> : null}
    <span aria-hidden={showFlag || undefined}>{code}</span>
    {!showFlag && country ? <span className="sr-only"> ({country.name})</span> : null}
  </span>;
}
