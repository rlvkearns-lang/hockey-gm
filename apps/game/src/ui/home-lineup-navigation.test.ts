import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { HomeView, LineGroupKey, LinesView } from '../protocol';
import type { App } from './app';
import { homePage } from './home';
import { linesPage } from './lines';
import { rig } from './test-rig';

const game = rig();
const root = document.createElement('div');
beforeAll(() => { game.call({ type: 'new', club: 'VAN', seed: 7 }); });
beforeEach(() => { document.body.append(root); });
afterEach(() => {
  root.remove();
  root.replaceChildren();
  window.dispatchEvent(new Event('hashchange'));
});

async function newsJump() {
  const view = game.call<HomeView>({ type: 'get', view: { kind: 'home' } });
  await homePage({ client: { get: async () => view } } as unknown as App, root);
  const link = root.querySelector<HTMLAnchorElement>('.home-jumps a[href="#/home"]')!;
  const panel = root.querySelector<HTMLElement>('.home-news')!;
  panel.scrollIntoView = vi.fn();
  link.focus();
  return { link, panel };
}

it('moves keyboard focus to News while keeping the panel scroll target and heading out of the tab order', async () => {
  const { link, panel } = await newsJump();
  link.click();
  expect(panel.scrollIntoView).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(panel.querySelector('h2'));
  expect(panel.querySelector('h2')!.tabIndex).toBe(-1);
});

it('leaves modified News clicks to the browser', async () => {
  const { link, panel } = await newsJump();
  const handled: boolean[] = [];
  link.addEventListener('click', e => { handled.push(e.defaultPrevented); e.preventDefault(); });
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, [modifier]: true }));
  }
  expect(handled).toEqual([false, false, false, false]);
  expect(panel.scrollIntoView).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(link);
});

// Pick a slot first, then the incoming player. The second chip disappears on a successful move.
async function place(group: LineGroupKey, tray = group) {
  const view = game.call<LinesView>({ type: 'get', view: { kind: 'lines' } });
  view.skaters.push({ ...view.skaters[0]!, id: 'reserve', scratched: false });
  const slot = view.groups.find(g => g.key === group)!.units[1]!.slots[0]!;
  const target = () => root.querySelector<HTMLButtonElement>(`[data-group="${group}"][data-unit="1"][data-slot="0"]`)!;
  const setClub = vi.fn(async () => {
    slot.playing = incoming.dataset.player!;
    slot.lock = slot.playing;
    return null;
  });
  const status = vi.fn();
  const app = { client: { get: async () => view, setClub }, summary: null, statusEl: document.createElement('div'),
    setSummary() {}, status } as unknown as App;
  await linesPage(app, root, [group === 'powerPlay' ? 'powerPlay' : 'even']);
  target().focus();
  target().click();
  const bench = root.querySelector<HTMLDetailsElement>(`section[data-group="${tray}"] details`);
  if (bench) bench.open = true;
  const incoming = root.querySelector<HTMLButtonElement>(`[data-tray="${tray}"]${bench ? '[data-player="reserve"]' : ''}`)!;
  incoming.focus();
  incoming.click();
  return { target, setClub, status, id: incoming.dataset.player };
}

it.each([['forwards', 'forwards'], ['defence', 'forwards'], ['powerPlay', 'powerPlay']] as const)(
  'follows the player to the %s slot from the %s bench without picking up the slot', async (group, tray) => {
    const { target, setClub, status, id } = await place(group, tray);
    await vi.waitFor(() => expect(status).toHaveBeenCalledOnce());
    expect(setClub).toHaveBeenCalledOnce();
    expect(target().dataset.player).toBe(id);
    expect(target().closest('[hidden]')).toBeNull();
    expect(document.activeElement).toBe(target());
    expect(target().getAttribute('aria-pressed')).toBe('false');
  });

it('leaves focus on another control reached while the move is pending', async () => {
  const { status } = await place('forwards');
  const details = root.querySelector<HTMLButtonElement>('.line-details')!;
  details.focus();
  await vi.waitFor(() => expect(status).toHaveBeenCalledOnce());
  expect(document.activeElement).toBe(details);
});
