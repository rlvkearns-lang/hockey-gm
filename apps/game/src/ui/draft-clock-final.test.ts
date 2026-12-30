/**
 * The draft clock, from the final review: the last pick by the clock while he is on another page, the autosave by the clock, the shown clock on a pace change and in a catch-up,
 * a command clicked while a pick by the clock is in flight, and a whole draft through the ticker. Fake timers, as in draft-clock-rivals.test.ts.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetClockMemory, setPace, waitSeconds } from '../draft-clock';
import type { DraftDayView } from '../protocol';
import { autosave } from '../store';
import { draftPage } from './draft';
import { barClockText, holdForGame, releaseGame, resetDraftClockUi, startDraftClock } from './draft-clock';
import { click, open, page, saves } from './test-rig';

vi.mock('../store', async (orig) => ({ ...(await orig<typeof import('../store')>()), autosave: vi.fn(async () => true) }));

let closed = '';
beforeAll(() => { closed = saves().closed; }, 120000);
let stop: () => void = () => {};
beforeEach(() => {
  try { localStorage.clear(); } catch { /* none */ }
  forgetClockMemory(); resetDraftClockUi();
  vi.mocked(autosave).mockClear();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2027-06-25T20:00:00Z'));
});
afterEach(() => { stop(); stop = () => {}; vi.useRealTimers(); vi.restoreAllMocks(); document.body.replaceChildren(); });

const tick = async (ms: number) => { vi.advanceTimersByTime(ms); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const sims = (o: ReturnType<typeof open>) => o.sent.filter((m) => m.type === 'draftSim');
const dayOf = (o: ReturnType<typeof open>) => o.call<DraftDayView>({ type: 'get', view: { kind: 'draftDay' } });
const rivalText = (root: HTMLElement) => root.querySelector('[data-clock="rival"]')?.textContent ?? null;
/** The lottery over, another team on the clock. */
function begun() {
  const o = open(closed);
  o.call({ type: 'lotteryReveal', all: true });
  const d = o.handler.state()!.draft!;
  expect(d.picks[d.at]!.club, 'another team picks first with this save').not.toBe('VAN');
  return { o, at: d.at, wait: dayOf(o).wait! };
}
/** The draft at its last pick, another team's: the pick before it is his (moved to him in the save), so a few requests bring the draft there. */
function atLast() {
  const j = JSON.parse(closed) as { draft: { picks: { club: string }[] } };
  const last = j.draft.picks.length - 1;
  if (j.draft.picks[last]!.club === 'VAN') j.draft.picks[last]!.club = 'EDM';
  j.draft.picks[last - 1]!.club = 'VAN';
  const o = open(JSON.stringify(j));
  o.call({ type: 'lotteryReveal', all: true });
  while (o.handler.state()!.draft!.at < last) o.call(dayOf(o).onClock!.mine ? { type: 'draftStaffPick' } : { type: 'draftSim', until: 'mine' });
  o.sent.length = 0;
  return { o, wait: dayOf(o).wait! };
}
/** `fn` held until `release` is called. */
function gate<A extends unknown[], R>(fn: (...a: A) => Promise<R>) {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => { release = r; });
  return { run: async (...a: A) => { await held; return fn(...a); }, release: () => release() };
}

describe('the last pick of the draft by the clock', () => {
  it('while he is on another page: the pick is made, the draft is over, the route does not change', async () => {
    const { o, wait } = atLast();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    root.remove();                                   // he opened another page
    await tick((wait.seconds + 1) * 1000);
    expect(sims(o)).toHaveLength(1);
    expect(dayOf(o).done).toBe(true);
    expect(o.went).toEqual([]);
  });
  it('on the Draft page: it goes on to Contracts', async () => {
    const { o, wait } = atLast();
    await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick((wait.seconds + 1) * 1000);
    expect(dayOf(o).done).toBe(true);
    expect(o.went).toEqual(['#/contracts']);
  });
});

