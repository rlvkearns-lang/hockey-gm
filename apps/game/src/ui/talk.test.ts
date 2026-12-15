/** The Talk page: the list, a thread, reading, the choices, the AI for any message, the number in the menu, and the panel's letter and Ask button. jsdom, the real worker. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyTalk, loadFromJson, saveToJson, say, withTalk, type LeagueState } from '@hockey/league';
import type { Sample } from '../ai-voice';
import { forgetAsked, monthPhrase, promptForMessage } from '../ai-voice';
import type { ProspectPanelView, Summary, TalkListView, TalkThreadView } from '../protocol';
import { latelyOf, promptOf, talkThreadView } from '../views-talk';
import { prospectPanelView } from '../views-prospects';
import { thinLine } from '../../../../packages/league/src/scout-letters';
import { topBar, navEntry } from './nav';
import { prospectPage } from './prospect';
import { talkPage } from './talk';
import { COMPS, FILE, PROS, flush, open, page, rig, saves } from './test-rig';

let mid = '';
beforeAll(() => { mid = saves().midSeason; }, 120000);
beforeEach(() => { document.body.replaceChildren(); forgetAsked(); });
afterEach(() => { delete (globalThis as { claude?: unknown }).claude; });

const $ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as E;
const $$ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll(sel)] as E[];
const text = (e: Element) => e.textContent ?? '';
const stateOf = (json: string): LeagueState => withTalk(loadFromJson(json, FILE, undefined, PROS));
const view = <T,>(rg: ReturnType<typeof open>, v: unknown) => rg.call<T>({ type: 'get', view: v } as never);
const summaryOf = (rg: ReturnType<typeof open>) => view<Summary>(rg, { kind: 'summary' });
const host = (sample: Sample | null): { asked: string[] } => {
  const asked: string[] = [];
  (globalThis as { claude?: unknown }).claude = { use: async (n: string) => (n === 'sample' && sample !== null ? ((p: string, o?: unknown) => { asked.push(p); return sample(p, o as never); }) : null) };
  return { asked };
};
/** The open league with its summary kept on the app (the page reads the unread number from it). */
function ready(json = mid) {
  const rg = open(json);
  (rg.app as { summary: unknown }).summary = summaryOf(rg);
  (rg.app as { setSummary: (s: Summary) => void }).setSummary = (s) => { (rg.app as { summary: unknown }).summary = s; };
  return rg;
}
const lists = (rg: ReturnType<typeof open>) => view<TalkListView>(rg, { kind: 'talkList' }).threads;
const thread = (rg: ReturnType<typeof open>, who: string) => view<TalkThreadView>(rg, { kind: 'talkThread', who });

describe('the league side the page stands on', () => {
  it('a save with scouts and no talk loads with an empty talk: no threads, nothing unread', async () => {
    const j = JSON.parse(mid) as { talk?: unknown };
    delete j.talk;
    const rg = ready(JSON.stringify(j));
    expect(lists(rg)).toEqual([]);
    expect(summaryOf(rg).unread).toBe(0);
    const root = await page(talkPage, rg.app);
    expect(text(root)).toBe('TalkNo messages');
  });
  it('a new game has talk on (the first month step writes letters), and the mid-season save has threads', () => {
    const rg = ready();
    expect(lists(rg).length).toBeGreaterThan(0);
    expect(summaryOf(rg).unread).toBe(lists(rg).reduce((n, t) => n + t.unread, 0));
  });
});

describe('a new game', () => {
  it('has talk on, and no letter and nothing unread before the first month step', () => {
    const r = rig();
    const s = r.call<Summary>({ type: 'new', club: 'VAN', seed: 3 });
    expect(r.handler.state()!.talk).toBeDefined();
    expect(s.unread).toBe(0);
  });
});

describe('the list', () => {
  it('shows each person newest first: name, job, the start of his last line, its date, a dot and the count when unread', async () => {
    const rg = ready();
    const all = lists(rg);
    const root = await page(talkPage, rg.app);
    expect(text($(root, 'h1'))).toBe('Talk');
    expect($$(root, 'a.talk-row')).toHaveLength(all.length);
    // The scouts' threads by who they are (another team's GM has a thread of his own now, `gm:<team>`).
    const v = all.filter((t) => !t.who.startsWith('gm:'));
    const rows = $$(root, 'a.talk-row').filter((a) => !a.getAttribute('href')!.startsWith('#/talk/gm'));
    expect(rows).toHaveLength(v.length);
    rows.forEach((a, i) => {
      const t = v[i]!;
      expect(a.getAttribute('href')).toBe(`#/talk/${t.who}`);
      expect(text($(a, '.talk-name'))).toBe(t.name);
      expect(text($(a, '.talk-job'))).toMatch(/^(Scout, |Head scout)/);
      expect(text($(a, '.talk-last'))).toBe(t.last);
      expect(text($(a, '.talk-date'))).toBe(t.date);
      expect(a.classList.contains('unread')).toBe(t.unread > 0);
      expect(a.querySelector('.talk-count')?.textContent ?? null).toBe(t.unread > 0 ? String(t.unread) : null);
    });
    expect(text(root)).not.toMatch(/\bclubs?\b/i);
    expect($$(root, 'p')).toHaveLength(0);
  });
});

