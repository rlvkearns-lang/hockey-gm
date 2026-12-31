/** The scouts at the draft table, worker side: the voices for the pick now on the clock, when the worker has them speak, and what counts as read. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { DraftReply, Summary, TalkThreadView } from './protocol';
import { rig, saves, withEdgeMan } from './ui/test-rig';
import { draftDayView as draftDayViewOf } from './views-draft';
import { promptOf } from './views-talk';
import { publicRank, aroundPick, keepAi } from '@hockey/league';
import { offseasonView } from './views-growth';

let closed = '';
beforeAll(() => { closed = withEdgeMan(saves().closed); }, 120000);

/** A worker on the closed season, the lottery turned over; `mine`: more of the first round's picks go to the GM's team (a pick or two in a row). */
function table(mine: number[] = [], keen = false) {
  const j = JSON.parse(closed) as { talk: { next: number; messages: Record<string, unknown>[] }; scouts: { id: string }[]; draft: { year: number; picks: { round: number; club: string; from?: string }[] }; trade: { picks: { year: number; round: number; original: string; owner: string }[] } };
  for (const i of mine) {
    // Dealt to him, in the draft and in the teams' books.
    const p = j.draft.picks[i]!, original = p.from ?? p.club;
    if (p.club === 'VAN') continue;
    if (original === 'VAN') delete p.from; else p.from = original;
    p.club = 'VAN';
    const book = j.trade.picks.find((b) => b.year === j.draft.year && b.round === p.round && b.original === original);
    if (book !== undefined) book.owner = 'VAN';
  }
  // Scouts who each want men from the top of the class: enough of them for more than one pick, and for some to be taken first.
  if (keen) {
    const probe = rig();
    probe.call({ type: 'load', json: JSON.stringify(j) });
    const st = probe.handler.state()!, date = j.talk.messages.at(-1)!.date;
    for (const [i, id] of publicRank(st, j.draft.year).slice(0, 14).entries()) {
      const name = st.prospects!.find((p) => p.id === id)!.name;
      j.talk.messages.push({ id: j.talk.next++, date, who: j.scouts[i % j.scouts.length]!.id, from: 'them', kind: 'trip', prospect: { id, name }, feeling: 'must', text: `I keep coming back to ${name}.`, off: true });
    }
  }
  const r = rig();
  r.call({ type: 'load', json: JSON.stringify(j) });
  r.call({ type: 'lotteryReveal', all: true });
  return r;
}
/** An early pick with other teams' picks between it and his own first one. */
const early = (): number => (own() === 7 ? 2 : own() === 8 || own() === 9 ? 4 : 7);
/** The overall number of the GM's first pick in the closed season's order (it moves with the season the league played), and the next pick after it. */
const own = (): number => (JSON.parse(closed) as { draft: { picks: { club: string }[] } }).draft.picks.findIndex((k) => k.club === 'VAN') + 1;
const sim = (r: ReturnType<typeof rig>, until: 'mine' | 'end' | 'next') => r.call<DraftReply>({ type: 'draftSim', until });
const say = (d: DraftReply) => d.board.day!.voices.map((v) => `${v.name}: ${v.text}`);
const unread = (r: ReturnType<typeof rig>) => r.call<Summary>({ type: 'get', view: { kind: 'summary' } }).unread;
const keysDeep = (x: unknown, out = new Set<string>()): Set<string> => {
  if (Array.isArray(x)) x.forEach((e) => keysDeep(e, out));
  else if (x !== null && typeof x === 'object') for (const [k, v] of Object.entries(x)) { out.add(k); keysDeep(v, out); }
  return out;
};

