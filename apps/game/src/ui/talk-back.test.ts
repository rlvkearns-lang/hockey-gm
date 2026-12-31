/** Talk has a way back, and a page's back link steps back along the trail when it points at the step behind (real router). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { CareersFile, LeagueFile, ProspectsFile } from '@hockey/league';
import { boot } from '../boot';
import { client } from '../client';

let stop: (() => void) | null = null;
async function until<T>(f: () => T | null | undefined | false, ms = 20_000): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = f();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('timed out waiting for the page');
    await new Promise((r) => setTimeout(r, 10));
  }
}
const $ = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const shown = () => document.querySelector('main .page')?.className.match(/page-([\w-]+)/)?.[1];
const heading = () => document.querySelector('main .page h1')?.textContent;
const follow = (href: string) => { const a = document.createElement('a'); a.href = href; document.body.append(a); a.click(); a.remove(); };
const key = (init: KeyboardEventInit) => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
const back = () => key({ key: 'ArrowLeft', altKey: true });
const forward = () => key({ key: 'ArrowRight', altKey: true });
const backLink = () => $<HTMLAnchorElement>('main .page p.back a')!;

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  location.hash = '';
});
afterEach(() => { stop?.(); stop = null; });

async function start(): Promise<void> {
  document.body.replaceChildren();
  stop = await boot({ file: leagueJson as unknown as LeagueFile, careers: careersJson as unknown as CareersFile, prospects: prospectsJson as unknown as ProspectsFile, makeWorker: () => { throw new Error('blocked'); } });
  await until(() => $('#start'));
  $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
  $<HTMLButtonElement>('#start')!.click();
  await until(() => $('.front'));
  // A few weeks in, the scouts have written: threads with a man in them.
  // An offer stops a Week early, so it is the scouts that say when it is long enough.
  const written = async (): Promise<boolean> => (await client().get({ kind: 'draftBoard' }) as { rows: { scouted: boolean }[] }).rows.some((r) => r.scouted);
  for (let i = 0; i < 6 || (i < 40 && !(await written())); i++) {
    $<HTMLButtonElement>('.sim button[data-stop="week"]')!.click();
    await until(() => !$('.topbar')!.classList.contains('busy') && /Played \d+ game/.test($('.status')!.textContent ?? ''));
    await until(() => $('.front'));
  }
}

/** Opens a scouted prospect's page and presses Ask: ends on the scout's thread, which now holds a line about him. */
async function ask(): Promise<{ prospect: string; who: string }> {
  const board = await client().get({ kind: 'draftBoard' }) as { rows: { id: string; scouted: boolean }[] };
  for (const row of board.rows.filter((r) => r.scouted)) {
    follow(`#/prospect/${encodeURIComponent(row.id)}`);
    await until(() => shown() === 'prospect' && $('.prospect-grid'));
    const btn = $<HTMLButtonElement>('button[data-act="ask"]');
    if (btn === null) continue;
    btn.click();
    await until(() => shown() === 'talk' && heading() !== 'Inbox');
    return { prospect: row.id, who: decodeURIComponent(location.hash.replace('#/talk/', '')) };
  }
  throw new Error('no prospect with an Ask');
}

describe('the thread\'s way back', () => {
  it('opened from the list it reads ‹ Inbox and goes to the list; opened from a prospect\'s Ask it names the prospect\'s page', async () => {
    await start();
    const { prospect, who } = await ask();
    expect(backLink().textContent).toBe('‹ Prospect');
    expect(backLink().getAttribute('href')).toBe(`#/prospect/${encodeURIComponent(prospect)}`);
    follow('#/standings');
    await until(() => shown() === 'standings');
    follow('#/inbox');
    await until(() => shown() === 'inbox' && heading() === 'Inbox');
    follow(`#/talk/${encodeURIComponent(who)}`);
    await until(() => shown() === 'talk' && heading() !== 'Inbox');
    expect(backLink().textContent).toBe('‹ Inbox');
    expect(backLink().getAttribute('href')).toBe('#/inbox');
    // Pressing it steps back: the list, and the next Back is the page before the list.
    backLink().click();
    await until(() => shown() === 'inbox' && heading() === 'Inbox');
    back();
    await until(() => shown() === 'standings');
  });

  it('thread, man, his back link, Back: the list, then the page before it; Forward after the back link returns to the man', async () => {
    await start();
    const { prospect, who } = await ask();
    follow('#/standings');
    await until(() => shown() === 'standings');
    follow('#/inbox');
    await until(() => shown() === 'inbox' && heading() === 'Inbox');
    follow(`#/talk/${encodeURIComponent(who)}`);
    await until(() => shown() === 'talk' && heading() !== 'Inbox');
    const thread = heading();
    // The man he asked about: the thread may hold others from earlier letters.
    const man = `#/prospect/${encodeURIComponent(prospect)}`;
    [...document.querySelectorAll<HTMLAnchorElement>('a.tl-man')].find((a) => a.getAttribute('href') === man)!.click();
    await until(() => shown() === 'prospect' && $('.prospect-grid'));
    expect(backLink().textContent).toBe('‹ Inbox');
    expect(backLink().getAttribute('href')).toBe(`#/talk/${encodeURIComponent(who)}`);
    backLink().click();
    await until(() => shown() === 'talk' && heading() === thread);
    expect(location.hash).toBe(`#/talk/${encodeURIComponent(who)}`);
    // The step was taken back, not added: Forward is the man again.
    forward();
    await until(() => shown() === 'prospect' && $('.prospect-grid'));
    expect(location.hash).toBe(`#/prospect/${encodeURIComponent(prospect)}`);
    backLink().click();
    await until(() => shown() === 'talk' && heading() === thread);
    back();
    await until(() => shown() === 'inbox' && heading() === 'Inbox');
    back();
    await until(() => shown() === 'standings');
  });

  it('a back link that does not point at the step behind is a plain navigation: a new step, and Back returns to the page he left', async () => {
    await start();
    follow('#/standings');
    await until(() => shown() === 'standings');
    follow('#/inbox');
    await until(() => shown() === 'inbox' && heading() === 'Inbox');
    const p = document.createElement('p');
    p.className = 'back';
    p.innerHTML = '<a href="#/stats">‹ Stats</a>';
    $('main .page')!.prepend(p);
    p.querySelector('a')!.click();
    await until(() => shown() === 'stats');
    back();
    await until(() => shown() === 'inbox' && heading() === 'Inbox');
    back();
    await until(() => shown() === 'standings');
  });

  it('opened from another team\'s page it names that team, not Roster', async () => {
    await start();
    const { who } = await ask();
    follow('#/club/TOR');
    await until(() => shown() === 'club');
    follow(`#/talk/${encodeURIComponent(who)}`);
    await until(() => shown() === 'talk' && heading() !== 'Inbox');
    expect(backLink().textContent).toBe('\u2039 Toronto Maple Leafs');
    expect(backLink().getAttribute('href')).toBe('#/club/TOR');
  });
});
