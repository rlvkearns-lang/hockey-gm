/** `breaches`: the trade rules read on a state (the scorecard's check after every day). */
import prospectsJson from '@hockey/data/prospects.json';
import { describe, expect, it } from 'vitest';
import { breaches, newLeague, simDay, type LeagueState, type ProspectsFile } from '../src/index';
import { fakeSim, leagueFile, picksFile } from './helpers';
import { groupOf } from '../src/value';

const file = prospectsJson as unknown as ProspectsFile;
const mk = (seed = 3): LeagueState => newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, market: true, trades: true, picks: picksFile() });
const sim = fakeSim();
const swap = (st: LeagueState, id: string, f: (c: LeagueState['clubs'][number]) => LeagueState['clubs'][number]): LeagueState => ({ ...st, clubs: st.clubs.map((c) => (c.id === id ? f(c) : c)) });

describe('breaches', () => {
  it('none after any day of a staffed month (the real file starts some teams over a limit: only a rise counts)', () => {
    let s = mk();
    expect(breaches(s, s)).toEqual([]);
    for (let i = 0; i < 30 && s.phase === 'regular'; i++) {
      const pre = s;
      s = simDay(s, sim, { staff: true });
      expect(breaches(s, pre)).toEqual([]);
    }
  });

  it('names a team under the dressing numbers in the season', () => {
    const s = mk();
    const bare = swap(s, 'TOR', (c) => ({ ...c, players: c.players.filter((p) => groupOf(p.position) !== 'G') }));
    expect(breaches(bare)).toContain('TOR: fewer than 2 G');
  });

  it('names a team with more than three kept contracts', () => {
    const s = mk();
    const kept = swap(s, 'TOR', (c) => ({ ...c, deadMoney: [1, 2, 3, 4].map((i) => ({ id: `x${i}`, name: `X${i}`, hit: 1, through: '2099-00', kept: true as const })) }));
    expect(breaches(kept)).toContain('TOR: more than 3 kept contracts');
  });

  it('reads a cap over the limit only when it rose since the state before', () => {
    const s = mk();
    const over = swap(s, 'TOR', (c) => ({ ...c, players: c.players.map((p, i) => (i === 0 && p.contract !== null ? { ...p, contract: { ...p.contract, capHit: 90_000_000 } } : p)) }));
    expect(breaches(over, s)).toContain('TOR: over the cap');
    expect(breaches(over)).toContain('TOR: over the cap');
    expect(breaches(over, over)).toEqual([]);
  });
});