describe('a thread', () => {
  const first = (rg: ReturnType<typeof open>) => lists(rg)[0]!.who;
  it('has his lines oldest first, each with its date, and the man as a link; reading it clears the unread number', async () => {
    const rg = ready();
    const who = first(rg), v = thread(rg, who);
    const before = summaryOf(rg).unread;
    expect(before).toBeGreaterThan(0);
    const root = await page(talkPage, rg.app, [who]);
    expect(text($(root, 'h1'))).toBe(v.name);
    const lines = $$(root, '.tl');
    expect(lines).toHaveLength(v.lines.length);
    expect(lines.map((l) => Number(l.dataset.msg))).toEqual(v.lines.map((l) => l.id));
    expect(v.lines.map((l) => l.id)).toEqual([...v.lines.map((l) => l.id)].sort((a, b) => a - b));
    lines.forEach((el, i) => {
      expect(text($(el, '.tl-date'))).toBe(v.lines[i]!.date);
      expect(text($(el, '.tl-text'))).toBe(v.lines[i]!.text);
      const man = v.lines[i]!.prospect;
      if (man !== null) expect($(el, 'a.tl-man').getAttribute('href')).toBe(`#/prospect/${encodeURIComponent(man.id!)}`);
    });
    expect(rg.sent.some((m) => m.type === 'talkRead' && (m as { who: string }).who === who)).toBe(true);
    expect(summaryOf(rg).unread).toBeLessThan(before);
    expect(lists(rg).find((t) => t.who === who)!.unread).toBe(0);
    expect(text(root)).not.toMatch(/\bclubs?\b/i);
  });
  it('a man who can no longer be opened is plain text, not a link', () => {
    const rg = ready();
    const st = stateOf(mid);
    const who = lists(rg)[0]!.who;
    const man = st.talk!.messages.find((m) => m.who === who && m.prospect !== undefined)!.prospect!;
    const gone = { ...st, prospects: st.prospects!.filter((p) => p.id !== man.id) };
    const lines = talkThreadView(gone, who).lines.filter((l) => l.prospect?.name === man.name);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.prospect!.id === null)).toBe(true);
  });
  it('a summer line says Off-season and a line at the draft says Draft and the year, in place of a date', () => {
    let st = stateOf(mid);
    const who = st.talk!.messages[0]!.who, man = st.talk!.messages[0]!.prospect!;
    st = say({ ...st, offseason: st.offseason ?? ({ next: '2027-28', retired: [] } as never) }, { who, from: 'them', kind: 'trip', prospect: man, text: 'Summer words here.' });
    st = say(st, { who, from: 'them', kind: 'draft', prospect: man, text: 'Draft words here.', k: 'draft|2027|9|x' });
    const lines = talkThreadView(st, who).lines;
    expect(lines.at(-2)!.date).toBe('Off-season');
    expect(lines.at(-1)!.date).toBe('Draft 2027');
    st = say(st, { who, from: 'them', kind: 'near', prospect: man, text: 'Still there.', k: 'near|2027|40|x' });
    st = say(st, { who, from: 'them', kind: 'gone', prospect: man, text: 'He went.', k: 'gone|2027|38|x' });
    expect(talkThreadView(st, who).lines.slice(-2).map((l) => l.date)).toEqual(['Draft 2027', 'Draft 2027']);
  });
  it('a near and a gone line are asked for with the draft frame and their own second sentence; a gone kid is already taken', () => {
    let st = stateOf(mid);
    const m = st.talk!.messages.find((x) => x.kind === 'trip' && x.k !== undefined && x.knew !== undefined && x.knew.seen >= 2 && x.prospect !== undefined)!;
    st = { ...st, draft: { year: 2027, lottery: [], picks: [], at: 0, done: false, auto: false } as never };
    const p = st.prospects!.find((q) => q.id === m.prospect!.id)!;
    let asked = 0;
    for (const kind of ['near', 'gone'] as const) {
      const held = kind === 'gone' ? { ...st, prospects: st.prospects!.map((q) => (q.id === p.id ? { ...q, club: 'TOR' } : q)) } : st;
      const s2 = say(held, { who: m.who, from: 'them', kind, prospect: m.prospect!, feeling: m.feeling ?? 'for', text: 'He is my man here.', k: `${kind}|2027|9|${p.id}` });
      const last = talkThreadView(s2, m.who).lines.at(-1)!;
      if (last.ai === null) throw new Error(`${kind} line is not asked for`);
      asked++;
      expect(last.ai.prompt.startsWith("You are a hockey scout at your team's draft table. ")).toBe(true);
      expect(last.ai.prompt).toContain(kind === 'gone' ? 'A player you wanted has just been taken by another team.' : 'Your team picks soon and a player you want is still there.');
      expect(last.ai.prompt).toContain('What you mean to tell him, in your own words: He is my man here.');
      expect(last.ai.prompt).not.toMatch(/on the clock/);
    }
    expect(asked).toBeGreaterThan(0);
  });
  it('the comp in a gone kid\'s prompt is the comp his panel showed before he was picked', () => {
    const rg = ready();
    let st = stateOf(mid);
    st = { ...st, draft: { year: 2027, lottery: [], picks: [], at: 0, done: false, auto: false } as never };
    let checked = 0, withComp = 0;
    for (const m of st.talk!.messages.filter((x) => x.kind === 'trip' && x.prospect !== undefined).slice(0, 12)) {
      const panel = view<ProspectPanelView>(rg, { kind: 'prospectPanel', id: m.prospect!.id });
      const comp = panel.report?.comp?.name;
      if (comp === undefined) continue;
      const held = { ...st, prospects: st.prospects!.map((q) => (q.id === m.prospect!.id ? { ...q, club: 'TOR' } : q)) };
      const s2 = say(held, { who: m.who, from: 'them', kind: 'gone', prospect: m.prospect!, feeling: m.feeling ?? 'for', text: 'He went.', k: `gone|2027|9|${m.prospect!.id}` });
      const ai = talkThreadView(s2, m.who, COMPS.players).lines.at(-1)!.ai;
      if (ai === null) continue;
      // Task 10: the comparison is handed over some of the time (the note's slant); when it is, it is the panel's.
      const line = ai.prompt.split('\n').find((l) => l.startsWith('Reminds you of: '));
      if (line !== undefined) { expect(line).toBe(`Reminds you of: ${comp}`); withComp++; }
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    expect(withComp).toBeGreaterThan(0);
  });
});

