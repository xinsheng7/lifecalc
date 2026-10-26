import { describe, expect, it } from 'vitest';
import { f1TeamStyle, resolveF1TeamId } from '@/src/utils/f1TeamTheme';

describe('F1 team identity colours', () => {
  it('uses the same team colour for standings IDs and provider names', () => {
    for (const [id, name] of [['red_bull', 'Red Bull Racing'], ['rb', 'RB F1 Team'], ['haas', 'Haas F1 Team'], ['aston_martin', 'Aston Martin']]) {
      expect(resolveF1TeamId(name)).toBe(id);
      expect(f1TeamStyle(name)).toEqual(f1TeamStyle(undefined, id));
    }
    expect(f1TeamStyle('Ferrari')).not.toEqual(f1TeamStyle('McLaren'));
  });
  it('keeps historical and unknown teams separate from current teams', () => {
    expect(f1TeamStyle(undefined, 'sauber')).not.toEqual(f1TeamStyle('Audi'));
    expect(f1TeamStyle('Unknown Racing', 'unknown')).toEqual(f1TeamStyle());
    expect(resolveF1TeamId('Unknown Racing')).toBeUndefined();
  });
});
