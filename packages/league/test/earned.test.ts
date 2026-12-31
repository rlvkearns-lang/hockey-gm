/** What the staff knows is earned: steps by viewings (`TUNING.scouting.reveal`) and a trip with a focus (`sendScout(st, id, focus)`, `learned`). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import { cancelSend, loadFromJson, newLeague, saveToJson, setSendFocus, simUntil, TUNING, type Focus, type LeagueState, type Prospect, type ProspectsFile } from '../src/index';
import { monthGames } from '../src/games';
import { report } from '../src/report';
import { CHARACTER_WORDS } from '../src/report-words';
import { dropGone, regionOfLeague, scoutMonth, sendScout, viewsOf } from '../src/scouting';
import { stepDays } from '../src/season';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const past = (compsJson as unknown as CompsFile).players;
const S = TUNING.scouting;
let st0: LeagueState;
beforeAll(() => { st0 = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file }); }, 60000);

const atMonth = (st: LeagueState, m: number): LeagueState => ({ ...st, trend: { day: stepDays(st.start, -1, 400)[m]!, overall: {}, attrs: {} } });
const classOf = (st: LeagueState): Prospect[] => st.prospects!.filter((p) => p.club === null && p.year === 2027);
const sum = (v: number[] | undefined): number => (v ?? []).reduce((a, b) => a + b, 0);
const one = (st: LeagueState, p: Prospect, n: number, extra: Partial<LeagueState> = {}): LeagueState => ({ ...st, viewings: { [p.id]: [0, n, 0, 0, 0, 0, 0] }, ...extra });
const apply = (st: LeagueState, r: ReturnType<typeof scoutMonth>): LeagueState => {
  const next = { ...st, viewings: r.viewings, seenIn: r.seenIn, sent: r.sent, sentFor: r.sentFor, learned: r.learned };
  for (const k of ['sent', 'sentFor', 'learned'] as const) if (next[k] === undefined) delete next[k];
  return next;
};
/** A prospect whose owner scout has a month's room: any class member in a league a regional scout covers and with games enough for a long trip. */
const target = (st: LeagueState, skip: string[] = []): Prospect => classOf(st).find((p) => p.position !== 'G' && monthGames(p) >= S.focus.potentialViews && !skip.includes(p.id))!;

