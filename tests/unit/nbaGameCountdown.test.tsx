import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,act,cleanup} from '@testing-library/react';
import {NbaGameCountdown} from '../../src/components/nba/NbaGameCountdown';
afterEach(()=>{cleanup();vi.useRealTimers();});
it('ticks accurately and reaches awaiting tip-off without claiming live play',()=>{
 vi.useFakeTimers();const now=Date.parse('2026-11-04T12:00Z');vi.setSystemTime(now);render(<NbaGameCountdown date={new Date(now+65000).toISOString()} opponent="Detroit Pistons"/>);
 expect(screen.getByRole('timer').textContent).toBe('00:01:05');act(()=>vi.advanceTimersByTime(1000));expect(screen.getByRole('timer').textContent).toBe('00:01:04');act(()=>vi.advanceTimersByTime(64000));expect(screen.getByRole('timer').textContent).toBe('Awaiting tip-off');expect(screen.getByRole('timer').getAttribute('aria-live')).toBe('off');
});
it('includes full days in longer countdowns',()=>{vi.useFakeTimers();const now=Date.parse('2026-11-04T12:00Z');vi.setSystemTime(now);render(<NbaGameCountdown date={new Date(now+(2*86400+3*3600+4*60+5)*1000).toISOString()} opponent="Boston Celtics"/>);expect(screen.getByRole('timer').textContent).toBe('2d 03:04:05');});
