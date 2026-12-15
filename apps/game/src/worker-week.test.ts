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
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
};

describe('a Week in the worker', () => {
  it('is the one-call Week when no offer arrives, and stops the day an offer arrives', () => {
    call({ type: 'new', club: 'VAN', seed: 7 });
    let stopped = 0, same = 0;
    for (let i = 0; i < 30 && (stopped === 0 || same === 0); i++) {
      const before = handler.state()!;
      const known = new Set(offersNow(before).map((o) => o.id));
      const whole = simUntil(before, simulateQuick, 'week');
      const arrives = offersNow(whole).some((o) => !known.has(o.id));
      call({ type: 'sim', stop: 'week' });
      const after = handler.state()!;
      if (!arrives) {
        expect(JSON.stringify(after)).toBe(JSON.stringify(whole));
        same++;
      } else {
        // Stopped at the end of the day the offer came, not later than the one-call Week, and the offer is open.
        expect(after.day).toBeLessThanOrEqual(whole.day);
        expect(offersNow(after).some((o) => !known.has(o.id))).toBe(true);
        const days = simUntil(before, simulateQuick, 'day');
        if (offersNow(days).some((o) => !known.has(o.id))) expect(after.day).toBe(days.day);
        stopped++;
      }
    }
    expect(same).toBeGreaterThan(0);
    expect(stopped).toBeGreaterThan(0);
  }, 240000);
});
