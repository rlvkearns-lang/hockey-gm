/** The big alerts on screen: one at a time, the rest wait while he deals with the first, and the device setting decides which come up. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { App } from './app';
import type { LoudAlert } from '../protocol';
import { loudBox, wanted } from './loud';
import { settingsPage } from './settings';

const face = { id: '1', name: 'Pat Smith', position: 'C' };
const hurt: LoudAlert = { kind: 'hurt', team: 'VAN', face, title: 'Pat Smith is hurt', medical: 'Upper body', go: { href: '#/lines', label: 'Lineup' } };
const talk: LoudAlert = { kind: 'talk', team: 'VAN', face: { ...face, id: '2' }, title: 'Lee Roy wants to talk', sub: 'RW · Line 3', quote: 'You got a minute?', message: 4, go: { href: '#/talk/player%3A2', label: 'Talk to him' } };
const trade: LoudAlert = { kind: 'trade', team: 'TOR', face: { ...face, id: '3' }, title: 'Al Star is traded', trade: [{ team: 'TOR', gets: ['Al Star'] }, { team: 'BOS', gets: ['2027 1st', 'Jo Kid'] }], go: { href: '#/player/3', label: 'His page' } };

let box: ReturnType<typeof loudBox>;
const title = () => box.el.querySelector('h2')?.textContent;
const later = () => box.el.querySelector<HTMLButtonElement>('[data-act="later"]')!;
beforeEach(() => { box = loudBox(); document.body.append(box.el); });
afterEach(() => { box.close(); document.body.replaceChildren(); localStorage.clear(); });

describe('the big alert', () => {
  it('shows one at a time, and closes after the last', () => {
    box.show([hurt, talk, trade]);
    expect(box.el.hidden).toBe(false);
    expect(box.el.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
    expect(title()).toBe('Pat Smith is hurt');
    expect(box.el.querySelector('.loud-at')!.textContent).toBe('1 of 3');
    expect(document.activeElement).toBe(box.el.querySelector('a.primary'));
    later().click();
    expect(box.el.textContent).toContain('RW · Line 3');
    expect(box.el.querySelector('blockquote')!.textContent).toBe('You got a minute?');
    later().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect([...box.el.querySelectorAll('.loud-trade li')].map((x) => x.textContent)).toEqual(['Al Star', '2027 1st', 'Jo Kid']);
    expect(later().textContent).toBe('Close');
    later().click();
    expect(box.el.hidden).toBe(true);
  });

  it('gives the focus back to what he was on', () => {
    const play = document.createElement('button');
    document.body.prepend(play);
    play.focus();
    box.show([hurt]);
    later().click();
    expect(document.activeElement).toBe(play);
  });

  it('dealing with one closes it; the next comes up when he leaves that page', async () => {
    box.show([talk, trade]);
    box.el.addEventListener('click', (e) => e.preventDefault());
    box.el.querySelector<HTMLElement>('a.primary')!.click();
    await Promise.resolve();
    expect(box.el.hidden).toBe(true);
    box.moved('#/talk/player%3A2');
    expect(box.el.hidden).toBe(true);
    box.moved('#/home');
    expect(title()).toBe('Al Star is traded');
    // Another day played: only that day's are left.
    box.show([]);
    box.moved('#/inbox');
    expect(box.el.hidden).toBe(true);
  });

  it('the setting on this device decides which', async () => {
    const root = document.createElement('div'), star: LoudAlert = { ...hurt, kind: 'star', team: 'BOS' }, done: LoudAlert = { ...hurt, kind: 'over', team: 'BOS' }, all = [hurt, talk, trade, star, done];
    await settingsPage({ summary: null, client: {} } as unknown as App, root, []);
    const pick = (v: string) => root.querySelector<HTMLInputElement>(`.alerts input[value="${v}"]`)!;
    const set = (v: string, on: boolean) => { pick(v).checked = on; pick(v).dispatchEvent(new Event('change')); };
    expect(['mine', 'trades', 'injuries'].map((v) => pick(v).checked)).toEqual([true, true, true]);
    expect(wanted(all, 'VAN')).toEqual(all);
    // Other teams' trades and other teams' injuries are two switches.
    set('trades', false);
    expect(wanted(all, 'VAN')).toEqual([hurt, talk, star, done]);
    set('trades', true); set('injuries', false);
    expect(wanted(all, 'VAN')).toEqual([hurt, talk, trade]);
    set('trades', false);
    expect(wanted(all, 'VAN')).toEqual([hurt, talk]);
    set('mine', false);
    expect(wanted(all, 'VAN')).toEqual([]);
    for (const v of ['mine', 'trades', 'injuries']) set(v, true);
  });
});
