import { useState } from 'react';

const TICKER_DOMAINS: Record<string, string> = {
  ANT: 'anthropic.com',
  SNDK: 'sandisk.com',
  NVDA: 'nvidia.com',
  MU: 'micron.com',
  AAPL: 'apple.com',
  SPMO: 'invesco.com',
  SPX: 'spglobal.com',
  AMD: 'amd.com',
  MSFT: 'microsoft.com',
  GOOG: 'google.com',
  GOOGL: 'google.com',
  AMZN: 'amazon.com',
  META: 'meta.com',
  TSLA: 'tesla.com',
  NFLX: 'netflix.com',
  AVGO: 'broadcom.com',
  TSM: 'tsmc.com',
  ASML: 'asml.com',
  INTC: 'intel.com',
  QCOM: 'qualcomm.com',
  ARM: 'arm.com',
  PLTR: 'palantir.com',
  ORCL: 'oracle.com',
  CRM: 'salesforce.com',
  ADBE: 'adobe.com',
  UBER: 'uber.com',
  SPOT: 'spotify.com',
  SHOP: 'shopify.com',
  COIN: 'coinbase.com',
  SMCI: 'supermicro.com',
  WDC: 'westerndigital.com',
  STX: 'seagate.com',
  JPM: 'jpmorganchase.com',
  V: 'visa.com',
  MA: 'mastercard.com',
  COST: 'costco.com',
  WMT: 'walmart.com',
  DIS: 'disney.com',
  NKE: 'nike.com',
  KO: 'coca-cola.com',
  MCD: 'mcdonalds.com',
  SBUX: 'starbucks.com',
  SPY: 'ssga.com',
  QQQ: 'invesco.com',
  VOO: 'vanguard.com',
  VTI: 'vanguard.com',
  SCHD: 'schwab.com',
  MAYBANK: 'maybank.com',
  '1155': 'maybank.com',
  CIMB: 'cimb.com',
  '1023': 'cimb.com',
  FRONTKN: 'frontken.com',
  '0128': 'frontken.com',
  PBBANK: 'publicbankgroup.com',
  '1295': 'publicbankgroup.com',
  TENAGA: 'tnb.com.my',
  '5347': 'tnb.com.my',
  YTL: 'ytl.com',
  '4677': 'ytl.com',
};

export function stockLogoUrl(symbol: string): string | null {
  const ticker = (symbol.split(':')[1] ?? symbol).toUpperCase().trim();
  const domain = TICKER_DOMAINS[ticker];
  return domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64` : null;
}

export function StockLogo({ symbol, name, size = 'md' }: { symbol: string; name?: string; size?: 'sm' | 'md' | 'lg' }) {
  const [failed, setFailed] = useState(false);
  const ticker = (symbol.split(':')[1] ?? symbol).toUpperCase();
  const url = stockLogoUrl(symbol);
  const initials = ticker.replace(/[^A-Z0-9]/g, '').slice(0, 4) || '?';

  if (!url || failed) {
    return (
      <span className={`stock-logo stock-logo-${size} stock-logo-fallback`} aria-hidden="true">
        {initials}
      </span>
    );
  }

  return (
    <span className={`stock-logo stock-logo-${size}`} aria-hidden="true">
      <img
        src={url}
        alt={name ? `${name} logo` : `${ticker} logo`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