// The likes / worries / word sentences in PINS (likes, worries, character.note) are kept as data and not read: only the type, the traits' tags, the character words and the comp are compared.
// What report() said of these two prospects BEFORE this task, at 1..5 viewings by one scout (scout2), read from the code of head f38e84e.
const PINS = {"p2027-14": {"1": {"type": "Power forward", "traits": ["Reads the play well without the puck", "Shot is a real weapon"], "likes": ["Plays with an edge, never quits"], "worries": ["Light along the boards", "Light and short for his role"], "character": {"words": ["Driven", "On time"], "note": "Works hard all summer"}, "comp": null}, "2": {"type": "Power forward", "traits": ["Hard to move off the puck", "Shot is a real weapon"], "likes": ["Reads the play well without the puck"], "worries": ["Presses and forces plays", "Light and short for his role"], "character": {"words": ["Driven", "On time"], "note": "Works hard all summer"}, "comp": null}, "3": {"type": "Power forward", "traits": ["Hard to move off the puck", "Shot is a real weapon"], "likes": ["Reads the play well without the puck"], "worries": ["Presses and forces plays", "Light and short for his role"], "character": {"words": ["Driven", "On time"], "note": "Works hard all summer"}, "comp": null}, "4": {"type": "Power forward", "traits": ["Hard to move off the puck", "Shot is a real weapon"], "likes": ["Reads the play well without the puck"], "worries": ["Presses and forces plays", "Light and short for his role"], "character": {"words": ["Driven", "On time"], "note": "Works hard all summer"}, "comp": null}, "5": {"type": "Power forward", "traits": ["Hard to move off the puck", "Shot is a real weapon"], "likes": ["Reads the play well without the puck"], "worries": ["Presses and forces plays", "Light and short for his role"], "character": {"words": ["Driven", "On time"], "note": "Works hard all summer"}, "comp": null}}, "p2027-28": {"1": {"type": "Power forward", "traits": ["Slick with the puck", "Plays a hard, heavy game"], "likes": ["Responsible in his own zone"], "worries": ["Shot lacks power"], "character": {"words": ["Steady", "Early"], "note": "Close to ready"}, "comp": null}, "2": {"type": "Power forward", "traits": ["Slick with the puck", "Plays a hard, heavy game"], "likes": ["Responsible in his own zone"], "worries": ["Shot lacks power"], "character": {"words": ["Steady", "Early"], "note": "Close to ready"}, "comp": null}, "3": {"type": "Power forward", "traits": ["Slick with the puck", "Plays a hard, heavy game"], "likes": ["Responsible in his own zone"], "worries": ["Shot lacks power"], "character": {"words": ["Steady", "Early"], "note": "Close to ready"}, "comp": null}, "4": {"type": "Power forward", "traits": ["Plays a hard, heavy game", "Slick with the puck"], "likes": ["Responsible in his own zone"], "worries": ["Shot lacks power"], "character": {"words": ["Steady", "Early"], "note": "Close to ready"}, "comp": {"id": "8483553", "name": "Marc Gatcomb"}}, "5": {"type": "Power forward", "traits": ["Plays a hard, heavy game", "Slick with the puck"], "likes": ["Responsible in his own zone"], "worries": ["Shot lacks power"], "character": {"words": ["Steady", "Early"], "note": "Close to ready"}, "comp": {"id": "8483553", "name": "Marc Gatcomb"}}}} as Record<string, Record<string, { type: string; traits: string[]; likes: string[]; worries: string[]; character: { words: string[]; note: string }; comp: { id: string | null; name: string } | null }>>;

describe('tuning', () => {
  it('has the steps and the comp step is not under the type step', () => {
    expect(S.reveal).toEqual({ traits: 2, type: 3, likes: 3, worries: 3, comp: 4, character: 5 });
    expect(S.reveal.comp).toBeGreaterThanOrEqual(S.reveal.type);
    expect(S.focus.potentialViews).toBe(5);
    expect('minViews' in S.comp).toBe(false);
  });
});