describe('the men around the pick in a line\'s prompt (Task 17)', () => {
  const VIEW = { must: 'you want him', for: 'you like him', fine: 'no strong view', against: 'you would not take him', bust: 'you think he is a bust' } as const;
  /** The lines under a heading of a prompt, to the next heading. */
  const under = (p: string, heading: string): string[] => {
    const lines = p.split('\n'), i = lines.indexOf(heading);
    if (i < 0) return [];
    const out: string[] = [];
    for (const l of lines.slice(i + 1)) { if (l.endsWith(':') || l.startsWith('What you told him before') || l.startsWith('Things you said')) break; out.push(l); }
    return out;
  };
  it('a draft line and a gone line hand the AI the men around our pick, from the league, and this scout\'s view of the ones he wrote about', () => {
    const r = table([], true);
    let d = sim(r, 'mine');
    // On to a pick of his by which another team has taken a man his scouts wanted.
    while (!d.board.day!.done && !(r.handler.state()!.talk!.messages.some((m) => m.kind === 'gone') && d.board.day!.voices.some((v) => v.ai !== null))) { r.call({ type: 'draftStaffPick' }); d = sim(r, 'mine'); }
    const st = r.handler.state()!;
    const asked = [...d.board.day!.voices.filter((v) => v.ai !== null).map((v) => st.talk!.messages.find((x) => x.id === v.id)!),
      ...st.talk!.messages.filter((m) => m.kind === 'gone')];
    expect(asked.some((m) => m.kind === 'draft')).toBe(true);
    expect(asked.some((m) => m.kind === 'gone')).toBe(true);
    for (const m of asked) {
      const a = promptOf(st, m);
      if (a === null) continue;
      const men = aroundPick(st, m).slice(0, 5);
      expect(men.length, m.text).toBeGreaterThan(0);
      expect(men.map((x) => x.id)).not.toContain(m.prospect!.id);
      expect(under(a.prompt, 'The others around our pick:')).toEqual(men.map((x) => x.name));
      const want = men.filter((x) => x.feeling !== null).map((x) => `${x.name}: ${VIEW[x.feeling!]}`);
      expect(under(a.prompt, 'What you think of them:')).toEqual(want);
      // The instructions and the block (his own earlier words keep their dates, "In early February", and are not instructions).
      const told = [a.prompt.split('\n')[0]!, ...under(a.prompt, 'The others around our pick:'), ...under(a.prompt, 'What you think of them:')].join('\n');
      expect(told).not.toMatch(/disappoint|regret|relief|\bearly\b|wait for|move down/i);
    }
  });
  it('a line of an older save that a pick was early for his man shows its stored words and is not asked for again', () => {
    const r = table();
    const d = sim(r, 'mine');
    const st = r.handler.state()!;
    const v = d.board.day!.voices.find((x) => x.ai !== null)!;
    const m = st.talk!.messages.find((x) => x.id === v.id)!;
    const last = m.prospect!.name.split(' ').slice(1).join(' ');
    const em = { ...m, id: st.talk!.next, early: 'next' as const, feeling: 'must' as const, text: `Not ${last} here. Sit tight and get him later.`, k: `${m.k!}|early` };
    const st2 = { ...st, talk: { ...st.talk!, next: st.talk!.next + 1, messages: [...st.talk!.messages, em] } };
    expect(promptOf(st2, em)).toBeNull();
    const j = JSON.parse(r.call<string>({ type: 'get', view: { kind: 'save' } })) as { talk: { next: number; messages: unknown[] } };
    j.talk.messages.push({ ...em, id: j.talk.next });
    j.talk.next++;
    const r2 = rig();
    r2.call({ type: 'load', json: JSON.stringify(j) });
    const line = r2.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who: m.who } }).lines.find((l) => l.id === em.id)!;
    expect(line.text).toBe(em.text);
    expect(line.ai).toBeNull();
    // A kept answer is for its own key only: the early line takes no plain line's words.
    expect(keepAi(st2, em.id, m.k!, 'Take him now.')).toBe(st2);
  });
});

