import { describe, expect, it } from 'vitest';
import tracks from '../../src/data/f1Tracks.json';
import { trackFacts } from '../../src/data/f1TrackFacts';

describe('circuit fact coverage', () => {
  it('provides sourced facts for every available circuit image', () => {
    expect(Object.keys(trackFacts).sort()).toEqual(Object.keys(tracks).sort());
    for (const facts of Object.values(trackFacts)) {
      expect(facts.debut).toBeGreaterThanOrEqual(1950);
      expect(facts.length).toMatch(/^\d+\.\d{3} km$/);
      expect(facts.summary.length).toBeGreaterThan(40);
      expect(facts.features.length).toBeGreaterThanOrEqual(2);
      expect(facts.sources.length).toBeGreaterThan(0);
      expect(facts.sources.every(source => new URL(source.url).protocol === 'https:')).toBe(true);
    }
  });
});
