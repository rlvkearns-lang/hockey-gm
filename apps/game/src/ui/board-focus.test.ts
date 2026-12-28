import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { HomeView, LinesView } from '../protocol';
import type { App } from './app';
import { homePage } from './home';
import { linesPage } from './lines';
import { rig } from './test-rig';

const game = rig();
const root = document.createElement('div');
beforeAll(() => { game.call({ type: 'new', club: 'VAN', seed: 7 }); });
beforeEach(() => {
  localStorage.removeItem('hockey-gm.homeBoards');
  document.body.append(root);
});
afterEach(() => {
  root.remove();
  root.replaceChildren();
  window.dispatchEvent(new Event('hashchange'));
});

async function board() {
  const v = game.call<HomeView>({ type: 'get', view: { kind: 'home' } });
  v.leaders.points = [{ id: 'p', name: 'Sam Hall', club: 'VAN', position: 'C', value: '3', gp: 2 }];
  await homePage({ client: { get: async () => v } } as unknown as App, root);
  return root.querySelector<HTMLElement>('.board')!;
}

const arrow = (el: HTMLElement, key: string, modifiers: KeyboardEventInit = {}) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, ...modifiers, bubbles: true, cancelable: true }));

it('keeps the heading focused and leaves modified arrows to navigation', async () => {
  const b = await board();
  const heading = b.querySelector('h2 a') as HTMLAnchorElement;
  heading.focus();
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    expect(arrow(heading, 'ArrowRight', { [modifier]: true })).toBe(true);
    expect(heading.textContent).toBe('League scoring');
  }
  expect(arrow(heading, 'ArrowRight')).toBe(false);
  expect(heading.textContent).not.toBe('League scoring');
  expect(document.activeElement).toBe(heading);
  arrow(heading, 'ArrowLeft');
  expect(heading.textContent).toBe('League scoring');
  expect(document.activeElement).toBe(heading);
});

it('keeps focus on an enabled arrow, the selected dot or the heading when leaving a row', async () => {
  const b = await board();
  const [prev, next] = b.querySelectorAll<HTMLButtonElement>('.pg-nav button');
  next!.focus();
  next!.click();
  expect(document.activeElement).toBe(prev);
  expect(prev!.disabled).toBe(false);
  const dots = b.querySelectorAll<HTMLButtonElement>('.dot');
  dots[1]!.focus();
  arrow(dots[1]!, 'ArrowLeft');
  expect(document.activeElement).toBe(dots[0]);
  const row = b.querySelector<HTMLAnchorElement>('.page a')!;
  row.focus();
  arrow(row, 'ArrowRight');
  expect(document.activeElement).toBe(b.querySelector('h2 a'));
  expect(row.closest('.page')!.hasAttribute('inert')).toBe(true);
});

it('keeps the bench open after Scratch and Dress, returning focus without picking the player up', async () => {
  const v = game.call<LinesView>({ type: 'get', view: { kind: 'lines' } });
  const id = 'bench-test';
  v.skaters = [...v.skaters, { ...v.skaters[0]!, id, name: 'Sam Hall', scratched: false }];
  const scratch = vi.fn(async (id: string, out: boolean) => {
    v.skaters.find(o => o.id === id)!.scratched = out;
    return { summary: null, freed: [], dressed: { skaters: 18, goalies: 2 } };
  });
  const app = { client: { get: async () => v, scratch }, summary: null, statusEl: document.createElement('div'),
    setSummary() {}, status() {}, refresh: vi.fn() } as unknown as App;
  await linesPage(app, root);
  const bench = () => root.querySelector<HTMLDetailsElement>('[data-group="forwards"] .line-bench')!;
  bench().open = true;
  const chip = () => bench().querySelector<HTMLButtonElement>(`.chip[data-player="${id}"]`)!;
  for (const out of [true, false]) {
    chip().focus();
    chip().click();
    const button = bench().querySelector<HTMLButtonElement>('.tray-scratch')!;
    expect(button.textContent).toBe(out ? 'Scratch' : 'Dress');
    button.focus();
    button.click();
    await vi.waitFor(() => expect(button.isConnected).toBe(false));
    expect(bench().open).toBe(true);
    expect(document.activeElement).toBe(chip());
    expect(chip().classList.contains('scratched')).toBe(out);
    expect(chip().getAttribute('aria-pressed')).toBe('false');
  }
  expect(scratch.mock.calls).toEqual([[id, true], [id, false]]);
});
