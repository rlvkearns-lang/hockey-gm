/** Contracts, the cap and the extra stat columns through the worker's views; an old save loads with contracts. */
import { describe, expect, it } from 'vitest';
import { newLeague, saveToJson, type LeagueFile } from '@hockey/league';
import leagueJson from '@hockey/data/league.json';
import type { FromWorker, PlayerView, Request, RosterView } from './protocol';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;
function setup() {
  const handler = createHandler(undefined, FILE);
  let id = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error(reply && reply.type === 'reply' && !reply.ok ? reply.error : 'no reply');
    return reply.data as T;
  };
  return { call };
}

describe('contracts in the views', () => {
  it("the Team page rows carry cap hit and the year it ends, the club's cap and the limit", () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 } as never);
    const v = call<RosterView>({ type: 'get', view: { kind: 'roster' } } as never);
    expect(v.capLimit).toBe(104_000_000);
    expect(v.cap.hit).toBeGreaterThan(8e7);
    const p = v.rows.find((r) => r.name === 'Elias Pettersson' && r.age > 20 && r.overall > 80)!;
    expect(p.cap).toBe(11_600_000);
    expect(p.until).toBe(2032);
    for (const r of v.rows) expect(r.cap === null).toBe(r.until === null);
  });

  it("the player page carries his contract by season, or null", () => {
    const { call } = setup();
    call({ type: 'new', club: 'VAN', seed: 1 } as never);
    const hronek = FILE.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.name === 'Filip Hronek')!;
    const v = call<PlayerView>({ type: 'get', view: { kind: 'player', id: hronek.id } } as never);
    expect(v.contract!.through).toBe('2031-32');
    expect(v.contract!.years[0]!.season).toBe('2026-27');
  });

  it('an old save (no contracts) loads with them from the bundled file', () => {
    const { call } = setup();
    const st = JSON.parse(saveToJson(newLeague(FILE, 'VAN', 5)));
    delete st.capLimits;
    for (const c of st.clubs) { delete c.cap; for (const p of c.players) delete p.contract; }
    call({ type: 'load', json: JSON.stringify(st) } as never);
    const v = call<RosterView>({ type: 'get', view: { kind: 'roster' } } as never);
    expect(v.capLimit).toBe(104_000_000);
    expect(v.rows.filter((r) => r.cap !== null).length).toBeGreaterThan(v.rows.length * 0.9);
  });
});
