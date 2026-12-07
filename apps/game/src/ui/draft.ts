/**
 * Draft (#/draft): this summer's class by public rank, with the staff's estimate. The table is `prospectBoard` (ui/prospects.ts), which takes
 * `extra` columns, and the heading row is a plain container: draft day adds its buttons and header here.
 */
import type { App } from './app';
import { h } from './dom';
import { newBoardState, prospectBoard } from './prospects';

const state = newBoardState({ key: 'rank', desc: false });

export async function draftPage(app: App, root: HTMLElement, _args: string[]): Promise<void> {
  const v = await app.client.get({ kind: 'draftBoard' });
  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Draft'), h('span', { class: 'draft-year num' }, String(v.year))),
    prospectBoard(app, v.rows, state, { mode: 'rank', leagues: v.leagues }));
}
