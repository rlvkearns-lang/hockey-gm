/** The AI's note on the page: an open panel asks by itself, shows the answer as text and the worker keeps it; no switch; a refusal is remembered for the page only; nothing is asked from a list or with no host. */
import { beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import type { ProspectPanelView } from '../protocol';
import type { Sample } from '../ai-voice';
import { prospectPage } from './prospect';
import { forgetAsking } from './prospect-panel';
import { prospectsPage } from './prospects';
import { staffPage } from './staff';
import { loadFromJson, saveToJson } from '@hockey/league';
import { FILE, PROS, flush, open, page, saves } from './test-rig';

let midSeason = '';
beforeAll(() => { midSeason = saves().midSeason; }, 120000);
beforeEach(() => forgetAsking());
afterEach(() => { delete (globalThis as { claude?: unknown }).claude; });

const host = (sample: Sample | null): { asked: string[]; tiers: unknown[] } => {
  const asked: string[] = [], tiers: unknown[] = [];
  (globalThis as { claude?: unknown }).claude = { use: async (n: string) => (n === 'sample' && sample !== null ? ((p: string, o?: unknown) => { asked.push(p); tiers.push(o); return sample(p, o as never); }) : null) };
  return { asked, tiers };
};

/** A league mid-season and a man who has a note (`skip` of them passed over); `without`: a man who has none. */
function ready(skip = 0, without = false) {
  const o = open(midSeason);
  const board = o.call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'draftBoard' } }).rows;
  let man: ProspectPanelView | null = null;
  for (const r of board) {
    const v = o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: r.id } });
    if (without ? v.report !== null && v.report.said === null : v.report?.said != null && skip-- === 0) { man = v; break; }
  }
  return { ...o, man: man!, id: man!.row.id };
}
const quote = (root: HTMLElement) => root.querySelector('.pp .pp-quote')?.textContent;

describe('the panel', () => {
  it('a man with a note has an AI request, with no switch pressed; a man without has none and no note box', async () => {
    const r = ready();
    expect(r.man.ai).toMatchObject({ text: null });
    expect(r.man.ai!.prompt).toContain('Where the public lists have him: ');
    const none = ready(0, true);
    expect(none.man.ai).toBeNull();
    const { asked } = host(async () => ({ text: 'Should not be asked.', truncated: false }));
    const root = await page(prospectPage, none.app, [none.id]);
    expect(asked).toEqual([]);
    expect(root.querySelector('.pp-word')).toBeNull();
  });
  it('shows the built-in note first, asks once at the default tier, shows an answer with markup as plain text, and the worker stored it; a second open asks nothing', async () => {
    const r = ready();
    const { asked, tiers } = host(async () => ({ text: '<b>Big</b> kid.', truncated: false }));
    const root = await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    expect(tiers).toEqual([{ modelTier: 'default' }]);
    expect(quote(root)).toBe('<b>Big</b> kid.');
    expect(root.querySelector('.pp-quote b')).toBeNull();
    expect(root.querySelector('.pp-by')!.textContent).toBe(r.man.report!.said!.by.toUpperCase());
    expect(r.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: r.id } }).ai!.text).toBe('<b>Big</b> kid.');
    const root2 = await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    expect(quote(root2)).toBe('<b>Big</b> kid.');
  });
  it('with no host the built-in note shows and nothing is asked', async () => {
    const r = ready();
    const root = await page(prospectPage, r.app, [r.id]);
    expect(quote(root)).toBe(r.man.report!.said!.text);
  });
  it('a refusal keeps the built-in note, stores nothing and stops asking for the page session', async () => {
    const r = ready();
    const { asked } = host(async () => { throw { code: 'not_granted' }; });
    const root = await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    expect(quote(root)).toBe(r.man.report!.said!.text);
    expect(r.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: r.id } }).ai!.text).toBeNull();
    const other = ready(1);
    await page(prospectPage, other.app, [other.id]);
    await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
  });
  it('a failure (rate limited) changes nothing and is not asked again', async () => {
    const r = ready();
    const { asked } = host(async () => { throw { code: 'rate_limited' }; });
    const root = await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    expect(quote(root)).toBe(r.man.report!.said!.text);
    await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
  });
  it('an empty answer is a failure: asked once', async () => {
    const r = ready(1);
    const { asked } = host(async () => ({ text: '   ', truncated: false }));
    await page(prospectPage, r.app, [r.id]);
    await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
  });
  it('an old save: a text kept for another state of knowledge is not shown', async () => {
    const r = ready();
    r.call({ type: 'saidAi', prospect: r.id, k: 'old-key', text: 'Stale words.' });
    const root = await page(prospectPage, r.app, [r.id]);
    expect(quote(root)).toBe(r.man.report!.said!.text);
  });
});