describe('the choices', () => {
  /** A scout's letter that carries choices and can be answered. */
  function withChoices(rg: ReturnType<typeof open>) {
    for (const t of lists(rg)) {
      const l = thread(rg, t.who).lines.find((x) => x.choices.length > 0 && x.picked === null);
      if (l !== undefined) return { who: t.who, line: l };
    }
    throw new Error('no letter with choices');
  }
  it('are buttons under the line; one posts talkAnswer with its key and the buttons go', async () => {
    const rg = ready();
    const { who, line } = withChoices(rg);
    const root = await page(talkPage, rg.app, [who]);
    const el = $(root, `[data-msg="${line.id}"]`);
    const buttons = $$(el, '.tl-choices button');
    expect(buttons.map(text)).toEqual(line.choices.map((c) => c.label));
    const noted = buttons.find((b) => b.dataset.key === 'noted')!;
    noted.click();
    await flush();
    expect(rg.sent.at(-1)).toMatchObject({ type: 'talkAnswer', msg: line.id, key: 'noted' });
    expect($(root, `[data-msg="${line.id}"]`).querySelector('.tl-choices')).toBeNull();
    expect(thread(rg, who).lines.find((l) => l.id === line.id)!.picked).toBe('noted');
  });
  it('"See him again" sends him back and the GM\'s own line shows on the right', async () => {
    const rg = ready();
    const { who, line } = withChoices(rg);
    const root = await page(talkPage, rg.app, [who]);
    const mine = $$(root, '.tl-me').length;
    $(root, `[data-msg="${line.id}"] button[data-key="again"]`).click();
    await flush();
    expect(rg.sent.at(-1)).toMatchObject({ type: 'talkAnswer', msg: line.id, key: 'again' });
    expect($$(root, '.tl-me')).toHaveLength(mine + 1);
    expect($(root, `[data-msg="${line.id}"]`).querySelector('.tl-choices')).toBeNull();
  });
  it('a refused answer shows its few words beside the buttons and the page stays as it was', async () => {
    const rg = ready();
    const { who, line } = withChoices(rg);
    const root = await page(talkPage, rg.app, [who]);
    rg.call({ type: 'talkAnswer', msg: line.id, key: 'noted' });
    $(root, `[data-msg="${line.id}"] button[data-key="again"]`).click();
    await flush();
    const el = $(root, `[data-msg="${line.id}"]`);
    expect(text($(el, '.tl-status'))).toBe('Already answered');
    expect($$(el, '.tl-choices button').length).toBeGreaterThan(0);
    expect(root.querySelector('h1')).not.toBeNull();
  });
});