describe('steps by viewings', () => {
  const flags = (r: NonNullable<ReturnType<typeof report>>): string => Object.entries(r.known).filter(([, v]) => v).map(([k]) => k).join(',');
  const byId = (id: string): Prospect => st0.prospects!.find((p) => p.id === id)!;

  it('1 viewing: nothing; 2: traits; 3: type, likes, worries; 4: comp when a candidate exists; 5: character', () => {
    for (const id of Object.keys(PINS)) {
      const p = byId(id);
      const at = (n: number) => report(one(st0, p, n), p, past)!;
      const r1 = at(1);
      expect(r1.type).toBeNull(); expect(r1.strengths).toEqual([]); expect(r1.concerns).toEqual([]); expect(r1.said).toBeNull(); expect(r1.character).toBeNull(); expect(r1.comp).toBeNull();
      expect(flags(r1)).toBe('');
      const r2 = at(2);
      expect(flags(r2)).toBe('traits'); expect(r2.type).toBeNull(); expect(r2.concerns).toEqual([]); expect(r2.strengths.length).toBeGreaterThan(0); expect(r2.character).toBeNull(); expect(r2.comp).toBeNull();
      const r3 = at(3);
      expect(flags(r3)).toBe('type,traits,likes,worries'); expect(r3.comp).toBeNull(); expect(r3.character).toBeNull();
      const r4 = at(4);
      expect(flags(r4)).toBe('type,traits,likes,worries,comp'); expect(r4.character).toBeNull();
      const r5 = at(5);
      expect(flags(r5)).toBe('type,traits,likes,worries,comp,character'); expect(r5.character).not.toBeNull();
    }
  });

  // What a part SAYS is no longer pinned to the text of before (the scouts' words are in `voices/`): the type and the comp are still exactly what they were, a trait is the same finding
  // (the pinned sentence maps to its key, and the report's first strengths are the tags of those keys), and a work or timing word is still there as its own.
  it('every known part keeps what the code found at that number of viewings before this task: the same type, a comp, traits (by tag) and work and timing words', () => {
    // The pinned trait sentences of the first version and the key each one was a wording of.
    const TRAIT_KEY: Record<string, string> = {
      'Reads the play well without the puck': '+defence', 'Shot is a real weapon': '+shot', 'Hard to move off the puck': '+physical', 'Slick with the puck': '+hands', 'Plays a hard, heavy game': '+physical',
    };
    const tagOf = (text: string): string => TRAIT_KEY[text]!.slice(1);
    for (const [id, steps] of Object.entries(PINS)) {
      const p = byId(id);
      for (const [n, was] of Object.entries(steps)) {
        const r = report(one(st0, p, Number(n)), p, past)!;
        if (r.known.type) expect(r.type).toBe(was.type);
        if (r.known.traits) expect(r.strengths.slice(0, was.traits.length).map((x) => x.tag)).toEqual(was.traits.map(tagOf));
        if (r.known.character) {
          const [work, timing] = was.character.words;
          expect(r.character!.words).toContain(work === 'Driven' ? 'Driven' : work === 'Casual' ? (r.character!.words.includes('Lazy') ? 'Lazy' : 'Casual') : r.character!.words[0]);
          // The timing words of the pins are the first version's; they now read `Early developer` and `Slow to develop`.
          if (timing === 'Early' || timing === 'Late') expect(r.character!.words).toContain(timing === 'Early' ? CHARACTER_WORDS.timing.up : CHARACTER_WORDS.timing.down);
        }
        // Who it is follows how well known the men are now (the owner: comps "should be a little less niche"); that there is one is as it was.
        if (r.known.comp) expect(r.comp === null).toBe(was.comp === null);
        if (r.known.type) expect(r.views.every((v) => v.type === was.type || v.type !== null)).toBe(true);
        else expect(r.views.every((v) => v.type === null)).toBe(true);
      }
    }
    // the pins reach each step (a comp is among them)
    expect(PINS['p2027-28']!['4']!.comp).not.toBeNull();
  });

  it('the stars, range and now of the staff view are known from the first viewing', () => {
    const p = byId('p2027-14');
    const r = report(one(st0, p, 1), p, past)!;
    expect(r.views[0]!.stars).toBeGreaterThan(0);
    expect(r.take).toBeGreaterThan(0);
  });
});

