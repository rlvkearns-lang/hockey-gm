/** The Lines page's Scratch / Dress button on the goalies (the Team table's button went in Task 9): shown with a third goalie or a scratched one. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import type { FromWorker, LinesView, Request } from '../protocol';
import { createHandler } from '../worker';
import { playerHref } from './dom';
import { linesPage } from './lines';
import type { App } from './app';

const handler = createHandler(undefined, leagueJson as unknown as LeagueFile);
let id = 0;
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
};

/** A page on VAN's real lines with `extra` goalies added (copies of the second) and the ones in `out` scratched; the client records each scratch call and flips the flag. */
async function open(extra: number, out: number[] = []) {
  call({ type: 'new', club: 'VAN', seed: 3 } as never);
  const v = call<LinesView>({ type: 'get', view: { kind: 'lines' } } as never);
  const gs = v.goalies.slice(0, 2);
  for (let i = 0; i < extra; i++) gs.push({ ...gs[1]!, id: `third-${i}`, name: `Third Goalie${i}` });
  v.goalies = gs;
  out.forEach((i) => { v.goalies[i]!.scratched = true; });
  const sent: [string, boolean][] = [], statuses: string[] = [];
  const root = document.createElement('div');
  document.body.append(root);
  const setClub = vi.fn(async () => null);
  const app = {
    client: {
      get: async () => structuredClone(v),
      scratch: async (p: string, o: boolean) => { sent.push([p, o]); v.goalies.find((x) => x.id === p)!.scratched = o; return { summary: null, freed: [], dressed: { skaters: 18, goalies: 2 } }; },
      setClub,
    },
    summary: null, from: null, setSummary() {}, status: (t: string) => { statuses.push(t); }, statusEl: document.createElement('div'),
    refresh: () => { root.replaceChildren(); void linesPage(app, root); },
  } as unknown as App;
  await linesPage(app, root);
  return { root, sent, statuses, setClub };
}
const btns = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('[data-group="goalie"] button[data-scratch]')];
const until = async (f: () => unknown) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); };

beforeEach(() => { document.body.replaceChildren(); try { localStorage.clear(); } catch { /* none */ } });

describe('goalies on the Lines page', () => {
  it('opens a goalie by name without choosing him as starter, and still chooses him from the card', async () => {
    const { root, setClub } = await open(0);
    const goalie = root.querySelector<HTMLButtonElement>('.goalie-chip:not(.rotate)')!;
    const id = goalie.dataset.goalie!;
    const previous = location.hash;
    try {
      goalie.querySelector<HTMLElement>('.chip-name')!.click();
      expect(location.hash).toBe(playerHref(id));
      expect(setClub).not.toHaveBeenCalled();
      goalie.click();
      expect(setClub).toHaveBeenCalledTimes(1);
      expect(setClub).toHaveBeenCalledWith('VAN', { goalie: id });
    } finally {
      location.hash = previous;
    }
  });
  it('with three goalies each chip has a Scratch button; the third\'s sends his id, and after the refresh reads Dress', async () => {
    const { root, sent, statuses } = await open(1);
    expect(btns(root).map((b) => b.textContent)).toEqual(['Scratch', 'Scratch', 'Scratch']);
    const third = btns(root).find((b) => b.dataset.scratch === 'third-0')!;
    expect(third.getAttribute('aria-label')).toBe('Scratch Third Goalie0 (G)');
    third.click();
    await until(() => btns(root).find((b) => b.dataset.scratch === 'third-0')?.textContent === 'Dress');
    expect(sent).toEqual([['third-0', true]]);
    expect(statuses.at(-1)).toMatch(/Third Goalie0 \(G\) scratched\./);
    expect(root.querySelector('.chip[data-goalie="third-0"]')!.classList.contains('scratched')).toBe(true);
  });
  it('with two goalies and none scratched there is no button in the goalie panel', async () => {
    const { root } = await open(0);
    expect(btns(root)).toEqual([]);
  });
  it('a scratched goalie (the others dressed) has a Dress button that dresses him', async () => {
    const { root, sent, statuses } = await open(1, [2]);
    const b = btns(root).find((x) => x.textContent === 'Dress')!;
    expect(b.dataset.scratch).toBe('third-0');
    b.click();
    await until(() => btns(root).every((x) => x.textContent === 'Scratch'));
    expect(sent).toEqual([['third-0', false]]);
    expect(statuses.at(-1)).toMatch(/is available again/);
  });
  it('two goalies, one scratched: his Dress button shows, the other has none', async () => {
    const { root } = await open(0, [1]);
    expect(btns(root).map((b) => b.textContent)).toEqual(['Dress']);
  });
});

it('keeps the chosen unit through a stats change and can show all groups together', async () => {
  const { root, sent } = await open(0);
  const visible = () => [...root.querySelectorAll<HTMLElement>('section.group')].filter(g => !g.closest('[hidden]')).map(g => g.dataset.group);
  const choose = (name: string) => [...root.querySelectorAll<HTMLButtonElement>('[aria-label="Lineup units"] button')].find(b => b.textContent === name)!.click();
  expect(visible()).toEqual(['forwards', 'defence', 'goalie']);
  choose('Penalty kill');
  root.querySelectorAll<HTMLButtonElement>('.chips-switch button')[1]!.click();
  expect(visible()).toEqual(['penaltyKill']);
  choose('All');
  expect(visible()).toEqual(['forwards', 'defence', 'goalie', 'powerPlay', 'penaltyKill', 'overtime']);
  expect(sent).toEqual([]);
});