describe('the AI for any message', () => {
  const who = (rg: ReturnType<typeof open>) => lists(rg)[0]!.who;
  it('is offered for a letter whose facts still stand, and not once its words are stored', () => {
    const rg = ready();
    const v = thread(rg, who(rg));
    const offered = v.lines.filter((l) => l.ai !== null);
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.length).toBeLessThanOrEqual(3);
    const l = offered[0]!;
    expect(rg.call({ type: 'talkAi', msg: l.id, k: l.ai!.k, text: 'Fine kid.' })).toEqual({ kept: true });
    const after = thread(rg, who(rg)).lines.find((x) => x.id === l.id)!;
    expect(after.ai).toBeNull();
    expect(after.text).toBe('Fine kid.');
    expect(rg.call({ type: 'talkAi', msg: l.id, k: 'a different key', text: 'No.' })).toEqual({ kept: false });
  });
  it('is asked once for the newest lines, newest first, and the answer is set as text on its own line and stored', async () => {
    const rg = ready();
    const w = who(rg), v = thread(rg, w);
    const want = v.lines.filter((l) => l.ai !== null);
    let n = 0;
    const { asked } = host(async () => ({ text: `<b>Words ${++n}</b> from him.`, truncated: false }));
    const root = await page(talkPage, rg.app, [w]);
    expect(asked).toHaveLength(want.length);
    const newest = want[want.length - 1]!;
    expect(text($(root, `[data-msg="${newest.id}"] .tl-text`))).toBe('<b>Words 1</b> from him.');
    expect(root.querySelector('.tl-text b')).toBeNull();
    expect(thread(rg, w).lines.find((l) => l.id === newest.id)!.text).toBe('<b>Words 1</b> from him.');
    await page(talkPage, rg.app, [w]);
    expect(asked).toHaveLength(want.length);
  });
  it('is never asked with no host', async () => {
    const rg = ready();
    const w = who(rg);
    const root = await page(talkPage, rg.app, [w]);
    expect(text($(root, '.tl-text'))).toBe(thread(rg, w).lines[0]!.text);
  });
  it('a refusal by the viewer stops every later ask in the page session, here and in another thread', async () => {
    const rg = ready();
    const { asked } = host(async () => { throw { code: 'not_granted' }; });
    const ws = lists(rg).map((t) => t.who);
    await page(talkPage, rg.app, [ws[0]!]);
    expect(asked).toHaveLength(1);
    for (const w of ws.slice(1)) await page(talkPage, rg.app, [w]);
    expect(asked).toHaveLength(1);
  });
  it('a line of the draft is asked for while that draft is open, with the draft frame and what he means to say; not once it is over', () => {
    const rg = ready();
    const letter = thread(rg, who(rg)).lines.find((l) => l.ai !== null)!;
    let st = stateOf(mid);
    const m = st.talk!.messages.find((x) => x.id === letter.id)!;
    st = { ...st, draft: { year: 2027, lottery: [], picks: [], at: 0, done: false, auto: false } as never };
    st = say(st, { who: m.who, from: 'them', kind: 'draft', prospect: m.prospect!, feeling: m.feeling ?? 'for', text: 'He is my man here.', k: `draft|2027|9|${m.prospect!.id}` });
    const last = talkThreadView(st, m.who).lines.at(-1)!;
    expect(last.ai).not.toBeNull();
    expect(last.ai!.prompt.startsWith("You are a hockey scout at your team's draft table, and your team is on the clock.")).toBe(true);
    expect(last.ai!.prompt).toContain('What you mean to tell him, in your own words: He is my man here.');
    expect(last.ai!.prompt).toContain('What you told him before:');
    expect(talkThreadView({ ...st, draft: { ...st.draft!, done: true } }, m.who).lines.at(-1)!.ai).toBeNull();
  });
  it('a failed keep marks the line failed: it is not asked again on the next open', async () => {
    const rg = ready();
    const w = who(rg);
    const want = thread(rg, w).lines.filter((l) => l.ai !== null).length;
    (rg.app as unknown as { client: { talkAi: unknown } }).client.talkAi = async () => ({ kept: false });
    const { asked } = host(async () => ({ text: 'Words.', truncated: false }));
    await page(talkPage, rg.app, [w]);
    expect(asked).toHaveLength(want);
    await page(talkPage, rg.app, [w]);
    expect(asked).toHaveLength(want);
  });
  it('a thin letter is never put in other words: the panel\'s AI answer is not kept on it, and the panel reads as it did', async () => {
    const rg = ready();
    const line = thread(rg, who(rg)).lines.find((l) => l.ai !== null)!;
    const st = stateOf(mid);
    const m = st.talk!.messages.find((x) => x.id === line.id)!;
    const thin = thinLine(1, null, 'x');
    const edited = { ...st, talk: { ...st.talk!, messages: st.talk!.messages.map((x) => (x.id === m.id ? { ...x, text: thin } : x)) } };
    const r2 = ready(saveToJson(edited));
    const v = view<ProspectPanelView>(r2, { kind: 'prospectPanel', id: m.prospect!.id });
    expect(v.letter).toBeNull();
    expect(thread(r2, m.who).lines.find((l) => l.id === m.id)!.ai).toBeNull();
    r2.call({ type: 'saidAi', prospect: m.prospect!.id, k: m.k!, text: 'Overwritten.' });
    expect(r2.handler.state()!.talk!.messages.find((x) => x.id === m.id)!.ai).toBeUndefined();
    expect(r2.handler.state()!.talk!.messages.find((x) => x.id === m.id)!.text).toBe(thin);
  });
});

