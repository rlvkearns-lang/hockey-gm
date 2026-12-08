/** What is not known yet (the owner: "like ea nhl 27"): the panel and the table at 1, 3 and 5 viewings. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProspectPanelView } from '../protocol';
import { prospectPanel } from './prospect-panel';
import { draftPage } from './draft';
import { click, open, page, rows, saves } from './test-rig';

let midSeason = '';
beforeAll(() => { midSeason = saves().midSeason; }, 120000);

const opts = { onStar: async () => {}, onSend: async () => {}, card: true };
/** A class prospect of the draft in hand, with exactly `n` viewings by the first scout. */
function withViews(n: number) {
  const o = open(midSeason);
  const st = o.handler.state()!;
  const p = st.prospects!.find((q) => !/^\d+$/.test(q.id) && q.club === null && (st.viewings?.[q.id] ?? []).every((x) => x === 0))!;
  st.viewings = { ...st.viewings, [p.id]: [n, ...(st.scouts ?? []).slice(1).map(() => 0)] };
  const view = o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: p.id } });
  return { ...o, id: p.id, view };
}
const sec = (el: HTMLElement, title: string) => [...el.querySelectorAll('.pp-sec')].find((x) => x.querySelector('h2')?.textContent === title)!;

describe('a prospect at 1, 3 and 5 viewings', () => {
  it('1 viewing: type, likes, worries, comp and character all read "?", never a blank heading', () => {
    const { view } = withViews(1);
    expect(view.row.scouted).toBe(true);
    expect(view.row.type).toBeNull();
    const el = prospectPanel(view, opts);
    for (const t of ['Comp', 'Likes', 'Worries', 'Character']) expect(sec(el, t).textContent, t).toBe(`${t}?`);
    expect(el.querySelector('.pp-bio')!.textContent).toMatch(/^\?/);
    expect(el.querySelector('.pp-scouts')!.textContent).toMatch(/SCOUT/);
  });
  it('3 viewings: the type, likes and worries are known (a list or a dash); comp and character are still "?"', () => {
    const { view } = withViews(3);
    expect(view.row.type).not.toBeNull();
    const el = prospectPanel(view, opts);
    for (const t of ['Likes', 'Worries']) expect(sec(el, t).textContent, t).not.toBe(`${t}?`);
    for (const t of ['Comp', 'Character']) expect(sec(el, t).textContent, t).toBe(`${t}?`);
    expect(el.querySelector('.pp-bio')!.textContent).toContain(view.row.type!);
  });
  it('5 viewings: everything is known; the character words are drawn', () => {
    const { view } = withViews(5);
    const el = prospectPanel(view, opts);
    expect(view.report!.known.character).toBe(true);
    expect(sec(el, 'Character').querySelector('.pp-char')!.textContent!.length).toBeGreaterThan(0);
    expect(sec(el, 'Comp').textContent).not.toBe('Comp?');
  });
  it('a scout in the Scouts list shows stars and count with "?" for a type not known yet', () => {
    const { view } = withViews(1);
    const v = structuredClone(view);
    v.report!.views = [{ scout: 'A', type: null, stars: 3, seen: 1 }, { scout: 'B', type: null, stars: 3.5, seen: 1 }];
    const cells = [...prospectPanel(v, opts).querySelectorAll('.pp-scout:not(.pp-scout-head)')].map((l) => [...l.children].map((c) => c.textContent));
    if (v.row.position !== 'G') expect(cells.every((c) => c[2] === '?')).toBe(true);
    expect(cells.every((c) => c.length === (v.row.position === 'G' ? 3 : 4))).toBe(true);
  });
  it('a report with no likes and no worries shows both headings with a dash; four character words are all drawn', () => {
    const { view } = withViews(5);
    const v = structuredClone(view);
    v.report!.traits = []; v.report!.likes = []; v.report!.worries = [];
    v.report!.character = { words: ['Driven', 'Quiet', 'Loyal', 'Funny'], note: 'A note.' };
    const el = prospectPanel(v, opts);
    expect(sec(el, 'Likes').textContent).toBe('Likes—');
    expect(sec(el, 'Worries').textContent).toBe('Worries—');
    expect(sec(el, 'Character').querySelector('.pp-char')!.textContent).toBe('Driven · Quiet · Loyal · Funny');
  });
  it('the table says "?" in the TYPE cell of a scouted man whose type is not known, and a dash for one nobody has watched', async () => {
    const { app, id } = withViews(1);
    const root = await page(draftPage, app);
    const tr = rows(root).find((r) => r.dataset.id === id)!;
    expect(tr.querySelector('td.c-type')!.textContent).toBe('?');
    const un = rows(root).find((r) => r.querySelector('.rbar.unknown') !== null)!;
    expect(un.querySelector('td.c-type')!.textContent).toBe('—');
    await click(tr.querySelector('a.plink')!);
    expect(root.querySelector('.pp-bio')!.textContent).toMatch(/^\?/);
  });
});
