/** The final fix wave on the page: no dead "See him again", the GM's "Noted." in the thread and the list, the panel shows the letter's own words, a call keeps his words, the gem on the Staff page, the kid's name as a whole word. jsdom, the real worker. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadFromJson, saveToJson, say, withTalk, type LeagueState } from '@hockey/league';
import type { ProspectPanelView, StaffPageView, Summary, TalkListView, TalkThreadView } from '../protocol';
import { talkListView, talkThreadView } from '../views-talk';
import { prospectPanelView } from '../views-prospects';
import { putWords } from './draft';
import { h } from './dom';
import { staffPage } from './staff';
import { talkPage } from './inbox';
import { FILE, PROS, flush, open, page, saves } from './test-rig';

let mid = '';
beforeAll(() => { mid = saves().midSeason; }, 120000);
beforeEach(() => { document.body.replaceChildren(); });

const $ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as E;
const $$ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll(sel)] as E[];
const text = (e: Element) => e.textContent ?? '';
const stateOf = (json: string): LeagueState => withTalk(loadFromJson(json, FILE, undefined, PROS));
const view = <T,>(rg: ReturnType<typeof open>, v: unknown) => rg.call<T>({ type: 'get', view: v } as never);
function ready(json = mid) {
  const rg = open(json);
  (rg.app as { summary: unknown }).summary = view<Summary>(rg, { kind: 'summary' });
  (rg.app as { setSummary: (s: Summary) => void }).setSummary = (s) => { (rg.app as { summary: unknown }).summary = s; };
  return rg;
}
/** A scout's letter still open with both choices. */
const openLetter = (st: LeagueState) => st.talk!.messages.find((m) => m.from === 'them' && m.picked === undefined && m.choices?.some((c) => c.key === 'again') && st.prospects!.some((p) => p.id === m.prospect?.id && p.club === null))!;
/** The day (from the season's start) of the first of a month. */
const dayOf = (st: LeagueState, date: string): number => Math.round((Date.parse(date) - Date.parse(st.start)) / 86400000);

describe('no dead "See him again" (item 1)', () => {
  it('with no month step left this season a letter shows only Noted; once the man is drafted, none', () => {
    const st = stateOf(mid), m = openLetter(st);
    const line = (s: LeagueState) => talkThreadView(s, m.who).lines.find((l) => l.id === m.id)!;
    expect(line(st).choices.map((c) => c.key)).toEqual(['again', 'noted']);
    const april = { ...st, trend: { ...st.trend!, day: dayOf(st, '2027-04-01') } };
    expect(line(april).choices.map((c) => c.key)).toEqual(['noted']);
    const drafted = { ...st, prospects: st.prospects!.map((p) => (p.id === m.prospect!.id ? { ...p, club: 'OTT' } : p)) };
    expect(line(drafted).choices).toEqual([]);
  });

  it('a plain answer or a draft line about the same man leaves the letter\'s buttons; a newer letter with choices takes them', () => {
    let st = stateOf(mid);
    const m = openLetter(st);
    st = say(st, { who: m.who, from: 'them', kind: 'reply', prospect: m.prospect!, text: 'Still like him. Skates well and competes.' });
    st = say(st, { who: m.who, from: 'them', kind: 'draft', prospect: m.prospect!, text: 'He is still there.', k: 'draft|2027|5|x' });
    expect(talkThreadView(st, m.who).lines.find((l) => l.id === m.id)!.choices.length).toBe(2);
    st = say(st, { who: m.who, from: 'them', kind: 'again', prospect: m.prospect!, text: 'Went back once more. Same kid.', choices: m.choices });
    expect(talkThreadView(st, m.who).lines.find((l) => l.id === m.id)!.choices).toEqual([]);
  });

  it('when the season has moved past its last month step, "See him again" on a letter still on the screen shows "Too late to go back" beside the button', async () => {
    const rg = ready();
    const st = rg.handler.state()!, m = openLetter(st);
    const root = await page(talkPage, rg.app, [m.who]);
    const j = JSON.parse(saveToJson(st)) as LeagueState;
    j.trend = { ...j.trend!, day: dayOf(st, '2027-04-01') };
    rg.call({ type: 'load', json: JSON.stringify(j) });
    $(root, `[data-msg="${m.id}"] button[data-key="again"]`).click();
    await flush();
    expect(text($(root, `[data-msg="${m.id}"] .tl-status`))).toBe('Too late to go back');
    expect(root.querySelector('h1')).not.toBeNull();
    expect(rg.handler.state()!.talk!.messages.find((x) => x.id === m.id)!.picked).toBeUndefined();
  });
});

