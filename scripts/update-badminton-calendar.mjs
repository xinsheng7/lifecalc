// Node 24: node scripts/update-badminton-calendar.mjs
// Rebuild the public offline seed from the same validated sources as /api/badminton.
import { writeFile } from 'node:fs/promises';
import { createBadmintonService } from '../src/server/badmintonProxy.ts';
const response = await createBadmintonService()(new Request('https://lifecalc.local/api/badminton?refresh=1'));
const snapshot = await response.json();
if (!response.ok || snapshot.warning) throw new Error(snapshot.error ?? snapshot.warning);
await writeFile(new URL('../src/data/badmintonCalendar.json', import.meta.url), `${JSON.stringify({ ...snapshot, cached: true }, null, 2)}\n`);
console.log(`Saved ${snapshot.tournaments.length} verified tournaments (${snapshot.windowStart} to ${snapshot.windowEnd}).`);
