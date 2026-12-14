/** What is not known yet (the owner: "like ea nhl 27"): the panel and the table at 1, 3 and 5 viewings. */
import { beforeAll, describe, expect, it } from 'vitest';
import { VOICE_LABEL } from '@hockey/league';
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
  it('1 viewing: strengths, concerns, comp and character all read "?", never a blank heading; no paragraph', () => {
    const { view } = withViews(1);
    expect(view.row.scouted).toBe(true);
    expect(view.row.type).toBeNull();
    const el = prospectPanel(view, opts);
    for (const t of ['Comp', 'Strengths', 'Concerns', 'Character']) expect(sec(el, t).textContent, t).toBe(`${t}?`);
    expect(el.querySelector('.pp-word')).toBeNull();
    expect(el.querySelector('.pp-bio')!.textContent).toMatch(/^\?/);
    expect(el.querySelector('.pp-scouts')!.textContent).toMatch(/SCOUT/);
  });
  it('3 viewings: the type, strengths and concerns are known (chips or a dash); comp and character are still "?"', () => {
    const { view } = withViews(3);
    expect(view.row.type).not.toBeNull();
    const el = prospectPanel(view, opts);
    for (const t of ['Strengths', 'Concerns']) expect(sec(el, t).textContent, t).not.toBe(`${t}?`);
    for (const t of ['Comp', 'Character']) expect(sec(el, t).textContent, t).toBe(`${t}?`);
    expect(el.querySelector('.pp-bio')!.textContent).toContain(view.row.type!);
  });
  it('5 viewings: everything is known; the character words are chips; at most 3 strengths and 2 concerns; the paragraph and its line', () => {
    const { view } = withViews(5);
    const el = prospectPanel(view, opts);
    expect(view.report!.known.character).toBe(true);
    expect(sec(el, 'Character').querySelectorAll('.pp-char span.chip').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('.chip-up').length).toBeLessThanOrEqual(3);
    expect(el.querySelectorAll('.chip-down').length).toBeLessThanOrEqual(2);
    expect(el.querySelectorAll('.pp-quote').length).toBe(1);
    expect(el.querySelector('.pp-quote')!.textContent).toBe(view.report!.said!.text);
    expect(el.querySelector('.pp-by')!.textContent!.endsWith(VOICE_LABEL[view.report!.said!.voice].toUpperCase())).toBe(true);
    expect(el.querySelector('.pp-note')).toBeNull();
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
  it('a report with no strengths and no concerns shows both headings with a dash; four character words are all drawn as chips', () => {
    const { view } = withViews(5);
    const v = structuredClone(view);
    v.report!.strengths = []; v.report!.concerns = [];
    v.report!.character = { words: ['Driven', 'Quiet', 'Loyal', 'Funny'], note: 'A note.' };
    const el = prospectPanel(v, opts);
    expect(sec(el, 'Strengths').textContent).toBe('Strengths—');
    expect(sec(el, 'Concerns').textContent).toBe('Concerns—');
    expect([...sec(el, 'Character').querySelectorAll('span.chip')].map((x) => x.textContent)).toEqual(['Driven', 'Quiet', 'Loyal', 'Funny']);
    expect(el.querySelector('.pp-note')).toBeNull();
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

describe('Send a scout, with a focus', () => {
  const menu = (v: ProspectPanelView) => v.sendMenu;
  it('the menu is what the staff does not know yet; Potential is always there', () => {
    expect(menu(withViews(1).view)).toEqual(['potential', 'type', 'game', 'comp', 'character']);
    expect(menu(withViews(3).view)).toEqual(['potential', 'comp', 'character']);
    expect(menu(withViews(4).view)).toEqual(['potential', 'character']);
    expect(menu(withViews(5).view)).toEqual(['potential']);
    const o = open(midSeason);
    const un = o.call<{ rows: { id: string; scouted: boolean }[] }>({ type: 'get', view: { kind: 'draftBoard' } }).rows.filter((r) => !r.scouted).at(-1)!;
    expect(menu(o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: un.id } }))).toEqual(['potential', 'type', 'game', 'comp', 'character']);
    const st = o.handler.state()!;
    const real = st.prospects!.find((p) => /^\d+$/.test(p.id) && p.club === st.userClub) ?? st.prospects!.find((p) => /^\d+$/.test(p.id) && p.club !== null)!;
    expect(menu(o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: real.id } }))).toEqual(['potential']);
  });
  it('the three commands: send for a focus, change it, cancel the trip', () => {
    const o = open(midSeason);
    const id = o.call<{ rows: { id: string; scouted: boolean }[] }>({ type: 'get', view: { kind: 'draftBoard' } }).rows.filter((r) => !r.scouted).at(-1)!.id;
    const panel = () => o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } });
    expect(o.call({ type: 'sendScout', prospect: id, focus: 'comp' })).toEqual({ sent: true });
    expect(o.handler.state()!.sentFor).toEqual({ [id]: 'comp' });
    expect(panel().row).toMatchObject({ sent: true, sentFor: 'comp' });
    expect(o.call({ type: 'setSendFocus', prospect: id, focus: 'character' })).toEqual({ sent: true });
    expect(panel().row.sentFor).toBe('character');
    expect(o.call({ type: 'setSendFocus', prospect: id, focus: null })).toEqual({ sent: true });
    expect(panel().row).toMatchObject({ sent: true, sentFor: null });
    expect(o.call({ type: 'cancelSend', prospect: id })).toEqual({ sent: false });
    expect(panel().row.sent).toBe(false);
    expect(o.handler.state()!.sent ?? []).not.toContain(id);
    expect(() => o.call({ type: 'cancelSend', prospect: id })).toThrow(/not sent/);
    expect(() => o.call({ type: 'setSendFocus', prospect: id, focus: 'type' })).toThrow(/not sent/);
  });
  it('the panel changes the focus and cancels the trip; the row shows "Scout sent · focus" and loses it', async () => {
    const o = open(midSeason);
    const root = await page(draftPage, o.app);
    const tr = rows(root).find((r) => r.querySelector('.rbar.unknown') !== null && r.dataset.id !== undefined)!;
    const id = tr.dataset.id!;
    await click(tr.querySelector('a.plink')!);
    await click(root.querySelector('.pp [data-act="send"]')!);
    await click(root.querySelector('.pp-menu [data-focus="potential"]')!);
    expect(root.querySelector('.pp [data-act="sent"]')!.textContent).toBe('Scout sent · Potential');
    await click(root.querySelector('.pp [data-act="change"]')!);
    await click(root.querySelector('.pp-menu [data-focus="game"]')!);
    expect(root.querySelector('.pp [data-act="sent"]')!.textContent).toBe('Scout sent · Likes and worries');
    expect(o.handler.state()!.sentFor![id]).toBe('game');
    expect(rows(root).find((r) => r.dataset.id === id)!.querySelector('.m-sent')!.textContent).toBe('Scout sent · Likes and worries');
    await click(root.querySelector('.pp [data-act="change"]')!);
    await click(root.querySelector('.pp-menu [data-act="cancel-send"]')!);
    expect(o.handler.state()!.sent ?? []).not.toContain(id);
    expect(root.querySelector('.pp [data-act="sent"]')).toBeNull();
    expect(root.querySelector('.pp [data-act="send"]')).not.toBeNull();
    expect(rows(root).find((r) => r.dataset.id === id)!.querySelector('.m-sent')).toBeNull();
  });
});