describe('the lists', () => {
  it('ask nothing', async () => {
    const r = ready();
    const { asked } = host(async () => ({ text: 'x', truncated: false }));
    await page(prospectsPage, r.app, []);
    await flush();
    expect(asked).toEqual([]);
  });
});

describe('the Staff page', () => {
  it('has no AI switch', async () => {
    const r = ready();
    host(async () => ({ text: 'x', truncated: false }));
    const root = await page(staffPage, r.app);
    expect(root.querySelector('button[data-act="ai"]')).toBeNull();
    expect(root.textContent).not.toMatch(/AI voices|Not available/);
  });
});

describe('a man already picked (final fix C1)', () => {
  it('a man who had a note and a bust mark before the pick has no word mark, no note box, no AI ask and no bust mark once a team has him', async () => {
    // Find a man with a note (a bust if there is one) on the mid-season board, then give him to the user's team as the draft does.
    const o = open(midSeason);
    const board = o.call<{ rows: { id: string; bust: boolean; word: boolean }[] }>({ type: 'get', view: { kind: 'draftBoard' } }).rows;
    const before = board.find((r) => r.word && r.bust) ?? board.find((r) => r.word)!;
    const had = o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: before.id } });
    expect(had.report!.said).not.toBeNull(); expect(had.ai).not.toBeNull();
    const st = loadFromJson(midSeason, FILE, undefined, PROS);
    const picked = saveToJson({ ...st, prospects: st.prospects!.map((p) => (p.id === before.id ? { ...p, club: 'VAN', picked: [1, 20] as [number, number] } : p)) });
    const r = open(picked);
    const v = r.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: before.id } });
    expect(v.report!.said).toBeNull(); expect(v.report!.facts).toBeNull(); expect(v.report!.bust).toBe(false);
    expect(v.ai).toBeNull(); expect(v.row.word).toBe(false); expect(v.row.bust).toBe(false);
    const { asked } = host(async () => ({ text: 'Should not be asked.', truncated: false }));
    const card = await page(prospectPage, r.app, [before.id]);
    expect(asked).toEqual([]);
    expect(card.querySelector('.pp-word')).toBeNull();
    expect(card.querySelector('.mark-bust')).toBeNull();
    // On his team's list: no word mark, no bust mark, and the Scout's word filter leaves him out.
    const list = await page(prospectsPage, r.app, ['VAN']);
    const tr = [...list.querySelectorAll('tbody tr')].find((t) => (t as HTMLElement).dataset.id === before.id) as HTMLElement;
    expect(tr).toBeDefined();
    expect(tr.querySelector('.m-word')).toBeNull(); expect(tr.querySelector('.mark-bust')).toBeNull();
    const s = list.querySelector('select[aria-label="Show"]') as HTMLSelectElement;
    s.value = 'word'; s.dispatchEvent(new Event('change'));
    expect([...list.querySelectorAll('tbody tr')].some((t) => (t as HTMLElement).dataset.id === before.id)).toBe(false);
    expect(asked).toEqual([]);
  });
});
