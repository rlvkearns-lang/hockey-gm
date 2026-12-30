import { afterEach, beforeAll, expect, it } from 'vitest';
import type { LinesView, Summary } from '../protocol';
import type { App } from './app';
import { linesPage } from './lines';
import { rig } from './test-rig';

const root = document.createElement('div');
let view: LinesView;
let summary: Summary;
beforeAll(() => {
  const game = rig();
  summary = game.call<Summary>({ type: 'new', club: 'VAN', seed: 7 });
  view = game.call<LinesView>({ type: 'get', view: { kind: 'lines' } });
  view.hasPlayoffs = view.inPlayoffs = true;
  for (const p of view.skaters) {
    p.gp = 77;
    p.playoffs = { gp: 3, g: 1, a: 1, wins: 0, svPct: '' };
  }
});

function makeApp(): App {
  return {
    summary: { ...summary, phase: 'playoffs', date: '2027-04-23' },
    client: { get: async () => view },
    statusEl: document.createElement('div'),
  } as unknown as App;
}

function leave() {
  root.remove();
  root.replaceChildren();
  window.dispatchEvent(new Event('hashchange'));
}
afterEach(leave);

async function open(app: App) {
  leave();
  document.body.append(root);
  await linesPage(app, root);
}
const phase = () => root.querySelector('.chips-phase [aria-pressed="true"]')!.textContent;
const stats = () => root.querySelector('.chip[data-group="forwards"] .chip-last')!.textContent;

async function chooseRegular() {
  const app = makeApp();
  await open(app);
  const buttons = root.querySelectorAll<HTMLButtonElement>('.chips-phase button');
  buttons[0]!.click();
  buttons[1]!.click();
  expect(phase()).toBe('Regular season');
  expect(stats()).toContain('77 GP');
  return app;
}

it('keeps an explicit Regular season choice after a profile return and Advance in the same playoffs', async () => {
  const app = await chooseRegular();
  await open(app);
  expect(phase()).toBe('Regular season');
  app.summary = { ...app.summary!, date: '2027-04-25' };
  await open(app);
  expect(phase()).toBe('Regular season');
  expect(stats()).toContain('77 GP');
});

it('announces each goalie rate once for the selected phase and omits rates on Contract', async () => {
  const app = makeApp();
  const goalie = { ...view.goalies[0]!, gp: 42, wins: 21, svPct: '.917', gaa: '2.40',
    playoffs: { gp: 3, g: 0, a: 0, wins: 2, svPct: '.931', gaa: '1.90' } };
  app.client = { get: async () => ({ ...view, goalies: [goalie] }) } as unknown as App['client'];
  await open(app);
  const label = () => root.querySelector('.goalie-chip:not(.rotate)')!.getAttribute('aria-label')!;
  expect(label()).toContain('3 GP, 2 W, SV% .931 · GAA 1.90');
  expect(label().split('.931')).toHaveLength(2);
  root.querySelectorAll<HTMLButtonElement>('.chips-phase button')[1]!.click();
  expect(label()).toContain('42 GP, 21 W, SV% .917 · GAA 2.40');
  expect(label().split('.917')).toHaveLength(2);
  const buttons = root.querySelectorAll<HTMLButtonElement>('.chips-switch button');
  buttons[1]!.click();
  expect(label()).not.toMatch(/SV%|GAA/);
  buttons[0]!.click();
});

it.each(['team', 'season', 'seed', 'app'])('starts with playoff stats after switching %s', async change => {
  const previous = await chooseRegular();
  const app = change === 'app' ? makeApp() : previous;
  if (change === 'team') {
    app.summary = { ...app.summary!, userClub: 'TOR' };
    app.client = { get: async () => ({ ...view, club: 'TOR' }) } as unknown as App['client'];
  }
  if (change === 'season') app.summary = { ...app.summary!, season: '2027-28' };
  if (change === 'seed') app.summary = { ...app.summary!, seed: 8 };
  await open(app);
  expect(phase()).toBe('Playoffs');
  expect(stats()).toContain('3 GP');
});
