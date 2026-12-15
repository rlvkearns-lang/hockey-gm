/** A Week in the worker is the same days one at a time: the state is the one a single league call gives, and it stops at the end of the day an offer to the GM arrives. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import picksJson from '@hockey/data/picks.json';
import prospectsJson from '@hockey/data/prospects.json';
import { offersNow, simUntil, type LeagueFile, type PicksFile, type ProspectsFile } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import type { FromWorker, Request } from './protocol';
import { createHandler } from './worker';

const handler = createHandler(undefined, leagueJson as unknown as LeagueFile, undefined, undefined, prospectsJson as unknown as ProspectsFile, undefined, picksJson as unknown as PicksFile);
let n = 0;
let progress: { done: number; total: number }[] = [];
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  progress = [];
  handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; else if (m.type === 'progress') progress.push({ done: m.done, total: m.total }); });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
};

describe('a Week in the worker', () => {
  it('is the one-call Week when no offer arrives, and stops the day an offer arrives', () => {
    call({ type: 'new', club: 'VAN', seed: 7 });
    let stopped = 0, same = 0, early = 0;
    for (let i = 0; i < 30 && (stopped === 0 || same === 0); i++) {
      const before = handler.state()!;
      const known = new Set(offersNow(before).map((o) => o.id));
      const whole = simUntil(before, simulateQuick, 'week');
      // An offer arrives when one that was not open at the start is open at the end of any day of the week (it may be gone again by the week's last day).
      let cur = before, day = -1;
      while (cur.day < whole.day) { cur = simUntil(cur, simulateQuick, 'day'); if (offersNow(cur).some((o) => !known.has(o.id))) { day = cur.day; break; } }
      const arrives = day >= 0;
      call({ type: 'sim', stop: 'week' });
      const after = handler.state()!;
      if (!arrives) {
        expect(JSON.stringify(after)).toBe(JSON.stringify(whole));
        same++;
      } else {
        // It stops at the end of the first day on which an offer is open, which is before the one-call Week's last day.
        expect(after.day).toBe(day);
        expect(offersNow(after).some((o) => !known.has(o.id))).toBe(true);
        if (after.day < whole.day) early++;
        stopped++;
      }
    }
    expect(same).toBeGreaterThan(0);
    expect(stopped).toBeGreaterThan(0);
    expect(early).toBeGreaterThan(0);
  }, 240000);

  it('a Week begun with an offer already open is not stopped by it', () => {
    call({ type: 'new', club: 'VAN', seed: 7 });
    let tested = false;
    for (let i = 0; i < 40 && !tested; i++) {
      const before = handler.state()!;
      const known = new Set(offersNow(before).map((o) => o.id));
      const whole = simUntil(before, simulateQuick, 'week');
      if (known.size > 0 && !offersNow(whole).some((o) => !known.has(o.id))) {
        call({ type: 'sim', stop: 'week' });
        expect(handler.state()!.day).toBe(whole.day);
        expect(JSON.stringify(handler.state())).toBe(JSON.stringify(whole));
        tested = true;
      } else call({ type: 'sim', stop: 'week' });
    }
    expect(tested).toBe(true);
  }, 240000);

  it('reports the Week\'s own total: done rises over a constant total and ends full when nothing stops it', () => {
    call({ type: 'new', club: 'VAN', seed: 7 });
    let full = 0;
    for (let i = 0; i < 12; i++) {
      const before = handler.state()!;
      const known = new Set(offersNow(before).map((o) => o.id));
      const whole = simUntil(before, simulateQuick, 'week');
      const arrives = offersNow(whole).some((o) => !known.has(o.id));
      call({ type: 'sim', stop: 'week' });
      expect(progress.length).toBeGreaterThan(0);
      expect(new Set(progress.map((p) => p.total)).size).toBe(1);
      expect(progress[0]!.done).toBeLessThan(progress[0]!.total);
      for (let k = 1; k < progress.length; k++) expect(progress[k]!.done).toBeGreaterThan(progress[k - 1]!.done);
      if (!arrives) { expect(progress.at(-1)!.done).toBe(progress[0]!.total); full++; }
    }
    expect(full).toBeGreaterThan(0);
  }, 240000);
});
