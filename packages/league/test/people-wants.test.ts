/** Asking a man what he wants, and what comes of telling him he will have it (`people-wants.ts`, the promises in `people.ts`, the units the coach changes in `people-coach.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import careersJson from '@hockey/data/careers.json';
import { coachUnits, simulateQuick } from '@hockey/sim';
import { knownOf, loadFromJson, newLeague, placeOf, promisesTo, promiseStands, saveToJson, sayables, simUntil, situationOf, talkTo, threadOf, withPeople, withTalk, wishesOf, type CareersFile, type LeagueState, type Wish } from '../src/index';
import { unitSwapOf } from '../src/people-coach';
import { coachSetup } from '../src/coach';
import { availableTeam } from '../src/medical-roster';
import { leagueFile } from './helpers';

const TEAM = 'VAN', coach = `coach:${TEAM}`;
const games = (st: LeagueState, n: number): LeagueState => { for (let i = 0; i < n; i++) st = simUntil(st, simulateQuick, 'nextUserGame'); return st; };
const team = (st: LeagueState) => st.clubs.find((c) => c.id === TEAM)!;
const who = (id: string): string => `player:${id}`;
const keys = (st: LeagueState, id: string): string[] => sayables(st, who(id)).map((x) => x.key);

let mid: LeagueState;
beforeAll(() => {
  const st = newLeague(leagueFile(), TEAM, 7, { injuries: true, growth: true, careers: careersJson as unknown as CareersFile, market: true, trades: true });
  mid = games(withPeople(withTalk(st)), 24);
}, 120_000);

describe('what he wants', () => {
  it('goes by where he plays: nobody asks for what he has', () => {
    const found = new Set<Wish>();
    for (const p of team(mid).players) {
      const s = situationOf(mid, p.id)!, on = placeOf(mid, p), list = wishesOf(mid, s);
      found.add(list[0]!.wish);
      const has = (w: Wish): boolean => list.some((x) => x.wish === w);
      if (on.pp !== null) expect(has('pp')).toBe(false);
      if (on.pk !== null) expect(has('pk')).toBe(false);
      if (on.unit === 1 || on.unit === null) expect(has('line')).toBe(false);
      if (p.position === 'G') expect(has('pp') || has('line') || has('pk') || has('ice')).toBe(false); else expect(has('net')).toBe(false);
      if (has('deal')) expect(s.lastYear).toBe(true);
    }
    // They do not all want the same thing.
    expect(found.size).toBeGreaterThanOrEqual(3);
  });

  it('he can be asked any day, says it, and it is known after; then one thing at a time', () => {
    const p = team(mid).players.find((x) => placeOf(mid, x).unit !== null && ['none', 'line', 'win'].includes(wishesOf(mid, situationOf(mid, x.id)!)[0]!.wish) && keys(mid, x.id).includes('m:wants'))!;
    const st = talkTo(mid, who(p.id), 'm:wants');
    expect(threadOf(st, who(p.id)).slice(-2).map((m) => m.from)).toEqual(['me', 'them']);
    expect(knownOf(st, p.id).map((k) => k.key)).toContain('wish');
    expect(keys(st, p.id)).toContain('m:q.deal');
    // A question does not use up the talk: every one can be asked, once.
    let x = st, asked = 0;
    for (let k = keys(x, p.id).find((y) => y.startsWith('m:q.')); k !== undefined; k = keys(x, p.id).find((y) => y.startsWith('m:q.'))) { x = talkTo(x, who(p.id), k); asked++; expect(keys(x, p.id)).not.toContain(k); }
    expect(asked).toBeGreaterThanOrEqual(2);
    expect(asked).toBeLessThanOrEqual(4);
  });

  it('names his years and his money when his deal can be talked about, and only then', () => {
    const say = (id: string): string => { let st = talkTo(mid, who(id), 'm:wants'); st = talkTo(st, who(id), 'm:q.deal'); return threadOf(st, who(id)).at(-1)!.text; };
    const able = team(mid).players.filter((p) => keys(mid, p.id).includes('m:wants')), up = able.find((p) => situationOf(mid, p.id)!.lastYear), far = able.find((p) => !situationOf(mid, p.id)!.lastYear)!;
    expect(say(up!.id)).toMatch(/\$[\d.,]+/);
    expect(say(up!.id)).toMatch(/years?/i);
    expect(say(far.id)).not.toMatch(/\$/);
  });
});

describe('telling him he will have it', () => {
  const skater = () => team(mid).players.find((p) => { const s = situationOf(mid, p.id)!; return p.position !== 'G' && s.unit !== null && !s.hurt && placeOf(mid, p).pp === null && wishesOf(mid, s).some((w) => w.wish === 'pp' && w.weight >= 0.3) && keys(mid, p.id).includes('m:wants') && unitSwapOf(availableTeam(mid, team(mid)), p.id, 'pp') !== null; })!;
  const promised = (): { st: LeagueState; id: string } => {
    const id = skater().id;
    let st = talkTo(mid, who(id), 'm:wants');
    if (!keys(st, id).includes('give-pp')) st = talkTo(st, who(id), 'm:q.pp');
    return { st: talkTo(st, who(id), 'give-pp'), id };
  };
  /** The team with him put on the second power play by the GM himself. */
  const onUnit = (st: LeagueState, id: string): LeagueState => {
    const club = availableTeam(st, team(st)), swap = unitSwapOf(club, id, 'pp')!, set = swap.units.powerPlay.map((u) => [...u]);
    set[swap.unit]![swap.slot] = id;
    return { ...st, clubs: st.clubs.map((c) => (c.id === TEAM ? { ...c, units: { ...swap.units, powerPlay: set } } : c)) };
  };

  it('is a promise: kept when he gets it, broken after ten games without it', () => {
    const { st, id } = promised();
    expect(promisesTo(st, id)[0]).toMatchObject({ kind: 'pp', had: 0 });
    expect(promiseStands(st, promisesTo(st, id)[0]!)).toMatchObject({ going: 'bad', on: false });
    const kept = games(onUnit(st, id), 11), p = promisesTo(kept, id)[0]!;
    expect(p.outcome).toBe('kept');
    // Left alone (the games he is hurt for do not count), he is not on it, and says so or remembers.
    const plain = games(st, 18), q = promisesTo(plain, id)[0]!;
    expect(q.had).toBeLessThan(6);
    expect(q.outcome).toBe('broke');
  }, 60_000);

  it('the coach can be told, and puts him on it for ten games; the GM’s own units are not touched', () => {
    const { st, id } = promised();
    let x = talkTo(st, coach, `man:${id}`);
    expect(sayables(x, coach).map((s) => s.key)).toContain('told');
    x = talkTo(x, coach, 'told');
    if (sayables(x, coach).some((s) => s.key === 'do-it')) x = talkTo(x, coach, 'do-it');
    expect(placeOf(x, team(x).players.find((p) => p.id === id)!).pp).toBe(2);
    expect(team(x).units ?? null).toEqual(team(st).units ?? null);
    expect(promisesTo(x, id)[0]!.told).toBe(true);
    // Everybody else on the two units stays.
    const units = (y: LeagueState) => coachUnits(coachSetup(availableTeam(y, team(y)), { backToBack: false, gameSeed: 0 })).powerPlay.flat();
    expect(units(x)).toEqual(units(st));
  });

  it('is in the save', () => {
    const { st, id } = promised();
    expect(promisesTo(loadFromJson(saveToJson(st)), id)[0]).toEqual(promisesTo(st, id)[0]);
  });
});