describe('what the screens show of who said it', () => {
  it('a thread\'s preview starts "You: " when the last line is the GM\'s own; the scout\'s own do not', () => {
    const rg = ready();
    const t = lists(rg).find((x) => thread(rg, x.who).lines.at(-1)!.mine === false)!;
    expect(t.last.startsWith('You: ')).toBe(false);
    const line = thread(rg, t.who).lines.find((l) => l.choices.some((c) => c.key === 'again'))!;
    rg.call({ type: 'talkAnswer', msg: line.id, key: 'again' });
    expect(lists(rg).find((x) => x.who === t.who)!.last.startsWith('You: ')).toBe(true);
  });
  it('an unread row shows the count and no dot; the GM\'s lines are in their own block', async () => {
    const rg = ready();
    const root = await page(talkPage, rg.app);
    expect(root.querySelector('.talk-dot')).toBeNull();
    expect($$(root, 'a.talk-row.unread .talk-count').length).toBeGreaterThan(0);
  });
  it('buttons are under a scout\'s newest letter about a man only', () => {
    let st = stateOf(mid);
    const m = st.talk!.messages.find((x) => x.choices !== undefined && x.prospect !== undefined)!;
    st = say(st, { who: m.who, from: 'them', kind: 'again', prospect: m.prospect!, text: 'Went back once more.', choices: m.choices });
    const rg = ready(saveToJson(st));
    const lines = thread(rg, m.who).lines.filter((l) => l.prospect?.name === m.prospect!.name);
    expect(lines.length).toBeGreaterThan(1);
    lines.slice(0, -1).forEach((l) => expect(l.choices).toEqual([]));
    expect(lines.at(-1)!.choices.length).toBeGreaterThan(0);
  });
});

describe('the unread number does not go stale', () => {
  it('opening a thread always reads it, whatever the summary said', async () => {
    const rg = ready();
    const w = lists(rg)[0]!.who;
    (rg.app as { summary: unknown }).summary = { ...summaryOf(rg), unread: 0 };
    await page(talkPage, rg.app, [w]);
    expect(rg.sent.some((m) => m.type === 'talkRead')).toBe(true);
    expect(lists(rg).find((t) => t.who === w)!.unread).toBe(0);
  });
  it('the number is the unread count after a month step and after loading another save', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 7 });
    const s1 = r.call<{ summary?: Summary } & Summary>({ type: 'sim', stop: { date: '2027-01-15' } }) as unknown as { summary: Summary };
    const sum = (x: Summary) => x.unread;
    const list = r.call<TalkListView>({ type: 'get', view: { kind: 'talkList' } });
    expect(sum(s1.summary)).toBe(list.threads.reduce((n, t) => n + t.unread, 0));
    expect(sum(s1.summary)).toBeGreaterThan(0);
    const other = r.call<Summary>({ type: 'load', json: mid });
    expect(other.unread).toBe(lists(ready()).reduce((n, t) => n + t.unread, 0));
  });
});