describe('a trip with a focus', () => {
  it('sendScout records the focus; a plain trip has none; sending twice throws', () => {
    const p = target(st0);
    expect(sendScout(st0, p.id).sentFor).toBeUndefined();
    const st = sendScout(st0, p.id, 'comp');
    expect(st.sent).toEqual([p.id]); expect(st.sentFor).toEqual({ [p.id]: 'comp' });
    expect(() => sendScout(st, p.id, 'type')).toThrow(/already sent/);
    expect(() => sendScout(st0, 'nobody', 'type')).toThrow(/no such prospect/);
  });

  it('setSendFocus changes or clears a pending focus; cancelSend takes him off; both throw `not sent`', () => {
    const p = target(st0);
    const st = sendScout(st0, p.id, 'type');
    expect(setSendFocus(st, p.id, 'game').sentFor).toEqual({ [p.id]: 'game' });
    const cleared = setSendFocus(st, p.id, null);
    expect(cleared.sent).toEqual([p.id]); expect(cleared.sentFor).toBeUndefined();
    expect(st.sentFor).toEqual({ [p.id]: 'type' });
    const c = cancelSend(st, p.id);
    expect(c.sent).toBeUndefined(); expect(c.sentFor).toBeUndefined();
    expect(cancelSend(sendScout(sendScout(st0, p.id, 'type'), target(st0, [p.id]).id), p.id).sent).toHaveLength(1);
    expect(() => setSendFocus(st0, p.id, 'type')).toThrow(/not sent/);
    expect(() => cancelSend(st0, p.id)).toThrow(/not sent/);
  });

  const cases: [Focus, string, (r: NonNullable<ReturnType<typeof report>>) => void][] = [
    ['type', 't', (r) => { expect(r.known.type).toBe(true); expect(r.type).not.toBeNull(); expect(r.known.traits).toBe(false); expect(r.known.comp).toBe(false); expect(r.known.character).toBe(false); }],
    ['game', 'g', (r) => { expect(r.known).toMatchObject({ type: false, traits: true, likes: true, worries: true, comp: false, character: false }); expect(r.strengths.length).toBeGreaterThan(0); }],
    ['comp', 'c', (r) => { expect(r.known).toMatchObject({ type: false, traits: false, comp: true, character: false }); expect(r.type).toBeNull(); }],
    ['character', 'h', (r) => { expect(r.known).toMatchObject({ type: false, traits: false, comp: false, character: true }); expect(r.character).not.toBeNull(); }],
  ];
  for (const [focus, letter, check] of cases) {
    it(`a ${focus} trip learns '${letter}' and the report shows it below the step`, () => {
      const p = target(st0);
      const sent = sendScout(atMonth(st0, 0), p.id, focus);
      const after = apply(sent, scoutMonth(sent));
      expect(after.sent ?? []).toEqual([]); expect(after.sentFor).toBeUndefined();
      expect(after.learned).toEqual({ [p.id]: letter });
      expect(viewsOf(after, p.id)).toBeGreaterThanOrEqual(S.sentViews);
      // his viewings stay under every step but the trip's own: set by hand
      const r = report({ ...after, viewings: { [p.id]: [0, 1, 0, 0, 0, 0, 0] } }, p, past)!;
      check(r);
    });
  }

  it('a potential trip learns no letter and is owed potentialViews games, which the per-player cap does not hold back; a plain trip gets sentViews', () => {
    const p = target(st0), q = target(st0, [p.id]);
    const sent = sendScout(sendScout(atMonth(st0, 0), p.id, 'potential'), q.id);
    const after = apply(sent, scoutMonth(sent));
    expect(after.learned).toBeUndefined();
    expect(sum(after.viewings![p.id])).toBe(Math.min(S.focus.potentialViews, monthGames(p)));
    expect(sum(after.viewings![p.id])).toBeGreaterThan(S.maxPerPlayerMonth);
    expect(sum(after.viewings![q.id])).toBeGreaterThanOrEqual(S.sentViews);
    expect(sum(after.viewings![q.id])).toBeLessThanOrEqual(S.maxPerPlayerMonth);
  });

  it('a potential trip never watches more games than he plays that month', () => {
    const short = classOf(st0).find((p) => monthGames(p) < S.focus.potentialViews);
    if (short === undefined) return;
    const sent = sendScout(atMonth(st0, 0), short.id, 'potential');
    expect(sum(apply(sent, scoutMonth(sent)).viewings![short.id])).toBeLessThanOrEqual(monthGames(short));
  });

  it('learned letters add up in the order t g c h, each once', () => {
    const p = target(st0);
    let st = setLearned(sendScout(atMonth(st0, 0), p.id, 'type'), p.id, 'h');
    st = apply(st, scoutMonth(st));
    expect(st.learned![p.id]).toBe('th');
    st = sendScout(atMonth(st, 1), p.id, 'comp');
    st = apply(st, scoutMonth(st));
    expect(st.learned![p.id]).toBe('tch');
    st = sendScout(atMonth(st, 2), p.id, 'type');
    st = apply(st, scoutMonth(st));
    expect(st.learned![p.id]).toBe('tch');
  });

  it('a trip the scout has no room for waits a month and keeps its focus; it learns when he is watched', () => {
    const p = target(st0), region = regionOfLeague(p.league);
    const crowd = classOf(st0).filter((q) => q.id !== p.id && q.position !== 'G' && regionOfLeague(q.league) === region).slice(0, 8);
    expect(crowd.length).toBe(8);
    let st = atMonth(st0, 0);
    for (const q of crowd) st = sendScout(st, q.id);
    st = sendScout(st, p.id, 'character');      // the last of nine: the owner's fourteen games are spent before him
    const r = scoutMonth(st);
    expect(r.sent).toContain(p.id);
    expect(r.sentFor).toEqual({ [p.id]: 'character' });
    expect(r.learned?.[p.id]).toBeUndefined();
    const next = apply(st, r);
    const again = apply(atMonth(next, 1), scoutMonth(atMonth(next, 1)));
    expect(again.learned![p.id]).toBe('h'); expect(again.sentFor).toBeUndefined();
  });

  it('dropGone clears sentFor and learned for a prospect who is gone, and removes a field that ends up empty', () => {
    const p = target(st0), q = target(st0, [p.id]);
    const st = { ...st0, viewings: { [p.id]: [1], [q.id]: [1] }, sent: [p.id, q.id], sentFor: { [p.id]: 'type', [q.id]: 'comp' }, learned: { [p.id]: 't', [q.id]: 'c' } } as LeagueState;
    const a = structuredClone({ ...st, prospects: st.prospects!.filter((x) => x.id !== p.id) }) as LeagueState;
    dropGone(a);
    expect(a.sentFor).toEqual({ [q.id]: 'comp' }); expect(a.learned).toEqual({ [q.id]: 'c' });
    const b = structuredClone({ ...st, prospects: st.prospects!.filter((x) => x.id !== p.id && x.id !== q.id) }) as LeagueState;
    dropGone(b);
    expect('sentFor' in b).toBe(false); expect('learned' in b).toBe(false); expect('sent' in b).toBe(false);
  });
});

