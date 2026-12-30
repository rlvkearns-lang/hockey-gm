import { afterEach, beforeAll, expect, it } from 'vitest';
import type { LinesView, Summary } from '../protocol';
import type { App } from './app';
import { linesPage } from './lines';
import { rig } from './test-rig';

let view: LinesView;
let summary: Summary;
beforeAll(() => {
  const game = rig();
  summary = game.call<Summary>({ type: 'new', club: 'VAN', seed: 7 });
  view = game.call<LinesView>({ type: 'get', view: { kind: 'lines' } });
  view.skaters.push({ ...view.skaters[0]!, id: 'reserve' });
});

function lineup(): App {
  return {
    from: { hash: '#/lines', label: 'Lineup' }, summary,
    client: { get: async () => view },
    statusEl: document.createElement('div'),
  } as unknown as App;
}

function leave() {
  window.dispatchEvent(new Event('hashchange'));
  document.body.replaceChildren();
}
afterEach(leave);

async function visit(app: App, args: string[] = []) {
  const root = document.createElement('div');
  document.body.append(root);
  await linesPage(app, root, args);
  return root;
}

function bench(root: HTMLElement, group: string) {
  return root.querySelector<HTMLDetailsElement>(`section[data-group="${group}"] .line-bench`)!;
}

function toggle(root: HTMLElement, group: string, open: boolean) {
  const panel = bench(root, group);
  panel.open = open;
  panel.dispatchEvent(new Event('toggle'));
}

it('returns from player profiles to the open benches without restoring a picked chip', async () => {
  const app = lineup();
  const root = await visit(app);
  toggle(root, 'forwards', true);
  toggle(root, 'defence', true);
  bench(root, 'defence').querySelector<HTMLButtonElement>('[data-player="reserve"]')!.click();
  expect(root.querySelector('.picked')).not.toBeNull();
  leave();
  const back = await visit(app);
  expect(bench(back, 'forwards').open).toBe(true);
  expect(bench(back, 'defence').open).toBe(true);
  expect(back.querySelector('.picked, .tray-scratch')).toBeNull();
  toggle(back, 'forwards', false);
  leave();
  const again = await visit(app);
  expect(bench(again, 'forwards').open).toBe(false);
  expect(bench(again, 'defence').open).toBe(true);
});

it('keeps the bench on a profile visit after switching to All in the same entry', async () => {
  const app = lineup();
  app.replaceAddress = hash => { app.from = { hash, label: 'Lineup' }; };
  const root = await visit(app);
  toggle(root, 'defence', true);
  root.querySelector<HTMLButtonElement>('.profile-nav [aria-label="All"]')!.click();
  expect(app.from?.hash).toBe('#/lines/all');
  leave();
  const back = await visit(app, ['all']);
  expect(bench(back, 'forwards').open).toBe(false);
  expect(bench(back, 'defence').open).toBe(true);
});

it.each(['visit', 'summary'])('starts with closed benches after a fresh %s', async change => {
  const app = lineup();
  const root = await visit(app);
  toggle(root, 'defence', true);
  leave();
  if (change === 'visit') app.from = { ...app.from! };
  else app.summary = { ...summary };
  const next = await visit(app);
  expect(bench(next, 'defence').open).toBe(false);
});
