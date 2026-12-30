import { afterEach, expect, it, vi } from 'vitest';
import type { Asset } from '@hockey/league';
import type { AssetRow, CardView, Summary, TradesView, TradeTeam } from '../protocol';
import { forgetTradeDraft, saveTradeDraft } from '../trade-draft';
import type { App } from './app';
import { askLines } from './talk';
import { carryMan } from './trade-card';
import { tradesPage } from './trades';

vi.mock('../store', () => ({ autosave: vi.fn() }));
vi.mock('./talk', () => ({ askLines: vi.fn(), wordsOf: (line: { text: string }) => line.text }));

const target: Asset = { kind: 'player', id: 'target' };
const extra: AssetRow = { asset: { kind: 'prospect', id: 'junior' }, text: 'Junior', value: 12, sub: 'C' };
const quote: CardView = {
  deal: { from: 'VAN', to: 'TOR', gives: [extra.asset], gets: [target] },
  gives: [extra.text], gets: ['Target'], state: null,
};
const team = (id: string): TradeTeam => ({
  id, name: id, gm: null, direction: '', needs: [], capSpace: 1e6, capLimit: 90e6,
  players: id === 'TOR' ? [{ asset: target, text: 'Target', value: 15, sub: 'D' }] : [],
  prospects: id === 'VAN' ? [extra] : [], picks: [], block: [],
});
const trades = (id: string | null): TradesView => ({
  open: true, deadline: null, daysLeft: null, mine: team('VAN'), other: id ? team(id) : null,
  teams: [team('TOR'), team('BOS')], standing: {}, offers: [], myBlock: [], blocks: [], recent: [], kept: { used: 0, max: 3 },
});
function draft(app: App, asset: Asset) {
  saveTradeDraft(app, 'VAN|7|2026-27', { team: 'TOR', gives: [], gets: [asset], labels: [], loaded: null, origin: null });
}
function setup() {
  const summary = { seed: 7, season: '2026-27' } as Summary;
  const reply = {
    summary, trades: trades('TOR'),
    said: { id: 21, who: 'gm:TOR', text: 'What about Junior?', ask: { k: '21', prompt: 'test' } },
  };
  const commands = {
    whatItTakes: vi.fn(async () => ({ ...reply, yes: true, packages: [quote] })),
    proposeTrade: vi.fn(async () => ({ ...reply, yes: false, counter: extra })),
    whoMoving: vi.fn(async () => ({ ...reply, men: [{ id: 'target', name: 'Target', wants: 'Picks' }] })),
  };
  const app = {
    summary, setSummary: (s: Summary) => { app.summary = s; },
    client: {
      ...commands,
      get: async (v: { kind: string; with: string | null }) => v.kind === 'trades' ? trades(v.with) : {
        give: 0, get: 15, problem: null, cap: { mine: [0, 0], other: [0, 0] }, clause: [], rows: { gives: [], gets: [] },
      },
    },
  } as unknown as App;
  const render = async (partner = 'TOR') => {
    const root = document.createElement('div');
    await tradesPage(app, root, [partner]);
    document.body.replaceChildren(root);
    return root;
  };
  return { app, commands, render };
}
const click = async (root: HTMLElement, selector: string) => {
  root.querySelector<HTMLElement>(selector)!.click();
  await new Promise(resolve => setTimeout(resolve, 0));
};
function inspect(root: HTMLElement) {
  const link = root.querySelector<HTMLAnchorElement>('.tr-answer a.plink')!;
  link.addEventListener('click', e => e.preventDefault());
  link.click();
}
afterEach(() => {
  forgetTradeDraft();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

it.each([
  ['ask', 'whatItTakes', 'load', 'r:junior'],
  ['propose', 'proposeTrade', 'take-counter', 'r:junior'],
  ['moving', 'whoMoving', 'load', 'p:target'],
] as const)('keeps the %s reply actionable after a profile visit without asking again', async (action, command, button, key) => {
  const { app, commands, render } = setup();
  if (action !== 'moving') draft(app, target);
  const root = await render();
  await click(root, `[data-act="${action}"]`);
  const before = root.querySelector('.tr-answer')!.textContent;
  inspect(root);
  const back = await render();
  expect(back.querySelector('.tr-answer')?.textContent).toBe(before);
  expect(askLines).toHaveBeenCalledTimes(1);
  await click(back, `.tr-answer [data-act="${button}"]`);
  expect(back.querySelector(`.tr-asset[data-key="${key}"]`)).not.toBeNull();
  expect(back.querySelector('.tr-answer')).toBeNull();
  expect(commands[command]).toHaveBeenCalledTimes(1);
  expect(commands.proposeTrade).toHaveBeenCalledTimes(action === 'propose' ? 1 : 0);
});

it.each(['summary', 'partner', 'retention', 'carried deal'])('drops the reply if the %s changes during inspection', async change => {
  const { app, render } = setup();
  draft(app, target);
  const root = await render();
  await click(root, '[data-act="propose"]');
  inspect(root);
  if (change === 'summary') app.setSummary({ ...app.summary! });
  if (change === 'retention') draft(app, { kind: 'player', id: 'target', keep: 0.25 });
  if (change === 'carried deal') carryMan('TOR', 'target');
  const back = await render(change === 'partner' ? 'BOS' : 'TOR');
  expect(back.querySelector('.tr-answer')).toBeNull();
});