/** The draft at its last pick, his own: a few requests bring it there (the save's last pick moved to him). */
function atLastMine() {
  const j = JSON.parse(closed) as { draft: { picks: { club: string }[] } };
  const last = j.draft.picks.length - 1;
  j.draft.picks[last]!.club = 'VAN';
  const o = open(JSON.stringify(j));
  o.call({ type: 'lotteryReveal', all: true });
  while (o.handler.state()!.draft!.at < last) o.call(dayOf(o).onClock!.mine ? { type: 'draftStaffPick' } : { type: 'draftSim', until: 'mine' });
  o.sent.length = 0;
  return o;
}
describe('the last pick of the draft by the staff at 0:00 (his clock ran out)', () => {
  it('while he is on another page: the pick is made, the draft is over, the route does not change', async () => {
    const o = atLastMine();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    root.remove();
    await tick(181_000);
    expect(o.sent.filter((m) => m.type === 'draftStaffPick')).toHaveLength(1);
    expect(dayOf(o).done).toBe(true);
    expect(o.went).toEqual([]);
  });
  it('on the Draft page: it goes on to Contracts', async () => {
    const o = atLastMine();
    await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick(181_000);
    expect(dayOf(o).done).toBe(true);
    expect(o.went).toEqual(['#/contracts']);
  });
});

describe('the autosave of picks by the clock', () => {
  it('saved on every eighth pick by the clock and on the one that brings his team on the clock; not on the others', async () => {
    const { o } = begun();
    setPace('quick');
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    root.remove();                                    // on another page: nothing is drawn, the picks by the clock go on
    // To his first pick, then the staff's pick for him at 0:00, then the picks by the clock to his second.
    let guard = 0;
    const end = performance.now() + 50_000;           // a loop that runs past its test's time is cut off, not left running
    const on = () => guard++ < 2000 && performance.now() < end;
    const mineNow = () => { const d = o.handler.state()!.draft!; return d.picks[d.at]?.club === 'VAN'; };
    while (!mineNow() && on()) await tick(1000);
    await tick(181_000);                              // his 3:00 runs out: the staff pick for him
    expect(mineNow()).toBe(false);
    vi.mocked(autosave).mockClear();
    const from = sims(o).length;
    while (!mineNow() && on()) await tick(1000);
    const k = sims(o).length - from;
    expect(k).toBeGreaterThan(SAVE_EVERY);
    expect(vi.mocked(autosave)).toHaveBeenCalledTimes(Math.floor((k - 1) / SAVE_EVERY) + 1);
  }, 60000);
});
const SAVE_EVERY = 8;

describe('the shown clock of the team on the clock', () => {
  it('a pace change keeps the clock where it is (no jump back to 3:00); the wait is measured from when it began', async () => {
    const { o, wait } = begun();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick(10_000);
    expect(rivalText(root)).toBe('2:50');
    await click(root.querySelectorAll<HTMLButtonElement>('.pace button')[1]!);
    await tick(0);
    expect(rivalText(root)).toBe('2:50');
    const quick = waitSeconds(wait, 'quick')!;
    // Past the quick wait already: the pick comes at the next tick.
    if (quick <= 10) { await tick(1000); expect(sims(o)).toHaveLength(1); }
    else { await tick((quick - 10 - 1) * 1000); expect(sims(o)).toHaveLength(0); await tick(1000); expect(sims(o)).toHaveLength(1); }
  });
  it('a catch-up after a slept tab shows each team\'s clock from when it came up, not 0:00', async () => {
    const { o } = begun();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    vi.setSystemTime(Date.now() + 3_600_000);
    for (let n = 0; n < 2; n++) {
      await tick(1000);
      expect(sims(o)).toHaveLength(n + 1);
      if (dayOf(o).onClock!.mine) break;
      expect(rivalText(root)).not.toBe('0:00');
      expect(barClockText()).not.toMatch(/ 0:00$/);
    }
  });
});

