/** The draft clock: 3:00 a pick on the GM's turn, three five-minute time outs, the staff's pick at 0:00, kept across a reload, never fatal without storage. Fake timers. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearClock, CLOCK_KEY, DRAFT_CLOCK, forgetClockMemory } from '../draft-clock';
import type { DraftBoardView, Summary } from '../protocol';
import { draftPage } from './draft';
import { resetDraftClockUi, startDraftClock } from './draft-clock';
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

const count = (root: HTMLElement) => root.querySelector('.clock-count')?.textContent ?? null;
const timeout = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[data-act="timeout"]');
const board = (o: ReturnType<typeof open>) => o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
const tick = async (ms: number) => { vi.advanceTimersByTime(ms); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
/** A draft with the lottery over and the GM's team on the clock. */
function onClock() {
  const o = open(closed);
  o.call({ type: 'lotteryReveal', all: true });
  o.call({ type: 'draftSim', until: 'mine' });
  const d = o.handler.state()!.draft!;
  expect(d.picks[d.at]!.club).toBe('VAN');
  return o;
}

describe('the clock on the GM\'s pick', () => {
  it('the band shows 3:00 and counts down; the setting block holds the three numbers', async () => {
    expect(DRAFT_CLOCK).toEqual({ pickSeconds: 180, timeoutSeconds: 300, timeouts: 3 });
    const o = onClock();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    expect(count(root)).toBe('3:00');
    expect(root.querySelector('.clock-cell')!.textContent).toContain('On the clock');
    await tick(1000);
    expect(count(root)).toBe('2:59');
    await tick(60_000);
    expect(count(root)).toBe('1:59');
    await tick(90_000);
    expect(count(root)).toBe('0:29');
    expect(root.querySelector('.clock-count')!.classList.contains('low')).toBe(true);
    expect(timeout(root)!.textContent).toBe('Time out · 3');
  });
  it('"Time out" adds 5:00 and counts one: 3, 2, 1, 0, and the button is off at none', async () => {
    const o = onClock();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await tick(20_000);
    expect(count(root)).toBe('2:40');
    for (const [n, shown] of [[2, '7:40'], [1, '12:40'], [0, '17:40']] as const) {
      await click(timeout(root)!);
      expect(timeout(root)!.textContent).toBe(`Time out · ${n}`);
      expect(count(root)).toBe(shown);
    }
    expect(timeout(root)!.disabled).toBe(true);
    await click(timeout(root)!);
    expect(count(root)).toBe('17:40');
    expect(root.querySelector('.clock-count')!.classList.contains('low')).toBe(false);
  });
  it('at 0:00 the staff make exactly one pick for his team, auto draft stays off, the status says so and the page redraws', async () => {
    const o = onClock();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    const at = o.handler.state()!.draft!.at;
    await tick(179_000);
    expect(o.handler.state()!.draft!.at).toBe(at);
    await tick(1000);
    const d = o.handler.state()!.draft!;
    expect(d.at).toBe(at + 1);
    expect(d.auto).toBe(false);
    const made = d.picks[at]!;
    expect(made.club).toBe('VAN');
    expect(made.prospect).not.toBeNull();
    const name = o.statuses.at(-1);
    expect(name).toMatch(/^Staff pick · .+/);
    // The same man auto draft would have taken: a twin state with auto on takes him.
    const twin = open(closed);
    twin.call({ type: 'lotteryReveal', all: true });
    twin.call({ type: 'draftSim', until: 'mine' });
    twin.call({ type: 'draftAuto', on: true });
    twin.call({ type: 'draftSim', until: 'next' });
    expect(twin.handler.state()!.draft!.picks[at]!.prospect).toBe(made.prospect);
    await tick(10_000);
    expect(o.handler.state()!.draft!.at).toBe(at + 1);
    expect(count(root)).toBeNull();
    expect(root.querySelector('button[data-act="next"]')).not.toBeNull();
    expect(o.sent.filter((m) => m.type === 'draftStaffPick')).toHaveLength(1);
  });
  it('a staff pick made after the Draft page has been left redraws nothing: the page is not painted or scrolled from another page', async () => {
    const o = onClock();
    const scrolled = vi.fn();
    window.scrollTo = scrolled as unknown as typeof window.scrollTo;
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    const before = root.innerHTML;
    root.remove();                       // he has gone to another page
    scrolled.mockClear();
    const replaced = vi.spyOn(root, 'replaceChildren');
    await tick(180_000);
    expect(o.sent.filter((m) => m.type === 'draftStaffPick')).toHaveLength(1);
    expect(replaced).not.toHaveBeenCalled();
    expect(root.innerHTML).toBe(before);
    expect(scrolled).not.toHaveBeenCalled();
  });
  it('a new pick of his starts at 3:00 with the time outs carried over', async () => {
    const o = onClock();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    await click(timeout(root)!);
    await tick(480_000);
    expect(o.handler.state()!.draft!.picks.filter((p) => p.prospect !== null && p.club === 'VAN')).toHaveLength(1);
    // A team's call about a pick stops the run too: on to his own pick.
    for (let i = 0; i < 20 && o.handler.state()!.draft!.picks[o.handler.state()!.draft!.at]!.club !== 'VAN'; i++) o.call({ type: 'draftSim', until: 'mine' });
    const again = await page(draftPage, o.app);
    expect(count(again)).toBe('3:00');
    expect(timeout(again)!.textContent).toBe('Time out · 2');
  });
  it('no clock with auto draft on, nor with another team on the clock', async () => {
    const o = open(closed);
    o.call({ type: 'lotteryReveal', all: true });
    const d = o.handler.state()!.draft!;
    // The lottery decides who picks first: the case needs another team on the clock, so make sure it is one.
    expect(d.picks[d.at]!.club, 'another team picks first with this save').not.toBe('VAN');
    let root = await page(draftPage, o.app);
    expect(count(root)).toBeNull(); expect(timeout(root)).toBeNull();
    o.call({ type: 'draftSim', until: 'mine' });
    root = await page(draftPage, o.app);
    expect(count(root)).toBe('3:00');
    o.call({ type: 'draftAuto', on: true });
    root = await page(draftPage, o.app);
    expect(count(root)).toBeNull();
    expect(timeout(root)).toBeNull();
    stop = startDraftClock(o.app);
    await tick(400_000);
    expect(o.sent.filter((m) => m.type === 'draftStaffPick')).toHaveLength(0);
  });
});