describe('"Noted" shows (item 9)', () => {
  it('a noted letter has the GM\'s "Noted." under it on his side, and the list says "You: Noted." when it is the last line', async () => {
    const rg = ready();
    const m = openLetter(rg.handler.state()!);
    const root = await page(talkPage, rg.app, [m.who]);
    $(root, `[data-msg="${m.id}"] button[data-key="noted"]`).click();
    await flush();
    const lines = $$(root, '.tl');
    const at = lines.findIndex((l) => l.getAttribute('data-msg') === String(m.id));
    expect(lines[at + 1]!.classList.contains('tl-me')).toBe(true);
    expect(text($(lines[at + 1]!, '.tl-text'))).toBe('Noted.');
    // An old save's answered letter shows it too: it is drawn from the answer.
    const st = rg.handler.state()!;
    const v = talkThreadView(st, m.who).lines;
    expect(v.filter((l) => l.mine && l.text === 'Noted.')).toHaveLength(st.talk!.messages.filter((x) => x.who === m.who && x.picked === 'noted').length);
    const last = { ...st, talk: { ...st.talk!, messages: [...st.talk!.messages.filter((x) => x.id !== m.id), st.talk!.messages.find((x) => x.id === m.id)!] } };
    expect(talkListView(last).threads.find((t) => t.who === m.who)!.last).toBe('You: Noted.');
    expect(view<TalkListView>(rg, { kind: 'talkList' }).threads.every((t) => !t.last.startsWith('You: You:'))).toBe(true);
  });
});

describe('the panel never shows an old note\'s AI over a letter (item 10)', () => {
  it('a letter with no AI words of its own shows its own words, not the panel note\'s older ones', () => {
    const st = stateOf(mid);
    for (const m of st.talk!.messages) {
      if (m.from !== 'them' || m.kind === 'chat' || m.k === undefined || m.prospect === undefined) continue;
      const v = prospectPanelView(st, m.prospect.id);
      if (v.letter === null || v.ai === null) continue;
      const old = { ...st, voice: { ...st.voice, said: { ...st.voice?.said, [m.prospect.id]: { k: v.ai.k, text: 'Old words from the panel.' } } } };
      const w = prospectPanelView(old, m.prospect.id);
      expect(w.ai!.text).toBeNull();
      expect(w.letter!.text).toBe(v.letter.text);
      return;
    }
    throw new Error('no letter of today\'s key');
  });
});

describe('the Staff page (items 11, 13)', () => {
  it('a call shows his words under it as text; a call kept before calls kept words shows none', async () => {
    const j = JSON.parse(mid) as { scouts: { id: string }[]; talk: { calls: unknown[] } };
    const scout = j.scouts[0]!.id;
    const call = (name: string, said?: string) => ({ scout, prospect: `gone-${name}`, name, feeling: 'for', date: '2026-03-01', pick: { year: 2026, round: 1, overall: 9, team: 'TOR' }, ...(said === undefined ? {} : { said }) });
    j.talk.calls = [call('Old Call'), call('New Call', 'The hands on this kid. <b>I</b> would take him.')];
    const rg = ready(JSON.stringify(j));
    const v = view<StaffPageView>(rg, { kind: 'staff' });
    expect(v.scouts[0]!.calls.map((c) => c.said)).toEqual(['The hands on this kid. <b>I</b> would take him.', undefined]);
    const root = await page(staffPage, rg.app);
    $(root, `tr[data-scout="${scout}"] button.call-open`).click();
    await flush();
    const [fresh, old] = $$(root, `tr.staff-calls[data-calls="${scout}"] .call`) as [HTMLElement, HTMLElement];
    expect(text($(fresh, '.call-said'))).toBe('The hands on this kid. <b>I</b> would take him.');
    expect(fresh.querySelector('b')).toBeNull();
    expect(old.querySelector('.call-said')).toBeNull();
  });

  it('the season\'s count of men the staff likes far above the lists has the drawn stone beside it, labelled "Liked", never the word gem', async () => {
    const rg = ready();
    const root = await page(staffPage, rg.app);
    const fig = $(root, '.staff-nums .pp-num.gems');
    expect(text($(fig, 'b'))).toBe(String(view<StaffPageView>(rg, { kind: 'staff' }).season.gems));
    const mark = $(fig, 'svg.mark-gem');
    expect(mark.getAttribute('aria-label')).toBe('Liked');
    expect(mark.querySelector('title')).toBeNull();
    expect(text($(root, '.staff-nums'))).not.toMatch(/gem/i);
  });
});

describe('the draft band links the kid\'s name only as a whole word (item 15)', () => {
  const box = () => { const el = h('div', { class: 'voice' }, h('span', { class: 'voice-text' })); document.body.append(el); return el; };
  it('"Lind" is not linked inside "Lindgren"; it is linked where it stands as a word, and a full name is linked whole', () => {
    const v = { prospect: { id: 'p1', name: 'Oskar Lind' } };
    let el = box();
    putWords($(el, '.voice-text'), 'Lindgren is gone. Take Lind.', v, () => {});
    expect(text($(el, 'a.voice-man'))).toBe('Lind');
    expect(text($(el, '.voice-text'))).toBe('Lindgren is gone. Take Lind.');
    expect($(el, '.voice-text').firstChild!.textContent).toBe('Lindgren is gone. Take ');
    el = box();
    putWords($(el, '.voice-text'), 'Lindgren is the one.', v, () => {});
    expect($(el, '.voice-text a')).toBeNull();
    expect(text($(el, '.voice-man-line a.voice-man'))).toBe('Oskar Lind');
    el = box();
    putWords($(el, '.voice-text'), "Oskar Lind's still there.", v, () => {});
    expect(text($(el, '.voice-text a.voice-man'))).toBe('Oskar Lind');
  });
});