describe('a command while a pick by the clock is in flight', () => {
  it('"Next pick" and "Sim to my pick" clicked meanwhile make no pick of their own: one pick is made', async () => {
    const { o, at, wait } = begun();
    const g = gate(o.app.client.draftSim);
    o.app.client.draftSim = g.run;
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick(wait.seconds * 1000);                 // the pick by the clock is asked for and held
    root.querySelector<HTMLButtonElement>('button[data-act="next"]')!.click();
    root.querySelector<HTMLButtonElement>('button[data-act="sim-mine"]')!.click();
    g.release();
    await tick(0);
    expect(sims(o)).toHaveLength(1);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
  });
  it('"Next pick", and he leaves the page before it lands: the next team\'s clock runs and it picks', async () => {
    const { o, at } = begun();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    const g = gate(o.app.client.draftSim);
    o.app.client.draftSim = g.run;
    root.querySelector<HTMLButtonElement>('button[data-act="next"]')!.click();
    root.remove();
    g.release();
    await tick(0);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
    for (let i = 0; i < 6 && o.handler.state()!.draft!.at === at + 1; i++) await tick(60_000);
    expect(o.handler.state()!.draft!.at).toBeGreaterThan(at + 1);
  });
  it('a load sent while it is in flight: its reply is not applied (no summary, no redraw, no wait started)', async () => {
    const { o, wait } = begun();
    const g = gate(o.app.client.draftSim);
    o.app.client.draftSim = g.run;
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick(wait.seconds * 1000);
    const summaries = vi.spyOn(o.app, 'setSummary');
    const redrawn = vi.spyOn(root, 'replaceChildren');
    holdForGame();                                   // a load is sent
    g.release();
    await tick(0);
    expect(sims(o)).toHaveLength(1);                 // the worker made it in the old game
    expect(summaries).not.toHaveBeenCalled();
    expect(redrawn).not.toHaveBeenCalled();
    expect(barClockText()).toBe('');
    expect(vi.mocked(autosave)).not.toHaveBeenCalled();
    releaseGame();
  });
});

describe('a draft through the ticker', () => {
  // Cut to two rounds (64 picks): the whole 224-pick draft took well over the 20 seconds this test may take (about half a second a pick with the page drawn).
  it('two rounds: Live, a switch to Quick, a "Next pick", another page, a hidden stretch, his pick by his click and by the staff at 0:00; one request at a time; one request a pick', async () => {
    const { o } = begun();
    let out = 0, most = 0;
    const counted = <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => { out++; most = Math.max(most, out); try { return await fn(...a); } finally { out--; } };
    o.app.client.draftSim = counted(o.app.client.draftSim);
    o.app.client.draftStaffPick = counted(o.app.client.draftStaffPick);
    o.app.client.draftPick = counted(o.app.client.draftPick);
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    const ROUNDS = 64;
    const made = () => o.handler.state()!.draft!.picks.filter((p) => p.prospect !== null).length;
    const mineNow = () => { const d = o.handler.state()!.draft!; return !d.done && d.picks[d.at]?.club === 'VAN'; };
    let guard = 0, switched = false, nexted = false, away = false, slept = false, staff = 0, clicks = 0;
    const t0 = performance.now(), end = t0 + 55_000;   // a loop that runs past its test's time is cut off, not left running
    while (made() < ROUNDS && guard++ < 2000 && performance.now() < end) {
      const n = made();
      if (!switched && n >= 3 && !mineNow()) { await click(root.querySelectorAll<HTMLButtonElement>('.pace button')[1]!); switched = true; }
      else if (!nexted && n >= 12 && !mineNow()) { await click(root.querySelector<HTMLButtonElement>('button[data-act="next"]')!); nexted = true; }
      // Round 1: his pick by his click on the Draft page. Then he leaves the page; round 2: the staff pick for him at 0:00.
      else if (mineNow() && clicks === 0) { await click(root.querySelector<HTMLButtonElement>('button[data-act="draft"]')!); clicks++; continue; }
      else if (!away && clicks === 1 && !mineNow()) { root.remove(); away = true; }
      else if (!slept && away && n >= 40 && !mineNow()) { vi.setSystemTime(Date.now() + 60_000); slept = true; }
      else if (mineNow()) { await tick(181_000); staff++; continue; }
      await tick(1000);
    }
    console.log(`two rounds through the ticker: ${Math.round(performance.now() - t0)} ms, ${guard} steps`);
    expect([switched, nexted, away, slept, clicks, staff]).toEqual([true, true, true, true, 1, 1]);
    expect(made()).toBe(ROUNDS);
    expect(o.sent.filter((m) => m.type === 'draftSim' || m.type === 'draftStaffPick' || m.type === 'draftPick')).toHaveLength(ROUNDS);
    expect(o.sent.filter((m) => m.type === 'draftStaffPick')).toHaveLength(1);
    expect(most).toBe(1);
    expect(o.statuses.filter((x) => x.startsWith('Not done'))).toEqual([]);
    expect(o.went).toEqual([]);
  }, 60000);
});
