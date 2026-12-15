/** The live draft on the side menu (who is picking and the clock) and the call when his team comes on the clock. Fake timers, as the clock tests. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetClockMemory } from '../draft-clock';
import type { DraftDayView, Summary } from '../protocol';
import { draftPage } from './draft';
import { holdForGame, resetDraftClockUi, startDraftClock, syncDraftClock } from './draft-clock';
import { topBar } from './nav';
import { clubName } from './dom';
import { open, page, saves } from './test-rig';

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
type Rig = ReturnType<typeof open>;
const dayOf = (o: Rig) => o.call<DraftDayView>({ type: 'get', view: { kind: 'draftDay' } });
const summary = (o: Rig) => o.call<Summary>({ type: 'get', view: { kind: 'summary' } });
/** The lottery over; a computer team on the clock. */
function begun(): Rig { const o = open(closed); o.call({ type: 'lotteryReveal', all: true }); return o; }
/** His team on the clock. */
function mine(): Rig { const o = begun(); o.call({ type: 'draftSim', until: 'mine' }); return o; }
/** The top bar with the side menu in the document, as the page draws it. */
function chrome(o: Rig, route: string) {
  const b = topBar(() => {}, () => {});
  document.body.append(b.rail, b.el);
  b.update(summary(o), route);
  return b;
}
const rail = () => document.querySelector<HTMLElement>('.rail a[href="#/draft"] .rail-clock');
const call = () => document.querySelector<HTMLElement>('.clock-call');

describe('the side menu while the draft is live', () => {
  it('a computer team on the clock: its mark and the clock in the Draft link, one less a second later, no call', async () => {
    const o = begun();
    chrome(o, 'roster');
    stop = startDraftClock(o.app);
    syncDraftClock(dayOf(o), Date.now(), true);
    expect(dayOf(o).onClock!.mine).toBe(false);
    const el = rail()!;
    expect(el).not.toBeNull();
    expect(el.dataset.clock).toBe('rail');
    expect(el.querySelector('.rc-team')!.getAttribute('role')).toBe('img');
    expect(el.querySelector('.rc-team')!.getAttribute('aria-label')).toBe(clubName(dayOf(o).onClock!.club));
    expect(el.querySelector('.rc-time')!.textContent).toMatch(/^\d:\d\d$/);
    expect(el.classList.contains('mine')).toBe(false);
    const before = el.querySelector('.rc-time')!.textContent!;
    const team = el.querySelector('.rc-team')!;
    await tick(1000);
    const [m, s] = before.split(':').map(Number);
    const left = m! * 60 + s! - 1;
    expect(rail()!.querySelector('.rc-time')!.textContent).toBe(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    expect(rail()!.querySelector('.rc-team')).toBe(team);
    expect(call()).toBeNull();
  });
});

describe('the call when his team is on the clock', () => {
  it('off the Draft page: the band with the label, the pick, a clock and the link; the menu mark is his', async () => {
    const o = mine();
    chrome(o, 'roster');
    stop = startDraftClock(o.app);
    const day = dayOf(o);
    syncDraftClock(day, Date.now());
    const band = call()!;
    expect(band.getAttribute('role')).toBe('alert');
    expect(band.textContent).toContain('ON THE CLOCK');
    expect(band.textContent).toContain(`R${day.onClock!.round} \u00B7 ${day.onClock!.overall}`);
    expect(band.querySelector('.num[data-clock="call"]')!.textContent).toBe('3:00');
    expect(band.querySelector('.cc-time')!.getAttribute('aria-live')).toBe('off');
    expect(band.querySelector('a.btn')!.getAttribute('href')).toBe('#/draft');
    expect(rail()!.classList.contains('mine')).toBe(true);
  });
  it('on the Draft page there is no band', async () => {
    const o = mine();
    chrome(o, 'draft');
    stop = startDraftClock(o.app);
    await page(draftPage, o.app);
    expect(call()).toBeNull();
    expect(rail()!.classList.contains('mine')).toBe(true);
  });
  it('is drawn once: the same band, its clock going on, across a change of page', async () => {
    const o = mine();
    const b = chrome(o, 'roster');
    stop = startDraftClock(o.app);
    syncDraftClock(dayOf(o), Date.now());
    const band = call()!;
    await tick(2000);
    b.update(summary(o), 'talk');
    expect(call()).toBe(band);
    await tick(1000);
    expect(call()).toBe(band);
    expect(band.querySelector('[data-clock="call"]')!.textContent).toBe('2:57');
  });
  it('goes when the pick is made, and the menu shows the next team without "mine"', async () => {
    const o = mine();
    chrome(o, 'roster');
    stop = startDraftClock(o.app);
    syncDraftClock(dayOf(o), Date.now());
    expect(call()).not.toBeNull();
    o.call({ type: 'draftStaffPick' });
    const day = dayOf(o);
    expect(day.onClock!.mine).toBe(false);
    syncDraftClock(day, Date.now(), true);
    expect(call()).toBeNull();
    expect(rail()).not.toBeNull();
    expect(rail()!.classList.contains('mine')).toBe(false);
    expect(rail()!.querySelector('.rc-team')!.getAttribute('aria-label')).toBe(clubName(day.onClock!.club));
  });
  it('is not there with auto draft on', async () => {
    const o = mine();
    chrome(o, 'roster');
    o.call({ type: 'draftAuto', on: true });
    syncDraftClock(dayOf(o), Date.now());
    expect(call()).toBeNull();
  });
  it('no draft, a draft not begun, a draft that is over: no menu clock, no band', async () => {
    const o = begun();
    chrome(o, 'roster');
    syncDraftClock(null);
    expect(rail()).toBeNull(); expect(call()).toBeNull();
    syncDraftClock(dayOf(o), Date.now(), false);   // the first pick is a computer team's and the Draft page was not opened: nothing runs yet
    expect(dayOf(o).at).toBe(0);
    expect(rail()).toBeNull(); expect(call()).toBeNull();
    syncDraftClock({ ...dayOf(o), done: true, onClock: null }, Date.now(), true);
    expect(rail()).toBeNull(); expect(call()).toBeNull();
  });
  it('a new game while it shows takes it away', async () => {
    const o = mine();
    chrome(o, 'roster');
    syncDraftClock(dayOf(o), Date.now());
    expect(call()).not.toBeNull();
    holdForGame();
    expect(call()).toBeNull();
  });
});
