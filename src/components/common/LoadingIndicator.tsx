import { useState, useSyncExternalStore } from 'react';
import type { ImgHTMLAttributes, ReactNode } from 'react';
import { networkActivity } from '../../state/networkActivity';
import './loading.css';

export function LoadingSpinner({ className = '' }: { className?: string }) {
  return <span className={`loading-spinner ${className}`} aria-hidden="true" />;
}
export function LoadingLabel({ children }: { children: ReactNode }) {
  return <span className="loading-label"><LoadingSpinner />{children}</span>;
}
export function LoadingImage({ className = '', src, onLoad, onError, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [settledSource, setSettledSource] = useState<string>();
  const loading = !!src && settledSource !== src;
  return <img {...props} src={src} className={`${className}${loading ? ' media-loading' : ''}`} aria-busy={loading}
    onLoad={event => { setSettledSource(src); onLoad?.(event); }}
    onError={event => { setSettledSource(src); onError?.(event); }} />;
}
export function NetworkActivity() {
  const requests = useSyncExternalStore(networkActivity.subscribe, networkActivity.getSnapshot, () => 0);
  return requests > 0 ? <div className="network-activity" role="progressbar" aria-label="Loading data" aria-valuetext="Please wait"><span /></div> : null;
}