describe('the voices on the clock', () => {
  it('the summer page\'s view of draft day builds no band (no voices, no waiting lines, so no prompts)', () => {
    const r = table();
    const d = sim(r, 'mine');
    expect(d.board.day!.voices.length).toBeGreaterThan(0);
    const st = r.handler.state()!;
    expect(draftDayViewOf(st)!.voices.length).toBeGreaterThan(0);
    const summer = offseasonView(st).draft!;
    expect(summer.voices).toEqual([]);
    expect(summer.waiting).toEqual([]);
    expect(summer.done).toBe(false);
  });
  it('are the scouts\' words for the pick now on the clock, strongest first, each with the scout, the man and a way to ask the AI', () => {
    const r = table();
    const letters = unread(r), last = Math.max(...r.handler.state()!.talk!.messages.map((m) => m.id));
    const d = sim(r, 'mine');
    const day = d.board.day!;
    expect(day.onClock).toMatchObject({ club: 'VAN', mine: true });
    expect(day.voices.length).toBeGreaterThan(0);
    expect(day.voices.length).toBeLessThanOrEqual(2);
    for (const v of day.voices) {
      expect(v.name).toMatch(/^[A-Z][a-z]+ [A-Z]/);
      expect(v.text).not.toBe('');
      expect(v.prospect.name).not.toBe('');
      expect(v.ai?.k).toBe(`draft|${day.year}|${day.onClock!.overall}|${v.prospect.id}`);
    }
    expect(day.voices.map((v) => v.id)).toEqual([...day.voices.map((v) => v.id)].sort((a, b) => a - b));
    expect([...keysDeep(day.voices)].sort()).toEqual(['ai', 'id', 'k', 'name', 'prospect', 'prompt', 'text', 'who'].sort());
    // They are the draft messages in the scout's thread: nothing is made for the band.
    const thread = r.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who: day.voices[0]!.who } });
    expect(thread.lines.map((l) => l.id)).toContain(day.voices[0]!.id);
    // A voice made while he is on another page is unread in Talk until the band has painted it. The draft to his pick also made unread lines of
    // other kinds (a scout while another team picked: `near`, `gone`; a GM calling about a pick: `offer`); they are counted from the state, and the band's voices are the draft lines.
    const msgs = r.handler.state()!.talk!.messages;
    const voiceIds = new Set(day.voices.map((v) => v.id));
    for (const m of msgs.filter((x) => voiceIds.has(x.id))) expect(m).toMatchObject({ kind: 'draft', from: 'them' });
    expect(msgs.filter((m) => voiceIds.has(m.id) && m.read !== true)).toHaveLength(day.voices.length);
    const others = msgs.filter((m) => m.kind !== 'draft' && m.from === 'them' && m.read !== true).length;
    expect(others).toBe(letters + msgs.filter((m) => (m.kind === 'near' || m.kind === 'gone' || m.kind === 'offer') && m.id > last && m.read !== true).length);
    expect(unread(r)).toBe(others + day.voices.length);
    expect(d.summary.unread).toBe(others + day.voices.length);
    const heard = r.call<{ summary: Summary }>({ type: 'talkHeard', ids: day.voices.map((x) => x.id) });
    expect(heard.summary.unread).toBe(others);
    expect(r.call<{ summary: Summary }>({ type: 'talkHeard', ids: day.voices.map((x) => x.id) }).summary.unread).toBe(others);
    // Only a scout's draft lines can be marked this way: a letter's id is left alone.
    const letter = r.handler.state()!.talk!.messages.find((m) => m.kind !== 'draft' && m.read !== true)!;
    expect(r.call<{ summary: Summary }>({ type: 'talkHeard', ids: [letter.id] }).summary.unread).toBe(others);
  });
  it('are only for the pick on the clock: another team on the clock, the lottery not turned over and a finished draft have none', () => {
    const r = rig();
    r.call({ type: 'load', json: closed });
    expect(r.call<{ day: { voices: unknown[] } }>({ type: 'get', view: { kind: 'draftBoard' } }).day.voices).toEqual([]);
    r.call({ type: 'lotteryReveal', all: true });
    const first = r.call<{ day: { voices: unknown[]; onClock: { mine: boolean } } }>({ type: 'get', view: { kind: 'draftBoard' } }).day;
    expect(first.onClock.mine).toBe(false);
    expect(first.voices).toEqual([]);
    const mine = sim(r, 'mine');
    expect(mine.board.day!.voices.length).toBeGreaterThan(0);
    const after = r.call<DraftReply>({ type: 'draftStaffPick' });
    expect(after.board.day!.voices.every((v) => !mine.board.day!.voices.some((o) => o.id === v.id))).toBe(true);
    expect(sim(r, 'end').board.day!.voices).toEqual([]);
  });
  it('are none with auto draft on, and come when he turns it off while on the clock', () => {
    const r = table();
    r.call({ type: 'draftAuto', on: true });
    // The staff run the picks one at a time up to his: nobody speaks to him.
    for (let n = 0; n < own() - 1; n++) sim(r, 'next');
    const on = r.call<{ day: { onClock: { overall: number; mine: boolean }; voices: unknown[] } }>({ type: 'get', view: { kind: 'draftBoard' } }).day;
    expect(on.onClock).toMatchObject({ overall: own(), mine: true });
    expect(on.voices).toEqual([]);
    expect(r.handler.state()!.talk!.messages.filter((m) => m.kind === 'draft')).toHaveLength(0);
    const off = r.call<DraftReply>({ type: 'draftAuto', on: false });
    expect(off.board.day!.voices.length).toBeGreaterThan(0);
    // Said once: turning auto on and off again adds nothing.
    const n = r.handler.state()!.talk!.messages.length;
    r.call({ type: 'draftAuto', on: true });
    r.call({ type: 'draftAuto', on: false });
    expect(r.handler.state()!.talk!.messages).toHaveLength(n);
  });
  it('a pick the staff make for him (the clock ran out) leaves his scouts with a word for the next pick he holds', () => {
    const r = table([own()], true);
    const first = sim(r, 'mine');
    expect(first.board.day!.onClock!.overall).toBe(own());
    const next = r.call<DraftReply>({ type: 'draftStaffPick' });
    expect(next.board.day!.onClock).toMatchObject({ overall: own() + 1, mine: true });
    expect(next.board.day!.auto).toBe(false);
    expect(next.board.day!.voices.length).toBeGreaterThan(0);
    // The staff's own pick for him drew no voice, and none of the last pick's words are left in the band.
    const d = r.handler.state()!.draft!;
    expect(d.auto).toBe(false);
    expect(next.board.day!.voices.every((v) => !first.board.day!.voices.some((o) => o.id === v.id))).toBe(true);
    // Both pick's lines were made while he was elsewhere: still unread.
    expect(unread(r)).toBe(first.summary.unread + next.board.day!.voices.length);
  });
  it('two picks in a row he makes himself: the second has its own voices', () => {
    const r = table([own()], true);
    const first = sim(r, 'mine');
    const man = first.board.rows.find((p) => !first.board.day!.voices.some((v) => v.prospect.id === p.id))!;
    const next = r.call<DraftReply>({ type: 'draftPick', prospect: man.id });
    expect(next.board.day!.onClock).toMatchObject({ overall: own() + 1, mine: true });
    expect(next.board.day!.voices.length).toBeGreaterThan(0);
  });
  it('the AI\'s words, once kept, are the line\'s words and the line is not asked for again', () => {
    const r = table();
    const v = sim(r, 'mine').board.day!.voices[0]!;
    expect(r.call<{ kept: boolean }>({ type: 'talkAi', msg: v.id, k: v.ai!.k, text: 'He is the one I would want.' }).kept).toBe(true);
    const now = r.call<{ day: { voices: { id: number; text: string; ai: unknown }[] } }>({ type: 'get', view: { kind: 'draftBoard' } }).day.voices.find((x) => x.id === v.id)!;
    expect(now.text).toBe('He is the one I would want.');
    expect(now.ai).toBeNull();
  });
  it('a saved game on the clock comes back with the same voices and none new', () => {
    const r = table();
    const d = sim(r, 'mine');
    const json = r.call<string>({ type: 'get', view: { kind: 'save' } });
    const r2 = rig();
    r2.call({ type: 'load', json });
    const again = r2.call<{ day: { voices: { id: number; text: string }[] } }>({ type: 'get', view: { kind: 'draftBoard' } }).day.voices;
    expect(again.map((v) => [v.id, v.text])).toEqual(d.board.day!.voices.map((v) => [v.id, v.text]));
  });
  it('a load on the clock writes a missing voice once, and a second load writes none', () => {
    const r = table();
    const d = sim(r, 'mine');
    const j = JSON.parse(r.call<string>({ type: 'get', view: { kind: 'save' } })) as { talk: { messages: { kind: string }[] } };
    const n = j.talk.messages.length - d.board.day!.voices.length;
    j.talk.messages = j.talk.messages.filter((m) => m.kind !== 'draft');
    expect(j.talk.messages).toHaveLength(n);
    const r2 = rig();
    r2.call({ type: 'load', json: JSON.stringify(j) });
    const once = r2.handler.state()!.talk!.messages.length;
    expect(once).toBeGreaterThan(n);
    const again = rig();
    again.call({ type: 'load', json: r2.call<string>({ type: 'get', view: { kind: 'save' } }) });
    expect(again.handler.state()!.talk!.messages).toHaveLength(once);
    // Made on a load, he has not seen them.
    expect(again.call<Summary>({ type: 'get', view: { kind: 'summary' } }).unread).toBeGreaterThan(0);
  });
  it('says no club anywhere', () => {
    const r = table();
    expect(say(sim(r, 'mine')).join(' ')).not.toMatch(/\bclubs?\b/i);
  });
});