const setLearned = (st: LeagueState, id: string, letters: string): LeagueState => ({ ...st, learned: { ...st.learned, [id]: letters } });

describe('saves', () => {
  it('a state without the two fields plays a month, a season, closes and loads; the version stays 3', () => {
    const st = simUntil(st0, fakeSim(), 'end');
    expect(st.sentFor).toBeUndefined(); expect(st.learned).toBeUndefined();
    const json = JSON.parse(saveToJson(st)) as { version: number };
    expect(json.version).toBe(3);
    expect(loadFromJson(saveToJson(st)).viewings).toBeDefined();
  }, 120000);

  it('sentFor and learned survive a save round trip and are written by the season when a focused trip is sent', () => {
    const p = target(st0);
    const sent = sendScout(st0, p.id, 'type');
    const st = simUntil(sent, fakeSim(), 'end');
    expect(st.learned?.[p.id]).toContain('t');
    expect(st.sentFor).toBeUndefined();
    const back = loadFromJson(saveToJson(st));
    expect(back.learned).toEqual(st.learned);
  }, 120000);

  it('the scouting size bar (40 KB) holds with the two fields after a season of focused trips', () => {
    let st = st0;
    const list = classOf(st0).filter((p) => p.position !== 'G').slice(0, 60);
    const foci: Focus[] = ['potential', 'type', 'game', 'comp', 'character'];
    list.forEach((p, i) => { st = sendScout(st, p.id, foci[i % 5]); });
    st = simUntil(st, fakeSim(), 'end');
    const bytes = JSON.stringify({ scouts: st.scouts, viewings: st.viewings, seenIn: st.seenIn, sent: st.sent, sentFor: st.sentFor, learned: st.learned, autoScout: st.autoScout }).length;
    expect(bytes).toBeLessThan(40_000);
  }, 120000);
});