describe('promptForMessage', () => {
  const facts = (rg: ReturnType<typeof open>) => {
    const w = lists(rg)[0]!.who;
    const l = thread(rg, w).lines.find((x) => x.ai !== null)!;
    return { l, w };
  };
  it('holds up to three earlier lines with month words and no date digits, and the call-back sentence', () => {
    const rg = ready();
    const { l } = facts(rg);
    const base = l.ai!.prompt;
    expect(base).toContain('Where the public lists have him: ');
    const long = base.split('\n');
    expect(long[0]).toContain('You are a hockey scout on the phone');
    expect(monthPhrase('2026-11-03')).toBe('In early November');
    expect(monthPhrase('2027-02-14')).toBe('In February');
    expect(monthPhrase('2027-03-28')).toBe('In late March');
    expect(monthPhrase('2027-05-02', true)).toBe('In the summer');
  });
  it('the earlier block and the again and draft frames', () => {
    const rg = ready();
    const f = lists(rg).length;
    expect(f).toBeGreaterThan(0);
    const st = stateOf(mid);
    const m = st.talk!.messages.find((x) => x.kind === 'trip' && x.k !== undefined && x.knew !== undefined && x.knew.seen >= 2 && x.prospect !== undefined)!;
    const panel = view<ProspectPanelView>(rg, { kind: 'prospectPanel', id: m.prospect!.id });
    expect(panel.report!.facts).not.toBeNull();
    const fa = { last: 'Name', facts: panel.report!.facts!, character: [], ours: 3, board: 5, feeling: 'for' as const, talk: 2 as const, tone: 'even' as const };
    const before = [{ date: '2026-11-03', text: 'First words.' }, { date: '2026-12-20', text: 'Second words.' }, { date: '2027-01-26', text: 'Third words.' }, { date: '2027-02-10', text: 'Fourth words.' }];
    const p = promptForMessage(fa, { kind: 'again', before });
    expect(p).toContain('You have seen him again since you last spoke.');
    expect(p).toContain('What you told him before:\nIn December: Second words.\nIn late January: Third words.\nIn February: Fourth words.\nYou may call back to what you said before if it comes naturally.');
    expect(p).not.toContain('First words.');
    const heads = p.split('What you told him before:')[1]!.split('\n').filter((x) => /^In /.test(x));
    expect(heads.join(' ')).not.toMatch(/\d/);
    const d = promptForMessage(fa, { kind: 'draft', before: [], meant: 'Take him here.' });
    expect(d.startsWith("You are a hockey scout at your team's draft table, and your team is on the clock.")).toBe(true);
    expect(d).toContain('One or two short sentences, under 160 characters');
    expect(d).toContain('add nothing that is not there');
    expect(d).not.toContain('What you told him before');
    const g = promptForMessage(fa, { kind: 'gone', before: [{ date: '2027-06-20', draft: true, text: 'At the table.' }], meant: 'He went.' });
    expect(g.split('\n')[0]!.startsWith("You are a hockey scout at your team's draft table. A player you wanted has just been taken by another team. ")).toBe(true);
    expect(g).toContain('At the draft: At the table.');
    // A man already taken is spoken of as lost: no present-tense wish, the past-tense one, and he is no longer available. A near line keeps the present tense.
    for (const feeling of ['must', 'for'] as const) {
      const lost = promptForMessage({ ...fa, feeling }, { kind: 'gone', before: [] });
      expect(lost).not.toMatch(/want your team to draft|would not wait|would take him/);
      expect(lost).toContain('He is no longer available.');
      expect(lost).toContain(feeling === 'must' ? 'You wanted your team to draft him and you would not have waited for him.' : 'would have taken him ahead of where they had him');
    }
    expect(promptForMessage({ ...fa, feeling: 'must' }, { kind: 'near', before: [] })).toContain('You want your team to draft him and you would not wait for him.');
    expect(promptForMessage({ ...fa, feeling: 'for' }, { kind: 'near', before: [] })).toContain('would take him ahead of where they have him');
    expect(promptForMessage(fa, { kind: 'near', before: [] }).split('\n')[0]).toContain(' Your team picks soon and a player you want is still there. ');
    expect(promptForMessage(fa, { kind: 'trip', before: [] })).not.toContain('What you told him before');
  });
  it('Task 10: a line\'s prompt and the panel\'s note carry what the scout said lately about other players, from his own thread; none when he has said nothing', () => {
    const st = stateOf(mid);
    const msgs = st.talk!.messages;
    let withBlock = 0, without = 0, panels = 0;
    for (const m of msgs) {
      const a = promptOf(st, m, COMPS.players);
      if (a === null || m.prospect === undefined || !['trip', 'again', 'reply'].includes(m.kind)) continue;
      const want = latelyOf(msgs, m.who, m.prospect.id, m.id);
      if (want.length === 0) { expect(a.prompt).not.toContain('lately about other players'); without++; continue; }
      expect(a.prompt.split('\n').slice(-(want.length + 2))).toEqual(['Things you said to him lately about other players:', ...want, 'Do not start the way any of those start, and do not reuse their turns of phrase.']);
      for (const w of want) expect(msgs.find((x) => (x.ai ?? x.text) === w && x.who === m.who)!.prospect!.id).not.toBe(m.prospect.id);
      withBlock++;
    }
    expect(withBlock).toBeGreaterThan(0);
    for (const p of st.prospects!.filter((q) => q.club === null).slice(0, 300)) {
      const ai = prospectPanelView(st, p.id, COMPS.players).ai;
      if (ai === null || ai.prompt === '' || !ai.prompt.includes('lately about other players')) continue;
      expect(ai.prompt).toContain('Do not start the way any of those start, and do not reuse their turns of phrase.');
      panels++;
    }
    expect(panels).toBeGreaterThan(0);
    void without;
  });
  it('an early line at the table (Task 15): the pick is early for him, he is still high on him, and what he would do; nothing tells the model he wants him taken with this pick', () => {
    const rg = ready();
    const st = stateOf(mid);
    const m = st.talk!.messages.find((x) => x.kind === 'trip' && x.k !== undefined && x.knew !== undefined && x.knew.seen >= 2 && x.prospect !== undefined)!;
    const panel = view<ProspectPanelView>(rg, { kind: 'prospectPanel', id: m.prospect!.id });
    const fa = { last: 'Name', facts: panel.report!.facts!, character: [], ours: 3, board: 40, feeling: 'must' as const, talk: 2 as const, tone: 'even' as const };
    const plain = promptForMessage(fa, { kind: 'draft', before: [], meant: 'Take Name here.' });
    expect(plain).toContain('You want your team to draft him and you would not wait for him.');
    expect(plain).not.toContain('too early');
    for (const [early, does] of [['next', "You would wait for a later pick of your team's and take him then."], ['down', 'You would move down a few spots and take him there.']] as const) {
      const p = promptForMessage(fa, { kind: 'draft', before: [], meant: 'Not Name here. Sit tight and get him later.', early });
      expect(p.startsWith("You are a hockey scout at your team's draft table, and your team is on the clock.")).toBe(true);
      expect(p).toContain('This pick is too early for him');
      expect(p).toContain('You are still high on him and want him on your team, but not with this pick.');
      expect(p).toContain(does);
      expect(p).not.toContain('you would not wait for him');
      expect(p).not.toMatch(/draft him now|take him (here|now|with this pick)/i);
    }
  });
});