describe('the clock is kept', () => {
  it('a reload (the page forgets its memory) keeps the deadline and the time outs; the top bar shows the running clock', async () => {
    const o = onClock();
    let root = await page(draftPage, o.app);
    await click(timeout(root)!);
    vi.advanceTimersByTime(20_000);
    expect(JSON.parse(localStorage.getItem(CLOCK_KEY)!)).toMatchObject({ overall: o.handler.state()!.draft!.at + 1, left: 2 });
    forgetClockMemory(); resetDraftClockUi();
    root = await page(draftPage, o.app);
    expect(count(root)).toBe('7:40');
    expect(timeout(root)!.textContent).toBe('Time out · 2');
    // Moving between pages does not reset it either.
    document.body.replaceChildren();
    vi.advanceTimersByTime(40_000);
    root = await page(draftPage, o.app);
    expect(count(root)).toBe('7:00');
  });
  it('a throwing localStorage does not break the page; the clock runs in memory', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    const o = onClock();
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    expect(count(root)).toBe('3:00');
    await click(timeout(root)!);
    await tick(1000);
    expect(count(root)).toBe('7:59');
    clearClock();
  });
  it('a new game clears the clock and the time outs', async () => {
    const o = onClock();
    let root = await page(draftPage, o.app);
    await click(timeout(root)!);
    vi.advanceTimersByTime(60_000);
    clearClock();
    expect(localStorage.getItem(CLOCK_KEY)).toBeNull();
    resetDraftClockUi();
    root = await page(draftPage, o.app);
    expect(count(root)).toBe('3:00');
    expect(timeout(root)!.textContent).toBe('Time out · 3');
  });
  it('another draft (another year) starts with all the time outs', async () => {
    localStorage.setItem(CLOCK_KEY, JSON.stringify({ year: 1999, overall: 5, deadline: Date.now() + 1000, left: 0 }));
    const o = onClock();
    const root = await page(draftPage, o.app);
    expect(count(root)).toBe('3:00');
    expect(timeout(root)!.textContent).toBe('Time out · 3');
  });
});

describe('the top bar', () => {
  it('"Draft" shows the running clock on every page and nothing when none runs', async () => {
    const o = onClock();
    const summary = (): Summary => o.call<Summary>({ type: 'get', view: { kind: 'summary' } });
    expect(summary().summer).toBe('draft');
    const b = topBar(() => {}, () => {});
    b.update(summary(), 'home');
    expect(b.el.querySelector('.sim a[data-step]')!.textContent).toBe('Draft');
    document.body.append(b.el);
    const root = await page(draftPage, o.app);
    stop = startDraftClock(o.app);
    expect(count(root)).toBe('3:00');
    b.update(summary(), 'home');
    expect(b.el.querySelector('.sim a[data-step]')!.textContent).toBe('Draft · 3:00');
    await tick(19_000);
    expect(b.el.querySelector('.sim a[data-step]')!.textContent).toBe('Draft · 2:41');
    o.call({ type: 'draftAuto', on: true });
    await page(draftPage, o.app);
    expect(b.el.querySelector('.sim a[data-step]')!.textContent).toBe('Draft');
  });
});

describe('the worker commands', () => {
  it('draftStaffPick refuses when his team is not on the clock or auto is on; it carries the name of the man', () => {
    const o = open(closed);
    o.call({ type: 'lotteryReveal', all: true });
    const d = o.handler.state()!.draft!;
    expect(d.picks[d.at]!.club, 'another team picks first with this save').not.toBe('VAN');
    expect(o.call<{ refused?: string }>({ type: 'draftStaffPick' }).refused).toMatch(/on the clock/);
    o.call({ type: 'draftSim', until: 'mine' });
    o.call({ type: 'draftAuto', on: true });
    expect(o.call<{ refused?: string }>({ type: 'draftStaffPick' }).refused).toMatch(/on the clock/);
    o.call({ type: 'draftAuto', on: false });
    const r = o.call<{ staffPick?: string; board: DraftBoardView }>({ type: 'draftStaffPick' });
    expect(r.staffPick).toMatch(/\w+/);
    expect(o.handler.state()!.draft!.auto).toBe(false);
  });
  it('the draftDay view is draft day alone, with nothing hidden', () => {
    const o = open(closed);
    const v = o.call<{ year: number; onClock: unknown } | null>({ type: 'get', view: { kind: 'draftDay' } });
    expect(v).not.toBeNull();
    expect(JSON.stringify(v)).not.toMatch(/"(level|ceil)"/);
    expect(Object.keys(v!)).not.toContain('rows');
  });
});
