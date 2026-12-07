/** T12.2: ratings are stored to one decimal on the raised scale and shown as whole numbers by the view-models. */
import { describe, expect, it } from 'vitest';
import type { LeagueFile } from '@hockey/league';
import leagueJson from '@hockey/data/league.json';
import type { FromWorker, PlayerView, Request, RosterView } from './protocol';
import { starsOf } from './format';
import { wholeRating } from './views';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;

describe('shown ratings', () => {
  it('round to a whole number', () => {
    expect([65.4, 65.5, 78.7, 99, 97.6].map(wholeRating)).toEqual([65, 66, 79, 99, 98]);
  });
  it('are Math.round of the stored value on the roster and the player page', () => {
    const handler = createHandler(undefined, FILE);
    let id = 0;
    const call = <T,>(msg: Request): T => {
      let reply: FromWorker | undefined;
      handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
      if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
      return reply.data as T;
    };
    call({ type: 'new', club: 'TOR', seed: 1 } as never);
    const stored = new Map(FILE.clubs.flatMap((c) => c.players).map((p) => [p.id, p]));
    const roster = call<RosterView>({ type: 'get', view: { kind: 'roster' } } as never);
    const rows = roster.rows;
    expect(rows.length).toBeGreaterThan(20);
    for (const r of rows) {
      expect(Number.isInteger(r.overall)).toBe(true);
      expect(r.overall, r.name).toBe(Math.round(stored.get(r.id)!.overall));
      const pv = call<PlayerView>({ type: 'get', view: { kind: 'player', id: r.id } } as never);
      expect(pv.overall).toBe(r.overall);
      for (const g of pv.ratings) for (const it of g.items) expect(Number.isInteger(it.value), `${r.name} ${it.key}`).toBe(true);
    }
  });
  it('every rating group carries stars from its whole-number value', () => {
    const handler = createHandler(undefined, FILE);
    let id = 0;
    const call = <T,>(msg: Request): T => {
      let reply: FromWorker | undefined;
      handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
      if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
      return reply.data as T;
    };
    call({ type: 'new', club: 'TOR', seed: 1 } as never);
    const rows = call<RosterView>({ type: 'get', view: { kind: 'roster' } } as never).rows;
    let goalies = 0;
    for (const r of rows) {
      const pv = call<PlayerView>({ type: 'get', view: { kind: 'player', id: r.id } } as never);
      if (pv.position === 'G') goalies++;
      expect(pv.ratings.length).toBeGreaterThan(0);
      for (const g of pv.ratings) {
        const avg = Math.round(g.items.reduce((s, x) => s + x.value, 0) / g.items.length);
        expect(g.stars, `${r.name} ${g.group}`).toBe(starsOf(avg));
      }
    }
    expect(goalies).toBeGreaterThan(0);
  });
});