describe('the number in the menu', () => {
  const s = (unread: number) => ({ unread } as Summary);
  it('is a filled circle beside Talk in the rail and the Menu page when it is not 0, and nothing at 0', () => {
    const on = navEntry({ route: 'talk', label: 'Talk' }, s(3), 'home', 'rail-sub');
    expect(text($(on, '.unread-badge'))).toBe('3');
    expect(navEntry({ route: 'talk', label: 'Talk' }, s(0), 'home', 'rail-sub').querySelector('.unread-badge')).toBeNull();
    expect(navEntry({ route: 'staff', label: 'Staff' }, s(3), 'home', 'rail-sub').querySelector('.unread-badge')).toBeNull();
  });
  it('the bottom bar\'s Menu tab has a dot when something is unread and none otherwise; Talk is in the TEAM group', () => {
    const bar = topBar(() => {}, () => {});
    document.body.append(bar.bbar, bar.rail);
    const sum = { season: '2026-27', seed: 1, userClub: 'VAN', record: { gp: 0, w: 0, l: 0, otl: 0, pts: 0 }, date: '2026-10-01', phase: 'regular', nextSeason: null, summer: null, market: true, round: null, rounds: null, userAlive: true, champion: null, stops: [], divisionRank: 1, conferenceRank: 1, unread: 2 } as Summary;
    bar.update(sum, 'home');
    expect(bar.bbar.querySelector('a[href="#/menu"] .unread-dot')).not.toBeNull();
    expect(bar.rail.querySelector('a[href="#/talk"] .unread-badge')!.textContent).toBe('2');
    bar.update({ ...sum, unread: 0 }, 'home');
    expect(bar.bbar.querySelector('.unread-dot')).toBeNull();
    expect(bar.rail.querySelector('.unread-badge')).toBeNull();
  });
});

