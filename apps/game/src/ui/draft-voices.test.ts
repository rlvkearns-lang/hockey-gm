/** The scouts' voices in the Draft page's band: one line a voice between the clock and the picks, the man's name opens his panel, the AI is asked once a line. jsdom, the real worker. */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { forgetAsked, type Sample } from '../ai-voice';
import type { DraftBoardView } from '../protocol';
import { draftPage } from './draft';
import { click, flush, open, page, saves } from './test-rig';

let closed = '';
beforeAll(() => { closed = saves().closed; }, 120000);
beforeEach(() => { document.body.replaceChildren(); forgetAsked(); });
afterEach(() => { delete (globalThis as { claude?: unknown }).claude; });

const $ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as E;
const $$ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll(sel)] as E[];
const text = (e: Element) => e.textContent ?? '';
const host = (sample: Sample | null): { readonly asked: string[] } => {
  const asked: string[] = [];
  (globalThis as { claude?: unknown }).claude = { use: async (n: string) => (n === 'sample' && sample !== null ? ((p: string, o?: unknown) => { asked.push(p); return sample(p, o as never); }) : null) };
  // The panel of a man chosen on the board asks for its own note; only the band's lines (the draft table's prompt) are counted here.
  return { get asked() { return asked.filter((p) => p.includes("your team's draft table")); } };
};
/** The closed season with the lottery turned over and the GM's team on the clock. */
function onClock() {
  const rg = open(closed);
  rg.call({ type: 'lotteryReveal', all: true });
  rg.call({ type: 'draftSim', until: 'mine' });
  return rg;
}
const board = (rg: ReturnType<typeof open>) => rg.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });

describe('the band', () => {
  it('has one line a voice between the clock band and the picks: his name, his words, the man as a link', async () => {
    const rg = onClock();
    const v = board(rg).day!.voices;
    expect(v.length).toBeGreaterThan(0);
    const root = await page(draftPage, rg.app);
    const band = $(root, '[data-voices]');
    const kids = [...root.children];
    expect(kids.indexOf(band)).toBeGreaterThan(kids.indexOf($(root, '.draft-bar')));
    expect(kids.indexOf(band)).toBeLessThan(kids.indexOf($(root, '.board')));
    const lines = $$(band, '.voice');
    expect(lines).toHaveLength(v.length);
    lines.forEach((l, i) => {
      expect(text($(l, '.voice-who'))).toBe(v[i]!.name);
      expect(text($(l, '.voice-text'))).toBe(v[i]!.text);
      const a = $<HTMLAnchorElement>(l, 'a.voice-man');
      expect(text(a)).toBe(v[i]!.prospect.name);
      expect(a.getAttribute('href')).toBe(`#/prospect/${encodeURIComponent(v[i]!.prospect.id)}`);
    });
    expect(text(band)).not.toMatch(/\bclubs?\b|gem|bust/i);
    expect($$(band, 'p, button')).toHaveLength(0);
  });
  it('draws nothing when nobody speaks: another team on the clock, or auto draft on', async () => {
    const rg = open(closed);
    rg.call({ type: 'lotteryReveal', all: true });
    const root = await page(draftPage, rg.app);
    expect(root.querySelector('[data-voices]')).toBeNull();
    const rg2 = onClock();
    rg2.call({ type: 'draftAuto', on: true });
    expect(board(rg2).day!.voices).toEqual([]);
    const root2 = await page(draftPage, rg2.app);
    expect(root2.querySelector('[data-voices]')).toBeNull();
  });
  it("the man's name opens his panel on the page, and the page stays as it was", async () => {
    const rg = onClock();
    const v = board(rg).day!.voices[0]!;
    const root = await page(draftPage, rg.app);
    await click($(root, '.voice a.voice-man'));
    const side = $(root, '.pb-side');
    expect(side.classList.contains('open')).toBe(true);
    expect(text(side)).toContain(v.prospect.name);
    expect(side.querySelector('button')).not.toBeNull();
    expect(rg.went).toEqual([]);
    expect($$(root, '.voice')).toHaveLength(board(rg).day!.voices.length);
    expect(text($(root, '.draft-bar'))).toContain('On the clock');
  });
  it('asks the AI once for each line, sets its words as text and keeps them', async () => {
    const rg = onClock();
    const v = board(rg).day!.voices;
    const h = host(async () => ({ text: 'He is <img src=x onerror=alert(1)> the one.', truncated: false }));
    const root = await page(draftPage, rg.app);
    await flush();
    expect(h.asked).toHaveLength(v.length);
    for (const l of $$(root, '.voice-text')) { expect(l.querySelector('img')).toBeNull(); expect(text(l)).toContain('the one'); }
    expect(board(rg).day!.voices.every((x) => x.ai === null && /the one/.test(x.text))).toBe(true);
    // A second drawing of the page does not ask again.
    await page(draftPage, rg.app);
    expect(h.asked).toHaveLength(v.length);
  });
  it("a refusal by the viewer stops every ask, and his own words stay", async () => {
    const rg = onClock();
    const v = board(rg).day!.voices;
    const h = host(async () => { throw Object.assign(new Error('no'), { code: 'not_granted' }); });
    const root = await page(draftPage, rg.app);
    await flush();
    expect(h.asked).toHaveLength(1);
    expect($$(root, '.voice-text').map(text)).toEqual(v.map((x) => x.text));
    await page(draftPage, rg.app);
    expect(h.asked).toHaveLength(1);
  });
  it('an answer with nothing usable is not asked for again on the next drawing', async () => {
    const rg = onClock();
    const v = board(rg).day!.voices;
    const h = host(async () => ({ text: '   ', truncated: false }));
    await page(draftPage, rg.app);
    await flush();
    expect(h.asked).toHaveLength(v.length);
    await page(draftPage, rg.app);
    expect(h.asked).toHaveLength(v.length);
  });
  it("a pick of his own takes the old voices away", async () => {
    const rg = onClock();
    const v = board(rg).day!.voices;
    const root = await page(draftPage, rg.app);
    const other = $$(root, 'button[data-act="draft"]').find((b) => !v.some((x) => b.getAttribute('aria-label') === `Draft ${x.prospect.name}`))!;
    await click(other);
    expect($$(root, '.voice-text').map(text)).not.toContain(v[0]!.text);
  });
});
