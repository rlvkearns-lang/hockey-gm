import { afterEach, beforeAll, expect, it } from 'vitest';
import type { Summary, TradesView } from '../protocol';
import type { App } from './app';
import { rig } from './test-rig';
import { tradesPage } from './trades';

let summary: Summary, view: TradesView;
beforeAll(() => {
  const game = rig();
  summary = game.call<Summary>({ type: 'new', club: 'VAN', seed: 7 });
  view = game.call<TradesView>({ type: 'get', view: { kind: 'trades', with: null } });
});
afterEach(() => document.body.replaceChildren());

async function select(route: string) {
  const app = { summary, client: { get: async () => view } } as unknown as App;
  const render = async (onMount?: () => void) => {
    const root = document.createElement('div');
    await tradesPage(app, root, route.split('/'));
    document.body.replaceChildren(root);
    onMount?.();
    await new Promise(requestAnimationFrame);
  };
  await render();
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>('.tr-add-row input[type=checkbox]:enabled')];
  for (const box of boxes().slice(0, 3)) box.click();
  const strip = () => document.querySelector<HTMLElement>('.tr-tray .tr-package')!;
  const buttons = () => [...strip().querySelectorAll<HTMLButtonElement>('button:not(.tr-tray-keep)')];
  expect(buttons()).toHaveLength(3);
  return { app, render, strip, buttons, boxes };
}

for (const route of ['find', 'add/mine']) {
  it(`${route} restores the scrolled selection after a prospect visit only within the same game`, async () => {
    const { app, render, strip, buttons } = await select(route);
    const visit = () => {
      const link = document.querySelector<HTMLAnchorElement>('.tr-add-row a[href^="#/prospect/"]')!;
      link.addEventListener('click', e => e.preventDefault());
      link.click();
    };
    strip().scrollLeft = 146;
    visit();
    await render();
    expect(strip().scrollLeft).toBe(146);
    expect(buttons()).toHaveLength(3);
    visit();
    app.summary = { ...summary };
    await render();
    expect(strip().scrollLeft).toBe(0);
    expect(buttons()).toHaveLength(0);
  });

  it(`${route} returns keyboard focus to the inspected prospect unless focus has moved`, async () => {
    const { render, buttons } = await select(route);
    const prospect = () => document.querySelector<HTMLAnchorElement>('.tr-add-row:last-child a[href^="#/prospect/"]')!;
    const search = () => document.querySelector<HTMLInputElement>('.tr-selection input[type=search]')!;
    const visit = () => {
      const link = prospect();
      link.addEventListener('click', e => e.preventDefault());
      link.focus();
      link.click();
    };
    visit();
    await render();
    expect(document.activeElement === prospect()).toBe(true);
    visit();
    await render(() => search().focus());
    expect(document.activeElement === search()).toBe(true);
    expect(buttons()).toHaveLength(3);
  });

  it(`${route} keeps keyboard focus in the package until its last asset is removed`, async () => {
    const { strip, buttons, boxes } = await select(route);
    const remove = (index: number) => {
      const button = buttons()[index]!;
      button.focus();
      button.click();
    };
    const last = buttons()[2]!.getAttribute('aria-label');
    strip().scrollLeft = 92;
    remove(1);
    expect(document.activeElement === buttons()[1]).toBe(true);
    expect(buttons()[1]!.getAttribute('aria-label')).toBe(last);
    expect(strip().scrollLeft).toBe(92);
    expect(boxes().filter(box => box.checked)).toHaveLength(2);
    remove(1);
    expect(document.activeElement === buttons()[0]).toBe(true);
    remove(0);
    expect(document.activeElement?.matches('.tr-selection input[type=search]')).toBe(true);
    expect(boxes().some(box => box.checked)).toBe(false);
  });

  it(`${route} removes the last asset by touch without focusing the search field`, async () => {
    const { buttons } = await select(route);
    for (let i = buttons().length; i > 0; i--) {
      const first = buttons()[0]!;
      first.focus();
      first.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    }
    expect(buttons()).toHaveLength(0);
    expect(document.activeElement?.matches('input[type=search]')).toBe(false);
  });
}
