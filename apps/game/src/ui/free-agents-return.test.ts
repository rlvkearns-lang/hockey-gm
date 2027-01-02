import { afterEach, expect, it, vi } from 'vitest';
import type { FreeAgentRow, FreeAgentsView } from '../protocol';
import type { App } from './app';
import { freeAgentsPage } from './free-agents';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function pool(wide = false, canBid = true) {
  vi.stubGlobal('matchMedia', () => ({ matches: wide }));
  const row = (id: string, age: number, fits = true): FreeAgentRow => ({
    id, age, fits, name: id, position: 'G', type: null, overall: 80, potential: null, from: null,
    ask: { years: 1, capHit: 2e6 }, offers: 0, mine: null, clauses: [], lost: null, barred: false, room: 8e6,
  });
  const view: FreeAgentsView = {
    step: canBid ? 'fa' : 'season', canBid, canSign: !canBid, day: 1, days: 5, auto: false,
    rows: [row('A', 29), row('B', 22), row('C', 25, false)],
    cap: { hit: 82e6, dead: 0, space: 8e6, upper: 90e6, lower: 60e6, offers: 0, held: 0 },
  };
  const bid = vi.fn();
  const app = { summary: { userClub: 'VAN' }, from: { hash: '#/free-agents', label: 'Free agents' },
    client: { get: async () => view, bid } } as unknown as App;
  const render = async () => {
    const root = document.createElement('div');
    await freeAgentsPage(app, root);
    document.body.replaceChildren(root);
  };
  await render();
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)!;
  const pos = get<HTMLSelectElement>('select[aria-label="Position"]');
  pos.value = 'G';
  pos.dispatchEvent(new Event('change'));
  get('[data-act="fits"]').click();
  get('th[data-key="age"] button').click();
  get('th[data-key="age"] button').click();
  if (canBid) {
    get('[data-id="B"] .fa-terms').click();
    get<HTMLSelectElement>('.fa-offer select').value = '4';
    get<HTMLInputElement>('.fa-offer input').value = '3.126';
  }
  return { app, get, render, bid, view };
}

it.each([false, true])('restores the same unsent offer after inspecting another player (wide %s)', async wide => {
  const { get, render, bid } = await pool(wide);
  get('[data-id="A"] .plink').click();
  await render();
  expect(get<HTMLSelectElement>('select[aria-label="Position"]').value).toBe('G');
  expect(get<HTMLInputElement>('[data-act="fits"]').checked).toBe(true);
  expect(get('[data-id="C"]')).toBeNull();
  expect(get('th[data-key="age"]').getAttribute('aria-sort')).toBe('ascending');
  expect(get('.offer-form').dataset.man).toBe('B');
  expect(get<HTMLSelectElement>('.fa-offer select').value).toBe('4');
  expect(get<HTMLInputElement>('.fa-offer input').value).toBe('3.126');
  expect(get('.offer-left').textContent).toBe('Space after $4.9M');
  expect(bid).not.toHaveBeenCalled();
  await render();
  expect(get<HTMLInputElement>('[data-act="fits"]').checked).toBe(false);
});

it('keeps a blank cap field blank when opening the editor’s own player', async () => {
  const { get, render, bid } = await pool();
  get<HTMLInputElement>('.fa-offer input').value = '';
  get('.offer-form .plink').click();
  await render();
  expect(get<HTMLInputElement>('.fa-offer input')?.value).toBe('');
  get('[data-act="offer"]').click();
  expect(get('.offer-warn').hidden).toBe(false);
  expect(bid).not.toHaveBeenCalled();
});

it('keeps the in-season list filtered without opening an editor', async () => {
  const { get, render } = await pool(false, false);
  get('[data-id="B"] .plink').click();
  await render();
  expect(get('tr[data-id]').dataset.id).toBe('B');
  expect(get('[data-id="C"]')).toBeNull();
  expect(get('.offer-form')).toBeNull();
});

it.each(['modified', 'advanced', 'new visit', 'unavailable'])('never applies stale terms to another player (%s)', async reason => {
  const { get, render, app, view } = await pool(true);
  get('.offer-form .plink').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: reason === 'modified' }));
  if (reason === 'advanced') app.summary = { ...app.summary! };
  if (reason === 'new visit') app.from = { ...app.from! };
  if (reason === 'unavailable') view.rows.splice(1, 1);
  await render();
  expect(get('.offer-form').dataset.man).toBe('A');
  expect(get<HTMLInputElement>('.fa-offer input').value).toBe('2');
});

it('leaves the draft for the winning draw when two route requests overlap', async () => {
  const { app, get, render } = await pool();
  get('.offer-form .plink').click();
  const stale = document.createElement('div');
  await Promise.all([freeAgentsPage(app, stale), render()]);
  expect(stale.querySelector('.offer-form')).toBeNull();
  expect(get<HTMLInputElement>('.fa-offer input')?.value).toBe('3.126');
});