describe('the lines while another team is on the clock', () => {
  /** Plays the picks one at a time until the view has waiting lines (or the GM comes on the clock). */
  function waitFor(r: ReturnType<typeof rig>, max = 40) {
    for (let i = 0; i < max; i++) {
      const d = sim(r, 'next').board.day!;
      if (d.waiting.length > 0) return d;
      // His own first pick may come before the dealt one (it moves with the season the league played): made, and on.
      if (d.onClock?.mine) { if (d.at >= 7) return d; r.call<DraftReply>({ type: 'draftStaffPick' }); }
    }
    return r.call<{ day: DraftReply['board']['day'] }>({ type: 'get', view: { kind: 'draftBoard' } }).day!;
  }
  it('are the near and gone lines made since his last pick, newest first, at most three, from the state', () => {
    const r = table([7]);
    let seen = 0;
    for (let i = 0; i < 12; i++) {
      const d = sim(r, 'next').board.day!;
      if (d.onClock?.mine) { if (d.at >= 7) break; r.call<DraftReply>({ type: 'draftStaffPick' }); continue; }
      const st = r.handler.state()!;
      const lines = st.talk!.messages.filter((m) => m.kind === 'near' || m.kind === 'gone');
      expect(d.waiting.length).toBeLessThanOrEqual(3);
      expect(d.waiting.map((w) => w.id)).toEqual([...d.waiting.map((w) => w.id)].sort((a, b) => b - a));
      for (const w of d.waiting) {
        const m = lines.find((x) => x.id === w.id)!;
        expect(m.from).toBe('them');
        expect(w.text).toBe(m.text);
        expect(w.ai?.k).toBe(m.k);
        expect(w.ai?.prompt).toContain(m.kind === 'gone' ? 'A player you wanted has just been taken by another team.' : 'Your team picks soon and a player you want is still there.');
        seen++;
      }
      // Newest first among what the league made for this draft since his last pick.
      const mine = lines.filter((m) => m.kind === 'gone' || m.k!.split('|')[4] === String(st.draft!.at)).sort((a, b) => b.id - a.id).slice(0, 3).map((m) => m.id);
      expect(d.waiting.map((w) => w.id)).toEqual(mine);
      expect(d.voices).toEqual([]);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('leave the band when his pick comes up and do not come back after he has picked', () => {
    const r = table([early()], true);
    const d = waitFor(r, 12);
    expect(d.waiting.length).toBeGreaterThan(0);
    const on = sim(r, 'mine').board.day!;
    expect(on.onClock!.mine).toBe(true);
    expect(on.waiting).toEqual([]);
    const after = r.call<DraftReply>({ type: 'draftStaffPick' }).board.day!;
    expect(after.onClock!.mine).toBe(false);
    const stamp = after.picks.find((p) => p.mine && p.prospect !== null)!.overall;
    for (const w of after.waiting) expect(Number(r.handler.state()!.talk!.messages.find((m) => m.id === w.id)!.k!.split('|')[2])).toBeGreaterThan(stamp);
  });
  it('are none with auto draft on and none in a finished draft', () => {
    const r = table([7]);
    r.call({ type: 'draftAuto', on: true });
    expect(sim(r, 'next').board.day!.waiting).toEqual([]);
    expect(sim(r, 'end').board.day!.waiting).toEqual([]);
  });
  it('are marked heard (once) by talkHeard, and no other kind of line is', () => {
    const r = table([7]);
    const d = waitFor(r, 12);
    const ids = d.waiting.map((w) => w.id);
    expect(ids.length).toBeGreaterThan(0);
    const before = unread(r);
    expect(r.call<{ summary: Summary }>({ type: 'talkHeard', ids }).summary.unread).toBe(before - ids.length);
    expect(r.call<{ summary: Summary }>({ type: 'talkHeard', ids }).summary.unread).toBe(before - ids.length);
    const letter = r.handler.state()!.talk!.messages.find((m) => m.kind !== 'draft' && m.kind !== 'near' && m.kind !== 'gone' && m.from === 'them' && m.read !== true)!;
    expect(r.call<{ summary: Summary }>({ type: 'talkHeard', ids: [letter.id] }).summary.unread).toBe(before - ids.length);
  });
  it('say "team", never "club", in their words', () => {
    const r = table([7]);
    const d = waitFor(r, 12);
    for (const w of d.waiting) expect(w.text).not.toMatch(/\bclubs?\b/i);
  });
});

describe('a near line only while its count is true', () => {
  const stateOf = (r: ReturnType<typeof rig>) => r.handler.state()!;
  /** Plays single picks until a `near` line stands in the view; returns it. */
  function withNear(r: ReturnType<typeof rig>) {
    for (let i = 0; i < 12; i++) {
      const d = sim(r, 'next').board.day!;
      // His own first pick may come before these (it moves with the season the league played): made, and on.
      if (d.onClock?.mine) { r.call<DraftReply>({ type: 'draftStaffPick' }); continue; }
      const m = stateOf(r).talk!.messages.filter((x) => x.kind === 'near' && x.k!.split('|')[4] === String(stateOf(r).draft!.at)).at(-1);
      if (m !== undefined && d.waiting.some((w) => w.id === m.id)) return m;
    }
    return null;
  }
  it('is out of the band after one more pick by anyone, and still in the Talk thread', () => {
    const r = table([7, 8, 9], true);
    const m = withNear(r)!;
    expect(m).not.toBeNull();
    expect(m!.k!.split('|')).toHaveLength(5);
    const d = sim(r, 'next').board.day!;
    expect(d.waiting.map((w) => w.id)).not.toContain(m!.id);
    const thread = r.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who: m!.who } });
    expect(thread.lines.map((l) => l.id)).toContain(m!.id);
  });
  it('is out when the pick it counts to is no longer his team\'s, and a save from before the count has none in the band', () => {
    const r = table([7, 8, 9], true);
    const m = withNear(r)!;
    const st = stateOf(r);
    const gm = Number(m.k!.split('|')[2]);
    const traded = { ...st, draft: { ...st.draft!, picks: st.draft!.picks.map((p) => (p.overall === gm ? { ...p, club: 'TOR' } : p)) } };
    expect(draftDayViewOf(traded)!.waiting.map((w) => w.id)).not.toContain(m.id);
    expect(draftDayViewOf(st)!.waiting.map((w) => w.id)).toContain(m.id);
    const old = { ...st, talk: { ...st.talk!, messages: st.talk!.messages.map((x) => (x.id === m.id ? { ...x, k: m.k!.split('|').slice(0, 4).join('|') } : x)) } };
    expect(draftDayViewOf(old)!.waiting.map((w) => w.id)).not.toContain(m.id);
  });
  it('a gone line written after his last pick is in the band, and one from before it is not', () => {
    const r = table([early(), 20]);
    sim(r, 'mine');
    r.call<DraftReply>({ type: 'draftStaffPick' });
    sim(r, 'next');
    const st = stateOf(r);
    expect(st.draft!.picks[st.draft!.at]!.club).not.toBe('VAN');
    const base = st.talk!.messages.find((m) => (m.kind === 'draft' || m.kind === 'trip') && m.from === 'them' && m.prospect !== undefined)!;
    const line = (id: number, overall: number) => ({ ...base, id, kind: 'gone' as const, k: `gone|${st.draft!.year}|${overall}|${base.prospect!.id}`, ai: undefined });
    const last = st.draft!.at;
    const held = { ...st, talk: { ...st.talk!, messages: [...st.talk!.messages.filter((m) => m.kind !== 'gone' && m.kind !== 'near'), line(9001, last - 1), line(9002, last)] } };
    // His last pick is the early one; a line for the pick taken after it counts, one for the pick before does not.
    expect(draftDayViewOf(held)!.waiting.map((w) => w.id)).toEqual([9002]);
  });
});
