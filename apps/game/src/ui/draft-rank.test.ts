/** RK does not move during the draft: a man's rank is his place in the public order of his whole class. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { DraftBoardView, ProspectPanelView } from '../protocol';
import { open, saves } from './test-rig';

let closed = '';
beforeAll(() => { closed = saves().closed; }, 120000);

describe('RK in the draft', () => {
  it('after three picks every man left keeps his rank, and the first row is not 1; the card and the panel agree', () => {
    const { call } = open(closed);
    call({ type: 'lotteryReveal', all: true });
    const before = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    for (let i = 0; i < 3; i++) call({ type: 'draftSim', until: 'next' });
    const after = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    expect(after.rows.length).toBe(before.rows.length - 3);
    const was = new Map(before.rows.map((r) => [r.id, r.rank]));
    for (const r of after.rows) expect(r.rank, r.id).toBe(was.get(r.id));
    // Three men are gone, so the best man left was not 1 unless he was first before.
    expect(after.rows[0]!.rank).toBe(was.get(after.rows[0]!.id));
    expect(after.rows[0]!.rank).toBeGreaterThan(1);
    const id = after.rows[2]!.id;
    expect(call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } }).row.rank).toBe(was.get(id));
    expect((call({ type: 'get', view: { kind: 'prospect', id } }) as { rank: number }).rank).toBe(was.get(id));
  });
});
