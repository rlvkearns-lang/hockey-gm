/** The scouts' voices in the Draft page's band: one line a voice between the clock and the picks, the man's name opens his panel, the AI is asked once a line. jsdom, the real worker. */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { forgetAsked, type Sample } from '../ai-voice';
import type { DraftBoardView } from '../protocol';
import { draftPage } from './draft';
import { click, flush, open, page, saves, withEdgeMan } from './test-rig';

let closed = '';
beforeAll(() => { closed = withEdgeMan(saves().closed); }, 120000);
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
      expect(v[i]!.prospect.name).toContain(text(a));
      expect(a.getAttribute('href')).toBe(`#/prospect/${encodeURIComponent(v[i]!.prospect.id)}`);
    });
    expect(text(band)).not.toMatch(/\bclubs?\b|gem|bust/i);
    expect($$(band, 'p, button')).toHaveLength(0);
  });
  it("the kid's name inside his words is the link, and the separate name line shows only when his words do not hold it", async () => {
    const rg = onClock();
    const v = board(rg).day!.voices;
    const root = await page(draftPage, rg.app);
    for (const [i, l] of $$(root, '.voice').entries()) {
      const holds = v[i]!.text.includes(v[i]!.prospect.name.split(' ').slice(1).join(' '));
      expect($$(l, 'a.voice-man')).toHaveLength(1);
      expect(l.querySelector('.voice-man-line') === null).toBe(holds);
      expect(holds ? $(l, '.voice-text a.voice-man') : $(l, '.voice-man-line a.voice-man')).not.toBeNull();
    }
    // The AI's words: the name in them is the link; words without it bring the name line back; markup is only text.
    const last = v[0]!.prospect.name.split(' ').slice(1).join(' ');
    host(async () => ({ text: `He is <b>x</b> and ${last} is the one.`, truncated: false }));
    const root2 = await page(draftPage, rg.app);
    await flush();
    const first = $(root2, '.voice');
    expect(first.querySelector('b')).toBeNull();
    expect(text($(first, '.voice-text a.voice-man'))).toBe(last);
    expect(first.querySelector('.voice-man-line')).toBeNull();
    expect(text($(first, '.voice-text'))).toContain('<b>x</b>');
  });
  it('a line without the name in the AI\'s words has the name line again', async () => {
    const rg = onClock();
    host(async () => ({ text: 'He is the one.', truncated: false }));
    const root = await page(draftPage, rg.app);
    await flush();
    const first = $(root, '.voice');
    expect(text($(first, '.voice-text'))).toBe('He is the one.');
    expect(text($(first, '.voice-man-line a.voice-man'))).toBe(board(rg).day!.voices[0]!.prospect.name);
  });
  it('painting the band reads its lines once: unread rises with the voice and falls when it is painted, and a redraw sends nothing', async () => {
    const rg = onClock();
    const n = board(rg).day!.voices.length;
    const before = rg.call<{ unread: number }>({ type: 'get', view: { kind: 'summary' } }).unread;
    expect(before).toBeGreaterThanOrEqual(n);
    const set: number[] = [];
    (rg.app as unknown as { setSummary: (s: { unread: number }) => void }).setSummary = (s) => { set.push(s.unread); };
    await page(draftPage, rg.app);
    expect(set).toEqual([before - n]);
    expect(rg.sent.filter((m) => m.type === 'talkHeard')).toHaveLength(1);
    expect(rg.call<{ unread: number }>({ type: 'get', view: { kind: 'summary' } }).unread).toBe(before - n);
    // The page redrawn by its own commands (auto on, then off) brings the same lines back: nothing is sent again.
    const root = await page(draftPage, rg.app);
    const sent = () => rg.sent.filter((m) => m.type === 'talkHeard').length;
    expect(sent()).toBe(2);
    await click($(root, 'button[data-act="auto"]'));
    expect($$(root, '.voice')).toHaveLength(0);
    await click($(root, 'button[data-act="auto"]'));
    expect($$(root, '.voice')).toHaveLength(n);
    expect(sent()).toBe(2);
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
    expect(h.asked).toHaveLength(Math.min(3, v.length));   // up to three go out together
    expect($$(root, '.voice-text').map(text)).toEqual(v.map((x) => x.text));
    await page(draftPage, rg.app);
    expect(h.asked).toHaveLength(Math.min(3, v.length));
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

/** The closed season with the lottery turned over, a pick of the GM's team at the eighth place, and the picks played until a scout has something to say while another team is on the clock. */
function waiting() {
  const j = JSON.parse(closed) as { draft: { year: number; picks: { round: number; club: string; from?: string }[] }; trade: { picks: { year: number; round: number; original: string; owner: string }[] } };
  // Dealt to him, in the draft and in the teams' books.
  const p = j.draft.picks[7]!, original = p.from ?? p.club;
  if (p.club !== 'VAN') {
    if (original === 'VAN') delete p.from; else p.from = original;
    p.club = 'VAN';
    j.trade.picks.find((b) => b.year === j.draft.year && b.round === p.round && b.original === original)!.owner = 'VAN';
  }
  const rg = open(JSON.stringify(j));
  rg.call({ type: 'lotteryReveal', all: true });
  for (let i = 0; i < 12; i++) {
    rg.call({ type: 'draftSim', until: 'next' });
    const d = board(rg).day!;
    if (d.waiting.length > 0) break;
    // His own first pick may come before the eighth: made, and on.
    if (d.onClock?.mine) { if (d.at >= 7) break; rg.call({ type: 'draftStaffPick' }); }
  }
  return rg;
}

describe('the band while another team is on the clock', () => {
  it('draws the waiting lines where the voices go: the scout small, his words, the kid as the link; heard once', async () => {
    const rg = waiting();
    const w = board(rg).day!.waiting;
    expect(w.length).toBeGreaterThan(0);
    const before = rg.call<{ unread: number }>({ type: 'get', view: { kind: 'summary' } }).unread;
    const root = await page(draftPage, rg.app);
    const band = $(root, '[data-voices]');
    const lines = $$(band, '.voice');
    expect(lines).toHaveLength(w.length);
    lines.forEach((l, i) => {
      expect(text($(l, '.voice-who'))).toBe(w[i]!.name);
      expect(text($(l, '.voice-text'))).toBe(w[i]!.text);
      expect($(l, 'a.voice-man').getAttribute('href')).toBe(`#/prospect/${encodeURIComponent(w[i]!.prospect.id)}`);
    });
    expect(text(band)).not.toMatch(/\bclubs?\b|gem|bust/i);
    expect(rg.sent.filter((m) => m.type === 'talkHeard')).toHaveLength(1);
    expect(rg.call<{ unread: number }>({ type: 'get', view: { kind: 'summary' } }).unread).toBe(before - w.length);
    await page(draftPage, rg.app);
    expect(rg.sent.filter((m) => m.type === 'talkHeard')).toHaveLength(2);
    expect(text($(root, '.draft-bar'))).toContain('On the clock');
  });
  it("opening a waiting kid's panel leaves the page as it was", async () => {
    const rg = waiting();
    const root = await page(draftPage, rg.app);
    const n = $$(root, '.voice').length;
    await click($(root, '.voice a.voice-man'));
    expect($(root, '.pb-side').classList.contains('open')).toBe(true);
    expect(rg.went).toEqual([]);
    expect($$(root, '.voice')).toHaveLength(n);
  });
  it('asks the AI for a waiting line as for a voice, and sets its words as text', async () => {
    const rg = waiting();
    const w = board(rg).day!.waiting;
    const asked: string[] = [];
    (globalThis as { claude?: unknown }).claude = { use: async () => async (p: string) => { asked.push(p); return { text: 'He is <b>x</b> the one.', truncated: false }; } };
    const root = await page(draftPage, rg.app);
    await flush();
    expect(asked.filter((p) => /A player you wanted has just been taken|Your team picks soon/.test(p))).toHaveLength(w.filter((x) => x.ai !== null).length);
    for (const l of $$(root, '.voice-text')) { expect(l.querySelector('b')).toBeNull(); expect(text(l)).toContain('the one'); }
  });
  it('takes the lines away when his pick comes up and shows his voices', async () => {
    const rg = waiting();
    const root = await page(draftPage, rg.app);
    expect($$(root, '.voice').length).toBeGreaterThan(0);
    rg.call({ type: 'draftSim', until: 'mine' });
    const root2 = await page(draftPage, rg.app);
    const v = board(rg).day!;
    expect(v.waiting).toEqual([]);
    expect($$(root2, '.voice').map((e) => text($(e, '.voice-text')))).toEqual(v.voices.map((x) => x.text));
  });
});