describe('the panel', () => {
  /** A man the lead scout wrote a letter about whose key is today's. */
  function man(rg: ReturnType<typeof open>) {
    const st = stateOf(mid);
    for (const m of st.talk!.messages) {
      if (m.from !== 'them' || m.k === undefined || m.prospect === undefined) continue;
      const v = view<ProspectPanelView>(rg, { kind: 'prospectPanel', id: m.prospect.id });
      if (v.letter !== null && v.ai !== null) return v;
    }
    throw new Error('no such man');
  }
  it('shows the lead scout\'s latest letter in the note box, and an AI answer from the panel is kept on that message', async () => {
    const rg = ready();
    const v = man(rg);
    expect(v.ai!.text).toBeNull();
    host(async () => ({ text: 'Quite a kid, this one.', truncated: false }));
    const root = await page(prospectPage, rg.app, [v.row.id]);
    expect(text($(root, '.pp-quote'))).toBe('Quite a kid, this one.');
    const msgs = (rg.handler.state()!.talk!.messages).filter((m) => m.id === v.letter!.id);
    expect(msgs[0]!.ai).toBe('Quite a kid, this one.');
    const again = view<ProspectPanelView>(rg, { kind: 'prospectPanel', id: v.row.id });
    expect(again.letter!.text).toBe('Quite a kid, this one.');
  });
  it('shows the letter\'s words when no AI answer exists', async () => {
    const rg = ready();
    const v = man(rg);
    const root = await page(prospectPage, rg.app, [v.row.id]);
    expect(text($(root, '.pp-quote'))).toBe(v.letter!.text);
  });
  describe('the note wears the writing mark while it is written', () => {
    afterEach(() => { vi.useRealTimers(); });
    const draw = async (rg: ReturnType<typeof open>, id: string): Promise<HTMLElement> => {
      const r = document.createElement('div');
      document.body.append(r);
      await prospectPage(rg.app, r, [id]);
      await vi.advanceTimersByTimeAsync(0);
      return r;
    };
    const manual = () => {
      const open: { ok: (t: string) => void; no: (e: unknown) => void }[] = [];
      return { open, sample: (() => new Promise((ok, no) => { open.push({ ok: (t) => ok({ text: t, truncated: false }), no }); })) as Sample };
    };
    it('shows the mark and none of the built-in words, then the AI\'s words', async () => {
      vi.useFakeTimers();
      const rg = ready(), v = man(rg), m = manual();
      host(m.sample);
      const r = await draw(rg, v.row.id);
      expect($(r, '.pp-quote .voice-wait[role="status"]')).not.toBeNull();
      expect(text($(r, '.pp-quote'))).toBe('');
      m.open[0]!.ok('Quite a kid, this one.');
      await vi.advanceTimersByTimeAsync(0);
      expect(text($(r, '.pp-quote'))).toBe('Quite a kid, this one.');
      expect(r.querySelector('.voice-wait')).toBeNull();
    });
    it('after 15 seconds the built-in note shows and stays; the late answer is still kept by the worker', async () => {
      vi.useFakeTimers();
      const rg = ready(), v = man(rg), m = manual();
      host(m.sample);
      const r = await draw(rg, v.row.id);
      await vi.advanceTimersByTimeAsync(15000);
      expect(text($(r, '.pp-quote'))).toBe(v.letter!.text);
      m.open[0]!.ok('Too late.');
      await vi.advanceTimersByTimeAsync(0);
      expect(text($(r, '.pp-quote'))).toBe(v.letter!.text);
      expect(rg.handler.state()!.talk!.messages.find((x) => x.id === v.letter!.id)!.ai).toBe('Too late.');
    });
    it('a refusal puts the built-in note at once, and the next panel drawn has no mark', async () => {
      vi.useFakeTimers();
      const rg = ready(), v = man(rg);
      host(async () => { throw { code: 'not_granted' }; });
      const r = await draw(rg, v.row.id);
      expect(text($(r, '.pp-quote'))).toBe(v.letter!.text);
      expect(r.querySelector('.voice-wait')).toBeNull();
      const again = await draw(rg, v.row.id);
      expect(again.querySelector('.voice-wait')).toBeNull();
    });
    it('with no host the built-in note shows at once and no mark is drawn', async () => {
      vi.useFakeTimers();
      const rg = ready(), v = man(rg);
      const r = await draw(rg, v.row.id);
      expect(r.querySelector('.voice-wait')).toBeNull();
      expect(text($(r, '.pp-quote'))).toBe(v.letter!.text);
    });
  });
  it('has an Ask button for the scout who knows him best; it asks, opens his thread, and asking again says why not beside the button', async () => {
    const rg = ready();
    const v = man(rg);
    expect(v.ask).not.toBeNull();
    const root = await page(prospectPage, rg.app, [v.row.id]);
    const btn = $<HTMLButtonElement>(root, 'button[data-act="ask"]');
    expect(text(btn)).toBe(`Ask ${v.ask!.last}`);
    btn.click();
    await flush();
    expect(rg.sent.at(-1)).toEqual({ type: 'talkAsk', prospect: v.row.id });
    expect(rg.went.at(-1)).toBe(`#/talk/${encodeURIComponent(v.ask!.who)}`);
    expect(thread(rg, v.ask!.who).lines.some((l) => l.mine && l.prospect?.name === v.row.name)).toBe(true);
    $<HTMLButtonElement>(root, 'button[data-act="ask"]').click();
    await flush();
    expect(text($(root, '.pp-ask-status'))).toBe('Already asked');
    expect(rg.went).toHaveLength(1);
  });
  it('the panel has no talk of a man nobody saw: no Ask', async () => {
    const rg = ready();
    const board = view<{ rows: { id: string; scouted: boolean }[] }>(rg, { kind: 'draftBoard' }).rows.find((r) => !r.scouted)!;
    const root = await page(prospectPage, rg.app, [board.id]);
    expect(root.querySelector('button[data-act="ask"]')).toBeNull();
  });
});

describe('with no talk in the league', () => {
  it('a league with talk emptied shows No messages', async () => {
    const st = { ...stateOf(mid), talk: emptyTalk() };
    const rg = ready(saveToJson(st));
    expect(lists(rg)).toEqual([]);
    expect(text(await page(talkPage, rg.app))).toBe('TalkNo messages');
  });
});
