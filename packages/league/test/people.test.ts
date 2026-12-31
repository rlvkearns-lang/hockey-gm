/** Talking to the GM's own people: what can be said, what is promised and how it is settled, the coach, who comes in, and what it moves (`people.ts`, `people-read.ts`, `people-coach.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import { simulateQuick } from '@hockey/sim';
import { concernsOf, feelingOfMan, isWaiting, knownOf, loadFromJson, newLeague, peopleDay, peopleOf, promisesTo, saveToJson, sayables, setAssistant, setBlock, simUntil, situationOf, talkTo, threadOf, withPeople, type CareersFile, type LeagueState, type ProspectsFile } from '../src/index';
import { COACH, PLAYER } from '../src/people-bits';
import { plannedTeam, swapOf } from '../src/people-coach';
import { peopleMood, settlePromises } from '../src/people';
import { coachSetup } from '../src/coach';
import { standingWith } from '../src/talk';
import { TUNING } from '../src/tuning';
import { leagueFile } from './helpers';

const TEAM = 'VAN', coach = `coach:${TEAM}`;
const start = (seed: number, people = true): LeagueState => newLeague(leagueFile(), TEAM, seed, { injuries: true, growth: true, careers: careersJson as unknown as CareersFile, prospects: prospectsJson as unknown as ProspectsFile, talk: true, trades: true, market: true, ...(people ? { people: true } : {}) });
const games = (st: LeagueState, n: number): LeagueState => { for (let i = 0; i < n; i++) st = simUntil(st, simulateQuick, 'nextUserGame'); return st; };
const team = (st: LeagueState) => st.clubs.find((c) => c.id === TEAM)!;
const said = (st: LeagueState, who: string) => threadOf(st, who).filter((m) => m.from === 'them');
const text = (list: readonly string[]) => list.map((x) => x.slice(x.indexOf('|') + 1));

let early: LeagueState, mid: LeagueState;
beforeAll(() => { early = games(start(7), 12); mid = games(early, 24); }, 120_000);
const sitter = (st: LeagueState) => team(st).players.find((p) => { const s = situationOf(st, p.id)!; return s.sat >= 2 && !s.hurt && p.position !== 'G' && sayables(st, `player:${p.id}`).some((x) => x.key === 'sat'); })!;

describe('a league without it', () => {
  it('is played the same, game for game, and nobody comes in', () => {
    const plain = games(start(7, false), 3);
    expect(peopleOf(plain)).toBeUndefined();
    expect(sayables(plain, `player:${team(plain).players[0]!.id}`)).toEqual([]);
    expect(peopleDay(plain)).toBe(plain);
    expect(plain.talk!.messages.some((m) => m.kind === 'chat')).toBe(false);
  });
});

describe('the bank', () => {
  it('has something to say on every subject, and says team', () => {
    for (const bank of [PLAYER, COACH] as Record<string, readonly string[]>[]) for (const [key, list] of Object.entries(bank)) {
      expect(text(list).length, key).toBeGreaterThanOrEqual(2);
      expect(list.some((x) => !/^\w+\|/.test(x)) , key).toBe(true);
      for (const x of text(list)) { expect(x, key).not.toMatch(/\bclubs?\b|\balways\b|\bnever\b/i); expect(x.length, x).toBeLessThan(200); }
    }
  });
});

describe('a talk with a player', () => {
  it('offers only what is true of him today, and nothing twice in a week', () => {
    for (const p of team(mid).players) {
      const s = situationOf(mid, p.id)!, keys = sayables(mid, `player:${p.id}`).map((x) => x.key);
      if (keys.includes('sat')) expect(s.sat).toBeGreaterThan(0);
      if (keys.includes('next')) expect(s.lastYear).toBe(true);
      if (keys.includes('good')) expect(concernsOf(mid, s).some((c) => c.topic === 'hot')).toBe(true);
      expect(keys.length).toBeLessThanOrEqual(7);
    }
    const p = team(mid).players.find((x) => sayables(mid, `player:${x.id}`).some((y) => y.key === 'room'))!, who = `player:${p.id}`;
    const after = talkTo(mid, who, 'room');
    expect(threadOf(after, who).slice(-2).map((m) => m.from)).toEqual(['me', 'them']);
    expect(sayables(after, who).map((x) => x.key)).not.toContain('room');
    expect(() => talkTo(after, who, 'room')).toThrow('Not now');
  });

  it('goes on from what he said, a few turns a day, and what he said is known after', () => {
    const p = sitter(mid), who = `player:${p.id}`;
    let st = talkTo(mid, who, 'sat');
    expect(knownOf(st, p.id)[0]).toMatchObject({ label: 'Wants back in', by: p.name });
    expect(sayables(st, who).map((x) => x.key)).toEqual(expect.arrayContaining(['in-next', 'earn', 'coach']));
    let turns = 1;
    for (; turns < 10 && sayables(st, who).length > 0; turns++) st = talkTo(st, who, sayables(st, who)[0]!.key);
    expect(turns).toBeLessThanOrEqual(TUNING.people.turns + 1);
  });

  it('what he came in about is not asked again once it is dealt with', () => {
    let st = early;
    for (let i = 0; i < 60 && !st.talk!.messages.some((m) => isWaiting(st, m) && /^knock\.(sat|ice)$/.test(m.voice!.event)); i++) st = games(st, 1);
    const m = st.talk!.messages.find((x) => isWaiting(st, x) && /^knock\.(sat|ice)$/.test(x.voice!.event))!;
    const after = sayables(talkTo(st, m.who, sayables(st, m.who)[0]!.key), m.who).map((x) => x.key);
    for (const key of ['sat', 'ice', 'how']) expect(after).not.toContain(key);
  }, 60_000);

  it('nothing it was not offered can be said', () => {
    const healthy = team(mid).players.find((p) => situationOf(mid, p.id)!.sat === 0 && !situationOf(mid, p.id)!.lastYear)!;
    for (const key of ['sat', 'next', 'stay', 'find', 'nonsense']) expect(() => talkTo(mid, `player:${healthy.id}`, key)).toThrow();
    expect(() => talkTo(mid, 'player:nobody', 'how')).toThrow();
  });
});

describe('a promise', () => {
  const promised = (): { st: LeagueState; id: string; who: string } => { const p = sitter(mid), who = `player:${p.id}`; return { st: talkTo(talkTo(mid, who, 'sat'), who, 'in-next'), id: p.id, who }; };

  it('of a game is kept by dressing him and broken by sitting him; he remembers which', () => {
    const { st, id, who } = promised();
    expect(promisesTo(st, id)[0]).toMatchObject({ kind: 'lineup', season: st.season });
    // Everyone above him is scratched away from his spot: he plays.
    const D = (x: { position: string }) => x.position.endsWith('D'), man = team(st).players.find((p) => p.id === id)!;
    const others = team(st).players.filter((p) => p.position !== 'G' && p.id !== id && D(p) === D(man) && !situationOf(st, p.id)!.hurt).sort((a, b) => b.overall - a.overall);
    const want = D(man) ? 6 : 12;
    const inGame = games({ ...st, clubs: st.clubs.map((c) => (c.id === TEAM ? { ...c, scratches: others.slice(want - 1).map((p) => p.id) } : c)) }, 1);
    const out = games({ ...st, clubs: st.clubs.map((c) => (c.id === TEAM ? { ...c, scratches: [id] } : c)) }, 1);
    expect(promisesTo(inGame, id)[0]!.outcome).toBe('kept');
    expect(promisesTo(out, id)[0]!.outcome).toBe('broke');
    expect(standingWith(inGame, who)).toBeGreaterThan(standingWith(out, who));
    expect(feelingOfMan(inGame, id)).toBeGreaterThan(feelingOfMan(out, id));
  });

  it('is doubted by a man who was let down before', () => {
    const { st, id, who } = promised(), broke = games({ ...st, clubs: st.clubs.map((c) => (c.id === TEAM ? { ...c, scratches: [id] } : c)) }, 9);
    const again = sayables(broke, who).some((x) => x.key === 'sat') ? talkTo(broke, who, 'sat') : null;
    expect(again).not.toBeNull();
    const row = sayables(again!, who).find((x) => x.key === 'in-next');
    expect(row).toBeDefined();
    const reply = said(talkTo(again!, who, 'in-next'), who).at(-1)!;
    expect(reply.voice!.event).toBe('doubt');
  });

  it('of no trade is broken by trading him, and only by that', () => {
    const id = [...team(mid).players].sort((a, b) => b.overall - a.overall)[0]!.id, st = setBlock(mid, id, true), who = `player:${id}`;
    const told = talkTo(talkTo(st, who, 'block'), who, 'stay');
    expect(settlePromises(told).talk!.people!.promises.find((p) => p.id === id)!.outcome).toBeUndefined();
    const gone = { ...told, clubs: told.clubs.map((c) => (c.id === TEAM ? { ...c, players: c.players.filter((p) => p.id !== id) } : c)) };
    expect(settlePromises(gone).talk!.people!.promises.find((p) => p.id === id)!.outcome).toBe('broke');
  });
});

describe('the coach', () => {
  it('answers about the room and about any man, and gives a reason to say no to', () => {
    let st = talkTo(mid, coach, 'room');
    expect(said(st, coach)).toHaveLength(said(mid, coach).length + 1);
    for (const p of team(mid).players) { st = talkTo(mid, coach, `man:${p.id}`); expect(said(st, coach).at(-1)!.prospect!.id).toBe(p.id); }
  });

  it('when he agrees the lines change for ten games, and nothing of the GM\'s is touched', () => {
    let done = 0;
    for (const p of team(mid).players) {
      if (p.position === 'G') continue;
      let st = talkTo(mid, coach, `man:${p.id}`);
      if (!sayables(st, coach).some((x) => x.key === 'up')) continue;
      const before = coachSetup(plannedTeam(st, team(st)), { backToBack: false, gameSeed: 0 }).lines, swap = swapOf(team(st), p.id, 'up');
      st = talkTo(st, coach, 'up');
      if (sayables(st, coach).some((x) => x.key === 'do-it')) st = talkTo(st, coach, 'do-it');
      const planned = plannedTeam(st, team(st)), group = p.position.endsWith('D') ? 'defence' : 'forwards';
      const at = (l: typeof before): number => (l[group] as string[][]).findIndex((u) => u.includes(p.id));
      if (swap === null || planned === team(st)) continue;
      expect(at(coachSetup(planned, { backToBack: false, gameSeed: 0 }).lines)).toBeLessThan(at(before));
      expect(new Set(planned.lines!.forwards.flat()).size).toBe(12);
      expect(new Set(planned.lines!.defence.flat()).size).toBe(6);
      expect(team(st).lines).toEqual(team(mid).lines);
      const plan = st.talk!.people!.plans[0]!;
      expect(plannedTeam({ ...st, talk: { ...st.talk!, people: { ...st.talk!.people!, plans: [{ ...plan, at: plan.at - plan.games }] } } }, team(st))).toBe(team(st));
      done++;
    }
    expect(done).toBeGreaterThan(5);
  });

  it('says it is the GM\'s own business when the GM sets the lines', () => {
    const lines = coachSetup(team(mid), { backToBack: false, gameSeed: 0 }).lines, st = { ...mid, clubs: mid.clubs.map((c) => (c.id === TEAM ? { ...c, lines } : c)) };
    const p = team(st).players.find((x) => x.position === 'C')!, open = talkTo(st, coach, `man:${p.id}`);
    expect(sayables(open, coach).map((x) => x.key)).not.toContain('up');
  });
});

describe('who comes in', () => {
  it('a few in a month at most, days apart, and not the same man over and over', () => {
    const st = games(mid, 30), came = st.talk!.people!.came;
    expect(came.length).toBeGreaterThan(2);
    const day = (d: string) => Date.parse(d) / 86_400_000;
    for (let i = 1; i < came.length; i++) expect(day(came[i]!.date) - day(came[i - 1]!.date)).toBeGreaterThanOrEqual(TUNING.people.knock.gap);
    for (const c of came) expect(came.filter((x) => day(x.date) >= day(c.date) && day(x.date) < day(c.date) + 30).length).toBeLessThanOrEqual(TUNING.people.knock.month);
    for (const c of came) for (const o of came) if (o !== c && o.id === c.id) expect(Math.abs(day(o.date) - day(c.date))).toBeGreaterThanOrEqual(TUNING.people.knock.own);
    // The words are not the same ones each time.
    const words = st.talk!.messages.filter((m) => m.voice?.event.startsWith('knock.')).map((m) => m.text);
    expect(new Set(words).size).toBeGreaterThanOrEqual(Math.ceil(words.length * 0.7));
  }, 60_000);

  it('a knock waits to be answered; left alone it costs something unless the assistant looks after them', () => {
    let st = early;
    for (let i = 0; i < 40 && !st.talk!.messages.some((m) => isWaiting(st, m)); i++) st = games(st, 1);
    const m = st.talk!.messages.find((x) => isWaiting(st, x))!;
    expect(m).toBeDefined();
    const memos = (x: LeagueState) => (x.talk!.memory[m.who] ?? []).filter((y) => y.what === 'ignored').length;
    const alone = games(setAssistant(st, false), 8), looked = games(st, 8);
    expect(alone.talk!.messages.some((x) => x.id === m.id && isWaiting(alone, x))).toBe(false);
    expect(memos(alone)).toBe(1);
    expect(memos(looked)).toBe(0);
  }, 60_000);

  it('the assistant fills in what is known without the GM asking', () => {
    const st = games(setAssistant(early, true), 16), off = games(setAssistant(early, false), 16);
    const by = (x: LeagueState) => Object.values(x.talk!.people!.known).flat().filter((k) => k.by === 'Assistant GM').length;
    expect(by(st)).toBeGreaterThan(by(off));
  }, 60_000);
});

describe('what it moves', () => {
  it('how he plays, by at most a rating point either way, and only on the GM\'s team', () => {
    for (const p of team(mid).players) expect(Math.abs(p.morale ?? 0)).toBeLessThanOrEqual(TUNING.people.morale);
    expect(team(mid).players.some((p) => (p.morale ?? 0) !== 0)).toBe(true);
    expect(mid.clubs.filter((c) => c.id !== TEAM).every((c) => c.players.every((p) => (p.morale ?? 0) === 0))).toBe(true);
  });

  it('a man who asked to go does not want to talk about a new deal', () => {
    const id = team(mid).players[0]!.id, p = mid.talk!.people!;
    expect(peopleMood({ ...mid, talk: { ...mid.talk!, people: { ...p, low: { ...p.low, [id]: { since: '2026-11-01', asked: '2026-12-20' } } } } }, id)).toBe(-2);
  });
});

describe('saving', () => {
  it('keeps every talk, promise and thing known, and plays on the same', () => {
    const back = withPeople(loadFromJson(saveToJson(mid), leagueFile(), careersJson as unknown as CareersFile, prospectsJson as unknown as ProspectsFile));
    expect(back.talk!.people).toEqual(mid.talk!.people);
    expect(back.talk!.messages.filter((m) => m.kind === 'chat')).toEqual(mid.talk!.messages.filter((m) => m.kind === 'chat'));
    expect(games(back, 3).talk!.people).toEqual(games(mid, 3).talk!.people);
  }, 60_000);

  it('a broken record of it is dropped, not carried', () => {
    const raw = { ...mid, talk: { ...mid.talk!, people: { promises: [{ id: 3 }], known: { a: 'x' }, open: null, low: [], plans: 'no', auto: 'yes', came: [null] } } } as unknown as LeagueState;
    const back = loadFromJson(saveToJson(raw), leagueFile(), careersJson as unknown as CareersFile, prospectsJson as unknown as ProspectsFile);
    expect(back.talk!.people).toMatchObject({ promises: [], plans: [], came: [] });
    expect(() => games(back, 1)).not.toThrow();
  }, 60_000);
});
