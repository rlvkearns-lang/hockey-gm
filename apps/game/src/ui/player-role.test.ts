import { afterEach, expect, it, vi } from 'vitest';
import type { Summary, TalkThreadView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { linesPage } from './lines';
import { playerPage } from './player';
import { talkPage } from './talk';
import { click, page, rig } from './test-rig';

vi.mock('../store', async (orig) => ({ ...(await orig<typeof import('../store')>()), autosave: vi.fn() }));

const id = 'p2025-88', name = 'Alex Roy', who = 'player:' + id;
const href = '#/talk/' + encodeURIComponent(who);

function start() {
  const r = rig();
  const summary = r.call<Summary>({ type: 'new', club: 'VAN', seed: 7 });
  const st = r.handler.state()!, team = st.clubs.find(c => c.id === st.userClub)!;
  const skater = team.players.find(p => p.position === 'C')!;
  team.players = [...team.players, { ...skater, name, id, real: null, nhlId: 0, age: 20, drafted: undefined }];
  team.scratches = [...team.scratches, id];
  const talk = st.talk!;
  talk.interviews = [{ id, team: team.id, year: 2025, turns: [{
    key: 'first', date: '2025-04-01', focus: 'game', subject: 'practice',
    question: 'Which drill?', reply: 'We start with three on two.',
  }] }];
  talk.messages.push({ id: talk.next++, date: st.start, who: st.scouts![0]!.id,
    from: 'them', kind: 'trip', prospect: { name, id }, text: 'I saw him in the slot.' });
  const promiseRole = vi.fn(async (player: string, key: string) => r.call({ type: 'promiseRole', player, key }));
  const go = vi.fn(), status = vi.fn();
  const app = {
    summary, go, status, setSummary: vi.fn(), refresh: vi.fn(), statusEl: document.createElement('div'),
    client: {
      get: async (view: unknown) => r.call({ type: 'get', view } as never),
      talkRead: async (who: string) => r.call({ type: 'talkRead', who }),
      promiseRole,
      askCoach: async (player: string, key: string) => r.call({ type: 'askCoach', player, key }),
    },
  } as unknown as App;
  return { ...r, app, team, promiseRole, go, status };
}

afterEach(() => {
  document.body.replaceChildren();
  window.dispatchEvent(new Event('hashchange'));
  vi.clearAllMocks();
});

it('sends a promise only on request, then follows the same progress and private reply from both pages', async () => {
  const { call, app, promiseRole, go } = start();
  const notes = await page(playerPage, app, [id, 'notes']);
  const button = notes.querySelector<HTMLButtonElement>('[data-panel="notes"] button')!;
  expect(button.previousElementSibling?.textContent).toContain('three on two');
  expect(promiseRole).not.toHaveBeenCalled();
  button.click();
  await click(button);
  expect(promiseRole).toHaveBeenCalledTimes(1);
  expect(autosave).toHaveBeenCalledOnce();
  expect(go).toHaveBeenCalledWith(href);
  const thread = call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who } });
  expect(thread.name).toBe(name);
  expect(thread.job).toBe('Player');
  expect(thread.lines.map(l => l.mine)).toEqual([true, false]);
  expect(thread.lines[0]!.text).toBe(button.textContent);
  expect(thread.lines.every(l => l.kind === 'role' && l.ai === null && !l.choices.length)).toBe(true);
  const screen = await page(talkPage, app, [encodeURIComponent(who)]);
  expect(screen.querySelector('h1 a')?.getAttribute('href')).toBe('#/player/' + id);
  expect(screen.querySelector('.tl-them .tl-text')?.textContent).toBe(thread.lines[1]!.text);
  expect(screen.querySelector('.tl-choices,.tl-meta')).toBeNull();
  const choose = (filter: string) => [...screen.querySelectorAll<HTMLButtonElement>('.talk-filters button')].find(b => b.textContent === filter)!.click();
  const visible = () => [...screen.querySelectorAll<HTMLElement>('li:not([hidden]) .talk-row')].map(a => a.dataset.who);
  choose('Scouts');
  expect(visible()).not.toContain(who);
  choose('Players');
  expect(visible()).toEqual([who]);
  const profile = await page(playerPage, app, [id, 'notes']);
  expect(profile.querySelector('[data-panel="notes"] button')).toBeNull();
  const progress = (el: HTMLElement) => el.querySelector(`a[href="${href}"]`)?.textContent;
  expect(progress(profile)).toBe('6 GP promised · 10 left');
  call({ type: 'sim', stop: 'nextUserGame' });
  const after = await page(playerPage, app, [id]);
  const lineup = await page(linesPage, app, ['scratches']);
  expect(progress(after)).toBe('0 of 1 GP · 6 promised');
  expect(progress(lineup)).toBe(name + ' · ' + progress(after));
}, 20_000);

it('leaves an outdated offer unsent when the lineup changed', async () => {
  const { app, team, go, status } = start();
  const notes = await page(playerPage, app, [id, 'notes']);
  team.scratches = team.scratches.filter(p => p !== id);
  await click(notes.querySelector('[data-panel="notes"] button')!);
  expect(status).toHaveBeenCalledWith('The lineup has changed');
  expect(go).not.toHaveBeenCalled();
  expect(autosave).not.toHaveBeenCalled();
});

it('takes a separate private request to the head coach and follows his answer back to the lines', async () => {
  const { app, team, go, call } = start();
  const kid = team.players.find(p => p.id === id)!;
  kid.overall = 55;
  const notes = await page(playerPage, app, [id, 'notes']);
  await click(notes.querySelector('[data-act=promise-role]')!);
  const screen = () => page(talkPage, app, [encodeURIComponent(who)]);
  const request = '[data-act=ask-coach]';
  expect((await screen()).querySelector(request)).toBeNull();
  team.scratches = team.scratches.filter(p => p !== id);
  const button = (await screen()).querySelector<HTMLButtonElement>(request)!;
  expect(button.textContent).toMatch(/^Ask coach · /);
  vi.mocked(autosave).mockClear(); // Exclude marking the player thread as read.
  button.click();
  await click(button);
  expect(autosave).toHaveBeenCalledOnce();
  expect(go).toHaveBeenLastCalledWith('#/talk/coach%3AVAN');
  const coach = call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who: 'coach:VAN' } });
  expect(coach.lines.map(l => l.mine)).toEqual([true, false]);
  expect(coach.lines.every(l => l.ai === null && !l.choices.length)).toBe(true);
  const back = await page(talkPage, app, ['coach%3AVAN']);
  expect(back.querySelector('h1 a')?.getAttribute('href')).toBe('#/lines');
  expect(back.querySelector('.tl-them .tl-text')?.textContent).toContain(name);
  expect(back.textContent).not.toContain('three on two');
  expect((await screen()).querySelector(request)).toBeNull();
});
