/** Talk joins the page's trail of screens like any other page: Back from a thread goes to the list or to where he came from. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { CareersFile, LeagueFile, ProspectsFile } from '@hockey/league';
import { boot } from '../boot';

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
const back = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowLeft', altKey: true }));

beforeEach(() => {
  window.scrollTo = () => {};
  Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
  location.hash = '';
});
afterEach(() => { stop?.(); stop = null; });

describe('the trail', () => {
  it('Back from a thread goes to the list, and from the list to the page before it; the menu lists the Inbox', async () => {
    document.body.replaceChildren();
    stop = await boot({ file: leagueJson as unknown as LeagueFile, careers: careersJson as unknown as CareersFile, prospects: prospectsJson as unknown as ProspectsFile, makeWorker: () => { throw new Error('blocked'); } });
    await until(() => $('#start'));
    $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
    $<HTMLButtonElement>('#start')!.click();
    await until(() => $('.front'));
    expect([...document.querySelectorAll('.rail-group a')].map((a) => a.textContent)).toContain('Inbox');
    $<HTMLAnchorElement>('.nav a[href="#/standings"]')!.click();
    await until(() => shown() === 'standings');
    $<HTMLAnchorElement>('.nav a[href="#/inbox"]')!.click();
    await until(() => shown() === 'inbox' && heading() === 'Inbox');
    expect(document.title).toBe('Inbox · Hockey GM');
    follow('#/talk/scout1');
    await until(() => shown() === 'talk' && heading() !== 'Inbox');
    back();
    await until(() => shown() === 'inbox' && heading() === 'Inbox');
    back();
    await until(() => shown() === 'standings');
  });
});
