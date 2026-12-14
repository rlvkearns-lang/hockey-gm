/**
 * A new game or a load, through the page's real wiring (boot.ts and the client): a running computer-team wait is dropped when the request is sent, and a wait that falls due
 * while it is out makes no pick in the save just loaded.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { CareersFile, LeagueFile, ProspectsFile } from '@hockey/league';
import { boot } from './boot';
import { client } from './client';
import type { DraftDayView } from './protocol';
import { barClockText, resetDraftClockUi } from './ui/draft-clock';
import { forgetClockMemory } from './draft-clock';
import { open, saves } from './ui/test-rig';
import type { SaveMeta } from './store';

/** The autosave the page finds when it opens: none unless a test sets one. */
const kept = vi.hoisted(() => ({ json: null as string | null }));
vi.mock('./store', async (orig) => ({ ...(await orig<typeof import('./store')>()), loadAutosave: async () => (kept.json === null ? null : { meta: {} as SaveMeta, json: kept.json }) }));

const FILE = leagueJson as unknown as LeagueFile;
let stop: (() => void) | null = null;
let begunJson = '';
let closedJson = '';
beforeAll(() => {
  closedJson = saves().closed;
  const o = open(closedJson);
  o.call({ type: 'lotteryReveal', all: true });
  begunJson = o.call<string>({ type: 'get', view: { kind: 'save' } });
}, 120000);
beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  try { localStorage.clear(); } catch { /* none */ }
  forgetClockMemory(); resetDraftClockUi();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
});
afterEach(() => { kept.json = null; stop?.(); stop = null; vi.useRealTimers(); vi.restoreAllMocks(); document.body.replaceChildren(); });

const real = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function started() {
  document.body.replaceChildren();
  location.hash = '';
  stop = await boot({ file: FILE, careers: careersJson as unknown as CareersFile, prospects: prospectsJson as unknown as ProspectsFile, makeWorker: () => { throw new Error('Worker is blocked'); } });
  await client().load(begunJson);
  // The page reads draft day as it does after any summary: the Draft page is opened and the clock starts.
  return (await client().get({ kind: 'draftDay' })) as unknown as DraftDayView;
}

describe('the wait and a new game or a load', () => {
  it('a load that fails leaves the game as it was: the wait of the team on the clock comes back without a click', async () => {
    // One pick made, so the clock runs on every page (the first pick waits for the Draft page).
    const o = open(begunJson);
    o.call({ type: 'draftSim', until: 'next' });
    // The page opens on it (its autosave), so the page holds its summary as after any load.
    kept.json = o.call<string>({ type: 'get', view: { kind: 'save' } });
    document.body.replaceChildren();
    location.hash = '';
    stop = await boot({ file: FILE, careers: careersJson as unknown as CareersFile, prospects: prospectsJson as unknown as ProspectsFile, makeWorker: () => { throw new Error('Worker is blocked'); } });
    await real(20);
    const { syncDraftClock } = await import('./ui/draft-clock');
    const day = (await client().get({ kind: 'draftDay' })) as unknown as DraftDayView;
    expect(day.at).toBe(1);
    syncDraftClock(day, Date.now(), false);
    expect(barClockText()).toMatch(/^ · [A-Z]{3} \d:\d\d$/);
    await expect(client().load('{ not a save')).rejects.toThrow();
    await real(20);
    expect(barClockText()).toMatch(/^ · [A-Z]{3} \d:\d\d$/);
    const spy = vi.spyOn(client(), 'draftSim');
    vi.advanceTimersByTime((day.wait!.seconds + 1) * 1000);
    await real(20);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a load sent while a wait runs drops it at once; the wait that falls due makes no pick in the loaded save', async () => {
    const day = await started();
    const { syncDraftClock } = await import('./ui/draft-clock');
    syncDraftClock(day, Date.now(), true);
    expect(barClockText()).toMatch(/^ · [A-Z]{3} \d:\d\d$/);
    const spy = vi.spyOn(client(), 'draftSim');
    const loading = client().load(closedJson);       // in flight: not yet answered
    expect(barClockText()).toBe('');                  // dropped when it was sent
    vi.advanceTimersByTime((day.wait!.seconds + 60) * 1000);
    await real(0);
    expect(spy).not.toHaveBeenCalled();
    await loading;
    vi.advanceTimersByTime(600_000);
    await real(20);
    expect(spy).not.toHaveBeenCalled();
    expect(barClockText()).toBe('');
  });
  it('a wait that falls due between the sending of a load and its reply is not made even when the wait was restarted by a late summary', async () => {
    const day = await started();
    const { syncDraftClock } = await import('./ui/draft-clock');
    syncDraftClock(day, Date.now(), true);
    const spy = vi.spyOn(client(), 'draftSim');
    const loading = client().newGame('VAN', 3);
    syncDraftClock(day, Date.now(), true);            // a summary of the old game lands late and starts the wait again
    vi.advanceTimersByTime((day.wait!.seconds + 60) * 1000);
    await real(0);
    expect(spy).not.toHaveBeenCalled();
    await loading;
    expect(spy).not.toHaveBeenCalled();
  });
});
