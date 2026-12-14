/** Every team on the clock: a computer team's running clock, its pick by itself when its wait is up, the pace, one request at a time. Fake timers, as in draft-clock.test.ts. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearClock, forgetClockMemory, PACE_KEY, pace, setPace, waitSeconds } from '../draft-clock';
import type { DraftBoardView, DraftDayView, Summary } from '../protocol';
import { draftPage } from './draft';
import { barClockText, dropRivalWait, resetDraftClockUi, startDraftClock, syncDraftClock } from './draft-clock';
import { topBar } from './nav';
import { click, open, page, saves } from './test-rig';

let closed = '';
beforeAll(() => { closed = saves().closed; }, 120000);
let stop: () => void = () => {};
beforeEach(() => {
  try { localStorage.clear(); } catch { /* none */ }
  forgetClockMemory(); resetDraftClockUi();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2027-06-25T20:00:00Z'));
});
afterEach(() => { stop(); stop = () => {}; vi.useRealTimers(); vi.restoreAllMocks(); document.body.replaceChildren(); });

const tick = async (ms: number) => { vi.advanceTimersByTime(ms); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const sims = (o: ReturnType<typeof open>) => o.sent.filter((m) => m.type === 'draftSim');
const dayOf = (o: ReturnType<typeof open>) => o.call<DraftDayView>({ type: 'get', view: { kind: 'draftDay' } });
/** The lottery over, another team on the clock; returns the draft, the wait and how many rival picks come before his first. */
function begun() {
  const o = open(closed);
  o.call({ type: 'lotteryReveal', all: true });
  const d = o.handler.state()!.draft!;
  const mine = d.picks.findIndex((p) => p.club === 'VAN');
  expect(d.picks[d.at]!.club, 'another team picks first with this save').not.toBe('VAN');
  expect(mine).toBeGreaterThanOrEqual(3);
  return { o, at: d.at, before: mine - d.at, wait: dayOf(o).wait! };
}

describe('the pace', () => {
  it('waitSeconds: Live is the wait, Quick a quarter of it (never under a second), At the click none', () => {
    expect(waitSeconds({ seconds: 28, timeout: false }, 'live')).toBe(28);
    expect(waitSeconds({ seconds: 28, timeout: false }, 'quick')).toBe(7);
    expect(waitSeconds({ seconds: 3, timeout: false }, 'quick')).toBe(1);
    expect(waitSeconds({ seconds: 28, timeout: true }, 'click')).toBeNull();
  });
  it('is Live until chosen, kept in localStorage, and the page works when storage throws', () => {
    expect(pace()).toBe('live');
    setPace('quick');
    expect(localStorage.getItem(PACE_KEY)).toBe('quick');
    forgetClockMemory();
    expect(pace()).toBe('quick');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    setPace('click');
    expect(pace()).toBe('click');
  });
  it('the band has "Live", "Quick", "At the click", the chosen one marked, and choosing one marks it and changes the wait', async () => {
    const { o, wait } = begun();
    const root = await page(draftPage, o.app);
    const btns = [...root.querySelectorAll<HTMLButtonElement>('.pace button')];
    expect(btns.map((b) => b.textContent)).toEqual(['Live', 'Quick', 'At the click']);
    expect(btns.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect(btns[0]!.className).toContain('tb');
    stop = startDraftClock(o.app);
    await click(btns[1]!);
    await tick(0);
    expect(pace()).toBe('quick');
    expect([...root.querySelectorAll('.pace button')].map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    await tick((waitSeconds(wait, 'quick')! - 1) * 1000);
    expect(sims(o)).toHaveLength(0);
    await tick(1000);
    expect(sims(o)).toHaveLength(1);
  });
});

describe('a computer team on the clock', () => {
  it('shows a running clock from 3:00 and picks once, by the one-pick request, when its wait is up and not before', async () => {
    const { o, at, wait } = begun();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    expect(root.querySelector('[data-clock="rival"]')!.textContent).toBe('3:00');
    await tick(1000);
    expect(root.querySelector('[data-clock="rival"]')!.textContent).toBe('2:59');
    await tick((wait.seconds - 2) * 1000);
    expect(sims(o)).toHaveLength(0);
    expect(o.handler.state()!.draft!.at).toBe(at);
    await tick(1000);
    expect(sims(o)).toEqual([{ type: 'draftSim', until: 'next' }]);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
    // The next team is on the clock with a clock of its own, started where the last was due.
    expect(root.querySelector('[data-clock="rival"]')).not.toBeNull();
    expect(o.sent.filter((m) => m.type === 'draftStaffPick')).toHaveLength(0);
  });
  it('one request at a time: while a pick is in flight the ticker sends no other', async () => {
    const { o, wait } = begun();
    const real = o.app.client.draftSim;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    o.app.client.draftSim = async (u: 'mine' | 'end' | 'next') => { await gate; return real(u); };
    await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    let calls = 0;
    const counted = o.app.client.draftSim;
    o.app.client.draftSim = (u) => { calls++; return counted(u); };
    await tick((wait.seconds + 20) * 1000);
    expect(calls).toBe(1);
    release();
    await tick(0);
    expect(sims(o)).toHaveLength(1);
  });
  it('"Next pick" during a wait makes exactly one pick and drops the wait: no late timer fires a second', async () => {
    const { o, at, wait } = begun();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick(3000);
    await click(root.querySelector<HTMLButtonElement>('button[data-act="next"]')!);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
    expect(sims(o)).toHaveLength(1);
    // Past when the old wait would have fallen due: nothing more, since the next team's wait started at the click.
    const next = dayOf(o).wait!;
    const left = Math.min(wait.seconds, next.seconds) - 3 - 1;
    await tick(Math.max(0, left) * 1000);
    expect(sims(o)).toHaveLength(1);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
  });
  it('"Sim to my pick" drops the wait at once', async () => {
    const { o, wait } = begun();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick(2000);
    await click(root.querySelector<HTMLButtonElement>('button[data-act="sim-mine"]')!);
    expect(sims(o)).toHaveLength(1);
    expect(o.handler.state()!.draft!.picks[o.handler.state()!.draft!.at]!.club).toBe('VAN');
    await tick((wait.seconds + 5) * 1000);
    expect(sims(o)).toHaveLength(1);
    expect(root.querySelector('[data-clock="rival"]')).toBeNull();
  });
  it('"At the click": no clock for the other teams and no request by itself', async () => {
    setPace('click');
    const { o, at } = begun();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    expect(root.querySelector('[data-clock="rival"]')).toBeNull();
    await tick(600_000);
    expect(o.sent.filter((m) => m.type === 'draftSim' || m.type === 'draftStaffPick')).toHaveLength(0);
    expect(o.handler.state()!.draft!.at).toBe(at);
    expect(barClockText()).toBe('');
  });
  it('no wait before the draft has begun: until the Draft page is opened, then it runs on every page', async () => {
    const { o, at, wait } = begun();
    const day = dayOf(o);
    expect(day.at).toBe(0);
    syncDraftClock(day, Date.now(), false);
    expect(barClockText()).toBe('');
    stop = startDraftClock(o.app);
    await tick(600_000);
    expect(sims(o)).toHaveLength(0);
    syncDraftClock(day, Date.now(), true);
    expect(barClockText()).toBe(` · ${day.onClock!.club} 3:00`);
    syncDraftClock(day, Date.now(), false);
    await tick(wait.seconds * 1000);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
  });
  it('the Draft page left behind: the picks keep coming, the page is not redrawn, the bar shows the team and its clock', async () => {
    const { o, at, wait } = begun();
    const summary = (): Summary => o.call<Summary>({ type: 'get', view: { kind: 'summary' } });
    const b = topBar(() => {}, () => {});
    document.body.append(b.el);
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    b.update(summary(), 'home');
    const code = dayOf(o).onClock!.club;
    expect(b.el.querySelector('.sim a[data-step]')!.textContent).toBe(`Draft · ${code} 3:00`);
    await tick(2000);
    expect(b.el.querySelector('.sim a[data-step]')!.textContent).toBe(`Draft · ${code} 2:58`);
    // The bar is redrawn on every summary and keeps working (the swipe-back trail redraws it too).
    b.update(summary(), 'draft');
    await tick(1000);
    expect(b.el.querySelector('.sim a[data-step]')!.textContent).toBe(`Draft · ${code} 2:57`);
    root.remove();
    const replaced = vi.spyOn(root, 'replaceChildren');
    await tick((wait.seconds - 3) * 1000);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
    expect(replaced).not.toHaveBeenCalled();
    const code2 = dayOf(o).onClock!.club;
    b.update(summary(), 'home');
    expect(b.el.querySelector('.sim a[data-step]')!.textContent).toMatch(new RegExp(`^Draft · ${code2} \\d:\\d\\d$`));
  });
  it('a tab that slept: the picks that fell due are made one a tick, none in a burst', async () => {
    const { o, at, before } = begun();
    await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    vi.setSystemTime(Date.now() + 3_600_000);       // timers did not run meanwhile
    expect(sims(o)).toHaveLength(0);
    for (let n = 1; n <= before - 1; n++) {
      await tick(1000);
      expect(sims(o)).toHaveLength(n);
      expect(o.handler.state()!.draft!.at).toBe(at + n);
    }
    // His own pick is next: his clock starts, as today, and no rival timer runs.
    await tick(1000);
    expect(o.handler.state()!.draft!.at).toBe(at + before);
    expect(sims(o)).toHaveLength(before);
    expect(barClockText()).toMatch(/^ · \d:\d\d$/);
  });
  it('a reload in the middle of a wait: the draft is where it was, the wait starts again, nothing is picked twice', async () => {
    const { o, at, wait } = begun();
    await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick((wait.seconds - 2) * 1000);
    stop();
    forgetClockMemory(); resetDraftClockUi();         // the page is gone and comes back
    expect(o.handler.state()!.draft!.at).toBe(at);
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    expect(root.querySelector('[data-clock="rival"]')!.textContent).toBe('3:00');
    await tick((wait.seconds - 1) * 1000);
    expect(sims(o)).toHaveLength(0);
    await tick(1000);
    expect(sims(o)).toHaveLength(1);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
  });
  it('a new game or a load clears a running wait', async () => {
    const { o, at, wait } = begun();
    await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick(2000);
    clearClock(); dropRivalWait();
    expect(barClockText()).toBe('');
    await tick((wait.seconds + 10) * 1000);
    expect(sims(o)).toHaveLength(0);
    expect(o.handler.state()!.draft!.at).toBe(at);
  });
  it('his own pick: his 3:00 starts and the staff pick at 0:00 as before, with no rival request in between', async () => {
    const { o } = begun();
    o.call({ type: 'draftSim', until: 'mine' });
    o.sent.length = 0;
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    expect(root.querySelector('.clock-count')!.textContent).toBe('3:00');
    expect(root.querySelector('[data-clock="rival"]')).toBeNull();
    await tick(179_000);
    const picks = () => o.sent.filter((m) => m.type === 'draftSim' || m.type === 'draftStaffPick').map((m) => m.type);
    expect(picks()).toEqual([]);
    await tick(1000);
    expect(picks()).toEqual(['draftStaffPick']);
  });
  it('his pick comes up while he is on another page: his clock starts there', async () => {
    const { o, wait } = begun();
    await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    // The rival picks until it is his turn, with no Draft page open.
    document.body.replaceChildren();
    for (let i = 0; i < 40 && dayOf(o).onClock?.mine !== true; i++) await tick((wait.seconds + 70) * 1000);
    expect(dayOf(o).onClock!.mine).toBe(true);
    expect(barClockText()).toMatch(/^ · \d:\d\d$/);
    const left = barClockText();
    await tick(10_000);
    expect(barClockText()).not.toBe(left);
  });
  it('a time out by a team: a "Time out" mark beside its clock after a third of its wait, and its clock gains 5:00', async () => {
    const day = { year: 2027, done: false, auto: false, at: 5, lottery: [], lotteryOf: 0, onClock: { round: 1, overall: 6, club: 'COL', mine: false }, wait: { seconds: 30, timeout: true } } as unknown as DraftDayView;
    syncDraftClock(day, Date.now(), true);
    expect(barClockText()).toBe(' · COL 3:00');
    vi.setSystemTime(Date.now() + 9000);
    expect(barClockText()).toBe(' · COL 2:51');
    vi.setSystemTime(Date.now() + 1000);
    expect(barClockText()).toBe(' · COL 7:50');
  });
  it('the band shows the "Time out" mark of a team that calls one, and no sentence or "club" anywhere in it', async () => {
    const { o, wait } = begun();
    const root = await page(draftPage, o.app);
    const mark = root.querySelector<HTMLElement>('[data-clock="rival-mark"]');
    expect(wait.timeout === (mark !== null)).toBe(true);
    if (mark !== null) expect(mark.hidden).toBe(true);
    const band = root.querySelector('.draft-bar')!.textContent!;
    expect(band).not.toMatch(/club/i);
    expect(band).toContain('Live');
  });
});
