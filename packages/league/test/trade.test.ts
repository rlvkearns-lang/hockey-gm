/** A trade: the window, every rule of a deal, and carrying one out. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  closeSeason, clubUnits, coachSetup, draftSim, skaterTotals, goalieTotals, loadFromJson, newLeague, openSummer, saveToJson, setDraftAuto, simDay, simUntil, startNextSeason, marketSim,
  type ClubState, type Deal, type LeaguePlayer, type LeagueState, type ProspectsFile,
} from '../src/index';
import { lockKey } from '../src/coach';
import { ordinal, seasonLines, seasonSplits } from '../src/careers';
import { teamParts } from '../src/stats';
import { nextSeasonLabel } from '../src/labels';
import { releaseWithDeadMoney, buyOutOf, capNext, gmHeld, upperFor, nextUpper } from '../src/market';
import { ownerOf, picksOf } from '../src/picks';
import { expectedSlot } from '../src/trade-value';
import { addDays } from '../src/util';
import { assetText, cannotTrade, deadlineDay, makeTrade, noGo, tradeOpen, waives } from '../src/trade';
import { directionOf, groupOf } from '../src/value';
import { recap } from '../src/market-gm';
import { fakeSim, leagueFile, picksFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const opts = { growth: true, prospects: file, market: true, trades: true, picks: picksFile() };
const mk = (seed = 3): LeagueState => newLeague(leagueFile(), 'VAN', seed, opts);
const club = (s: LeagueState, id: string): ClubState => s.clubs.find((c) => c.id === id)!;
const man = (s: LeagueState, id: string): LeaguePlayer => s.clubs.flatMap((c) => c.players).find((p) => p.id === id)!;
const holder = (s: LeagueState, pid: string): string => s.clubs.find((c) => c.players.some((p) => p.id === pid))!.id;
const hitOf = (p: LeaguePlayer): number => p.contract!.capHit;
const asP = (p: LeaguePlayer, keep?: 0.25 | 0.5) => ({ kind: 'player' as const, id: p.id, ...(keep === undefined ? {} : { keep }) });
const deal = (from: string, to: string, gives: Deal['gives'], gets: Deal['gets'] = []): Deal => ({ from, to, gives, gets });
const LIMIT = { F: 16, D: 9, G: 3 };
const count = (c: ClubState, g: 'F' | 'D' | 'G'): number => c.players.filter((p) => groupOf(p.position) === g && p.expiring !== true).length;
/** The same state with a man's contract replaced (every year's clause too). */
function withContract(s: LeagueState, id: string, patch: { clause?: LeaguePlayer['contract'] extends infer C ? (C extends { clause: infer K } ? K : never) : never; through?: string; capHit?: number }): LeagueState {
  const edit = (p: LeaguePlayer): LeaguePlayer => {
    const c = p.contract!;
    const years = c.years.map((y) => ({ ...y, ...(patch.clause !== undefined ? { clause: patch.clause } : {}), ...(patch.capHit !== undefined ? { capHit: patch.capHit } : {}) }));
    return { ...p, contract: { ...c, ...(patch.clause !== undefined ? { clause: patch.clause } : {}), ...(patch.capHit !== undefined ? { capHit: patch.capHit } : {}), ...(patch.through !== undefined ? { through: patch.through } : {}), years } };
  };
  return { ...s, clubs: s.clubs.map((c) => ({ ...c, players: c.players.map((p) => (p.id === id ? edit(p) : p)) })) };
}
const sorted = <T>(xs: T[], key: (x: T) => number): T[] => xs.slice().sort((a, b) => key(a) - key(b));
const plain = (p: LeaguePlayer): boolean => p.contract !== null && p.contract.clause === null && !p.contract.years.some((y) => y.clause !== null) && p.expiring !== true;
/** A man of the club with no clause, in the group, the most expensive first. */
const menOf = (s: LeagueState, id: string, g: 'F' | 'D' | 'G'): LeaguePlayer[] => sorted(club(s, id).players.filter((p) => plain(p) && groupOf(p.position) === g), (p) => -hitOf(p));
/** A club that may take one more man of the group and a hit of `hit` (not `not`), and is not asked to give anything back. */
function takerOf(s: LeagueState, p: LeaguePlayer, keep?: 0.25 | 0.5, not: string[] = []): string {
  const from = holder(s, p.id);
  for (const c of [...s.clubs].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (c.id === from || not.includes(c.id)) continue;
    if (cannotTrade(s, deal(from, c.id, [asP(p, keep)])) === null) return c.id;
  }
  throw new Error('no taker');
}

/** A club (not `not`) that has room for one more man of the group. */
const looseClub = (s: LeagueState, g: 'F' | 'D' | 'G', not: string[]): ClubState => s.clubs.find((c) => !not.includes(c.id) && count(c, g) < LIMIT[g] && count(c, g) > 0)!;
/** The same state with the man's contract running through `through` at the same hit every season. */
function runThrough(s: LeagueState, id: string, through: string): LeagueState {
  const edit = (p: LeaguePlayer): LeaguePlayer => {
    const c = p.contract!, years = [];
    for (let label = s.season; label <= through; label = nextSeasonLabel(label)) years.push({ season: label, capHit: c.capHit, salary: c.capHit, clause: null });
    return { ...p, contract: { ...c, through, clause: null, years } };
  };
  return { ...s, clubs: s.clubs.map((c) => ({ ...c, players: c.players.map((p) => (p.id === id ? edit(p) : p)) })) };
}

let st: LeagueState;
let summer: LeagueState;
let resign: LeagueState;
beforeAll(() => {
  st = mk();
  const ended = simUntil(mk(), fakeSim(), 'end');
  summer = openSummer(ended);
  resign = draftSim(setDraftAuto(summer, true), 'end');
}, 240000);

describe('the stored cap', () => {
  it('a new league with trades stores the cap the rules use', () => {
    for (const c of st.clubs) {
      const fresh = club(recap(st, c.id), c.id).cap;
      expect(c.cap).toEqual(fresh);
      expect(c.cap.dead).toBe(0);
    }
    const plainLeague = newLeague(leagueFile(), 'VAN', 3, { growth: true, prospects: file, market: true });
    for (const c of plainLeague.clubs) expect(c.cap).toEqual(leagueFile().clubs.find((x) => x.id === c.id)!.cap);
  });
});

describe('the window', () => {
  it('the deadline is the first Friday of March', () => {
    expect(addDays(st.start, deadlineDay(st))).toBe('2027-03-05');
    expect(tradeOpen({ ...st, day: 0 })).toBe(true);
    expect(tradeOpen({ ...st, day: deadlineDay(st) })).toBe(true);
    expect(tradeOpen({ ...st, day: deadlineDay(st) + 1 })).toBe(false);
    expect(tradeOpen({ ...st, day: deadlineDay(st) + 20, phase: 'playoffs' })).toBe(false);
    expect(tradeOpen({ ...st, day: 200, phase: 'done' })).toBe(false);
    expect(summer.offseason).not.toBeNull();
    expect(tradeOpen(summer)).toBe(true);
    // The next season's deadline is the first Friday of March of 2028.
    expect(addDays('2027-10-07', deadlineDay({ ...st, season: '2027-28', start: '2027-10-07' }))).toBe('2028-03-03');
  });
  it('a league without trades', () => {
    const plainLeague = newLeague(leagueFile(), 'VAN', 3, { growth: true, prospects: file, market: true });
    expect(tradeOpen(plainLeague)).toBe(false);
    const p = club(plainLeague, 'VAN').players[0]!;
    expect(() => makeTrade(plainLeague, deal('VAN', 'TOR', [asP(p)]))).toThrow('Window closed');
    expect(cannotTrade(plainLeague, deal('VAN', 'TOR', [asP(p)]))).toBe('Window closed');
  });
});

describe('the rules of a deal', () => {
  const v = (s: LeagueState) => menOf(s, 'VAN', 'F')[0]!;

  it('Window closed', () => {
    const p = menOf(st, 'VAN', 'F')[3]!;
    expect(cannotTrade({ ...st, day: deadlineDay(st) + 1 }, deal('VAN', 'TOR', [asP(p)]))).toBe('Window closed');
    expect(cannotTrade({ ...st, phase: 'playoffs' }, deal('VAN', 'TOR', [asP(p)]))).toBe('Window closed');
  });
  it('Same team', () => {
    expect(cannotTrade(st, deal('VAN', 'VAN', [asP(v(st))]))).toBe('Same team');
  });
  it('Nothing to trade', () => {
    expect(cannotTrade(st, deal('VAN', 'TOR', [], []))).toBe('Nothing to trade');
  });
  it('Too many pieces', () => {
    const six = picksOf(st, 'VAN').slice(0, 6).map((x) => ({ kind: 'pick' as const, year: x.year, round: x.round, original: x.original }));
    expect(six).toHaveLength(6);
    expect(cannotTrade(st, deal('VAN', 'TOR', six))).toBe('Too many pieces');
    expect(cannotTrade(st, deal('VAN', 'TOR', [], six))).toBe('Too many pieces');
    expect(cannotTrade(st, deal('VAN', 'TOR', six.slice(0, 5)))).toBeNull();
  });
  it('Not his', () => {
    const mine = menOf(st, 'VAN', 'F')[3]!, theirs = menOf(st, 'TOR', 'F')[3]!;
    expect(cannotTrade(st, deal('VAN', 'TOR', [asP(theirs)]))).toBe('Not his');
    expect(cannotTrade(st, deal('VAN', 'TOR', [], [asP(mine)]))).toBe('Not his');
    expect(cannotTrade(st, deal('VAN', 'TOR', [asP(mine), asP(mine)]))).toBe('Not his');
    expect(cannotTrade(st, deal('VAN', 'TOR', [{ kind: 'player', id: 'nobody' }]))).toBe('Not his');
    // A pick the other team owns, a pick that is in no list.
    const other = picksOf(st, 'TOR')[0]!;
    expect(cannotTrade(st, deal('VAN', 'TOR', [{ kind: 'pick', year: other.year, round: other.round, original: other.original }]))).toBe('Not his');
    expect(cannotTrade(st, deal('VAN', 'TOR', [{ kind: 'pick', year: 2040, round: 1, original: 'VAN' }]))).toBe('Not his');
    // Prospects: not held, held by the other team, unknown, not picked by anyone.
    const pv = st.prospects!.find((x) => x.club === 'VAN')!, pt = st.prospects!.find((x) => x.club === 'TOR')!;
    const free = st.prospects!.find((x) => x.club === null)!;
    expect(cannotTrade(st, deal('VAN', 'TOR', [{ kind: 'prospect', id: pt.id }]))).toBe('Not his');
    expect(cannotTrade(st, deal('VAN', 'TOR', [{ kind: 'prospect', id: free.id }]))).toBe('Not his');
    expect(cannotTrade(st, deal('VAN', 'TOR', [{ kind: 'prospect', id: 'none' }]))).toBe('Not his');
    expect(cannotTrade(st, deal('VAN', 'TOR', [{ kind: 'prospect', id: pv.id }]))).toBeNull();
    // `keep` on anything but a player.
    expect(cannotTrade(st, deal('VAN', 'TOR', [{ kind: 'prospect', id: pv.id, keep: 0.5 } as never]))).toBe('Not his');
    // A free agent is nobody's.
    const fa = { player: mine, from: 'VAN', ask: { years: 1, capHit: 1_000_000 }, day: 0 };
    const pooled: LeagueState = { ...st, freeAgents: [fa], clubs: st.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.filter((p) => p.id !== mine.id) } : c)) };
    expect(cannotTrade(pooled, deal('VAN', 'TOR', [asP(mine)]))).toBe('Not his');
  });
  it('a pick already used is Not his', () => {
    const d = draftSim(setDraftAuto(summer, true), 'next');
    const first = d.draft!.picks[0]!;
    expect(first.prospect).not.toBeNull();
    const original = first.from ?? first.club;
    expect(cannotTrade(d, deal(first.club, first.club === 'TOR' ? 'VAN' : 'TOR', [{ kind: 'pick', year: d.draft!.year, round: 1, original }]))).toBe('Not his');
  });
  it('His contract is ending', () => {
    const gone = club(summer, 'VAN').players.find((p) => p.expiring === true)!;
    expect(cannotTrade(summer, deal('VAN', 'TOR', [asP(gone)]))).toBe('His contract is ending');
    expect(cannotTrade(summer, deal('VAN', 'TOR', [], []))).toBe('Nothing to trade');
    const theirs = club(summer, 'TOR').players.find((p) => p.expiring === true)!;
    expect(cannotTrade(summer, deal('VAN', 'TOR', [], [asP(theirs)]))).toBe('His contract is ending');
    // In the season an ending contract is a rental.
    const rental = menOf(st, 'VAN', 'F').find((p) => p.contract!.through === st.season)!;
    expect(rental).toBeDefined();
    expect(cannotTrade(st, deal('VAN', takerOf(st, rental), [asP(rental)]))).toBeNull();
  });
  it('Cannot go straight back', () => {
    const a = menOf(st, 'VAN', 'F')[5]!, b = menOf(st, 'TOR', 'F').find((p) => Math.abs(hitOf(p) - hitOf(a)) < 400_000)!;
    const s1 = makeTrade(st, deal('VAN', 'TOR', [asP(a)], [asP(b)]));
    expect(cannotTrade(s1, deal('TOR', 'VAN', [asP(a)]))).toBe('Cannot go straight back');
    expect(cannotTrade(s1, deal('VAN', 'TOR', [asP(b)]))).toBe('Cannot go straight back');
    expect(cannotTrade(s1, deal('TOR', 'VAN', [], [asP(b)]))).toBe('Cannot go straight back');
    // A third team is fine, and last season's trade is no bar.
    const third = takerOf(s1, a, undefined, ['VAN']);
    expect(cannotTrade(s1, deal('TOR', third, [asP(a)]))).not.toBe('Cannot go straight back');
    expect(cannotTrade({ ...s1, season: '2027-28' }, deal('TOR', 'VAN', [asP(a)]))).not.toBe('Cannot go straight back');
  });
  it('Kept too often', () => {
    const free = (x: LeagueState) => club(x, 'VAN').players.filter((p) => plain(p) && hitOf(p) < 3_000_000 && groupOf(p.position) === 'F');
    let s = st;
    const used: string[] = [];
    for (let i = 0; i < 3; i++) {
      const p = free(s)[0]!;
      const to = takerOf(s, p, 0.25, ['VAN']);
      expect(cannotTrade(s, deal('VAN', to, [asP(p, 0.25)]))).toBeNull();
      s = makeTrade(s, deal('VAN', to, [asP(p, 0.25)]));
      used.push(p.id);
    }
    expect(club(s, 'VAN').deadMoney!.filter((d) => d.kept === true)).toHaveLength(3);
    const fourth = free(s)[0]!;
    const t4 = takerOf(s, fourth);
    expect(cannotTrade(s, deal('VAN', t4, [asP(fourth, 0.25)]))).toBe('Kept too often');
    // Without keeping salary the fourth goes freely.
    expect(cannotTrade(s, deal('VAN', t4, [asP(fourth)]))).toBeNull();
    // A contract already kept cannot be kept again, by his new team.
    const p0 = man(s, used[0]!);
    const at = holder(s, p0.id);
    const onward = takerOf(s, p0, undefined, ['VAN', at]);
    expect(cannotTrade(s, deal(at, onward, [asP(p0, 0.25)]))).toBe('Kept too often');
    expect(cannotTrade(s, deal(at, onward, [asP(p0)]))).toBeNull();
    // Kept in one deal count together: two kept with two already kept is one too many.
    const s2 = makeTrade(st, deal('VAN', takerOf(st, free(st)[0]!, 0.25, ['VAN']), [asP(free(st)[0]!, 0.25)]));
    const [x, y] = free(s2);
    expect(cannotTrade(s2, deal('VAN', takerOf(s2, x!), [asP(x!, 0.25), asP(y!, 0.25)]))).not.toBe('Kept too often');
    const s2b = makeTrade(s2, deal('VAN', takerOf(s2, x!, 0.25, ['VAN']), [asP(x!, 0.25)]));
    const [z, w] = free(s2b);
    expect(cannotTrade(s2b, deal('VAN', takerOf(s2b, z!), [asP(z!, 0.25), asP(w!, 0.25)]))).toBe('Kept too often');
  });
  it('He will not waive', () => {
    const holderOf = (c: string) => club(st, c).players.find((p) => p.contract!.clause === 'NMC' && p.contract!.years.every((y) => y.clause === 'NMC'))!;
    const star = holderOf('VAN');
    const own = directionOf(st, 'VAN');
    for (const c of st.clubs) {
      if (c.id === 'VAN') continue;
      const d = directionOf(st, c.id);
      const want = d === 'contending' || (d === 'bubble' && (own === 'retooling' || own === 'rebuilding'));
      expect(waives(st, star, c.id), `${star.name} to ${c.id} (${d}, own ${own})`).toBe(want);
    }
    const no = st.clubs.find((c) => c.id !== 'VAN' && !waives(st, star, c.id))!;
    const yes = st.clubs.find((c) => c.id !== 'VAN' && waives(st, star, c.id))!;
    expect(cannotTrade(st, deal('VAN', no.id, [asP(star)]))).toBe('He will not waive');
    expect(cannotTrade(st, deal('VAN', yes.id, [asP(star)]))).not.toBe('He will not waive');
    // A man with no clause waives everywhere; the other team's man is asked too.
    expect(waives(st, menOf(st, 'VAN', 'F')[0]!, no.id)).toBe(true);
    expect(cannotTrade(st, deal(no.id, 'VAN', [], [asP(star)]))).not.toBeNull();
  });
  it('No roster room', () => {
    // A team with three goalies takes a fourth.
    const full = st.clubs.find((c) => count(c, 'G') === LIMIT.G && c.id !== 'VAN')!;
    const g = menOf(st, 'VAN', 'G')[0]!;
    expect(cannotTrade(st, deal('VAN', full.id, [asP(g)]))).toBe('No roster room');
    // Forwards: a team at the limit takes one more.
    const filled = (c: ClubState): ClubState => ({ ...c, players: [...c.players, ...menOf(st, 'VAN', 'F').slice(0, LIMIT.F - count(c, 'F')).map((p, i) => ({ ...p, id: `extra${i}` }))] });
    const extra: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === 'TOR' ? filled(c) : c)) };
    expect(count(club(extra, 'TOR'), 'F')).toBe(LIMIT.F);
    const out = menOf(extra, 'VAN', 'F')[0]!;
    expect(cannotTrade(extra, deal('VAN', 'TOR', [asP(out)]))).toBe('No roster room');
    // One for one is fine.
    expect(cannotTrade(extra, deal('VAN', 'TOR', [asP(out)], [asP(menOf(extra, 'TOR', 'F')[0]!)]))).not.toBe('No roster room');
  });
  it('Too few to dress', () => {
    const thin = st.clubs.find((c) => count(c, 'G') === 2 && c.id !== 'VAN')!;
    const g = thin.players.find((p) => p.position === 'G' && plain(p))!;
    const taker = looseClub(st, 'G', [thin.id]);
    expect(cannotTrade(st, deal(thin.id, taker.id, [asP(g)]))).toBe('Too few to dress');
    // Forwards: twelve are needed.
    const cut: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === 'TOR' ? { ...c, players: c.players.filter((p) => groupOf(p.position) !== 'F').concat(c.players.filter((p) => groupOf(p.position) === 'F').slice(0, 12)) } : c)) };
    expect(count(club(cut, 'TOR'), 'F')).toBe(12);
    expect(cannotTrade(cut, deal('TOR', looseClub(cut, 'F', ['TOR']).id, [asP(club(cut, 'TOR').players.find((p) => groupOf(p.position) === 'F' && plain(p))!)]))).toBe('Too few to dress');
    // In the summer there is no dressing minimum.
    const gs = summer.clubs.find((c) => count(c, 'G') === 2 && c.id !== 'VAN' && c.players.some((p) => p.position === 'G' && plain(p)))!;
    expect(gs).toBeDefined();
    const gm = gs.players.find((p) => p.position === 'G' && plain(p))!;
    expect(cannotTrade(summer, deal(gs.id, looseClub(summer, 'G', [gs.id]).id, [asP(gm)]))).toBeNull();
  });
  it('a team over a limit may swap but not add', () => {
    const fat: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === 'TOR' ? { ...c, players: [...c.players, ...menOf(st, 'VAN', 'F').slice(0, 18 - count(c, 'F')).map((p, i) => ({ ...p, id: `fat${i}` }))] } : c)) };
    expect(count(club(fat, 'TOR'), 'F')).toBe(18);
    const out = menOf(fat, 'TOR', 'F').find((p) => !p.id.startsWith('fat'))!;
    const inn = menOf(fat, 'VAN', 'F').find((p) => cannotTrade(fat, deal('TOR', 'VAN', [asP(out)], [asP(p)])) === null);
    expect(inn).toBeDefined();
    expect(cannotTrade(fat, deal('TOR', 'VAN', [asP(menOf(fat, 'TOR', 'D')[0]!)], [asP(menOf(fat, 'VAN', 'F')[0]!)]))).toBe('No roster room');
    // Taking one more forward is refused.
    expect(cannotTrade(fat, deal('VAN', 'TOR', [asP(menOf(fat, 'VAN', 'F')[0]!)]))).toBe('No roster room');
  });
  it('an unknown team is Not his', () => {
    expect(cannotTrade(st, deal('VAN', 'XXX', [asP(menOf(st, 'VAN', 'F')[0]!)]))).toBe('Not his');
  });
  it('Over the cap', () => {
    const upper = upperFor(st);
    const to = st.clubs.find((c) => c.id !== 'VAN' && count(c, 'F') < LIMIT.F && capNext(st, c.id) < upper - 3_000_000)!;
    const room = upper - capNext(st, to.id);
    const m = menOf(st, 'VAN', 'F')[2]!;
    const exact = withContract(st, m.id, { capHit: room });
    const over = withContract(st, m.id, { capHit: room + 1 });
    expect(cannotTrade(exact, deal('VAN', to.id, [asP(m)]))).toBeNull();
    expect(cannotTrade(over, deal('VAN', to.id, [asP(m)]))).toBe('Over the cap');
    // Kept salary is on the old team's cap: keeping half takes the hit under the limit for the taker.
    expect(cannotTrade(withContract(st, m.id, { capHit: room * 2 }), deal('VAN', to.id, [asP(m, 0.5)]))).toBeNull();
    // A team over the cap that sheds salary, or stays equal, is not refused for it.
    const crowded: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === to.id ? { ...c, deadMoney: [{ id: 'x', name: 'x', hit: room + 5_000_000, through: st.season }] } : c)) };
    expect(capNext(crowded, to.id)).toBeGreaterThan(upper);
    const shed = menOf(crowded, to.id, 'F')[0]!;
    const other = takerOf(crowded, shed, undefined, ['VAN']);
    expect(cannotTrade(crowded, deal(to.id, other, [asP(shed)]))).toBeNull();
    const cheaper = menOf(crowded, other, 'F').find((p) => hitOf(p) < hitOf(shed) && hitOf(p) > 0)!;
    expect(cannotTrade(crowded, deal(to.id, other, [asP(shed)], [asP(cheaper)]))).toBeNull();
    expect(cannotTrade(crowded, deal(other, to.id, [asP(cheaper)], [asP(menOf(crowded, to.id, 'F')[menOf(crowded, to.id, 'F').length - 1]!)]))).toBe('Over the cap');
  });
  it('the summer counts next season, with what the GM holds back', () => {
    const s = resign;
    expect(s.market!.step).toBe('resign');
    expect(gmHeld(s)).toBeGreaterThan(0);
    const upper = upperFor(s);
    expect(upper).toBe(nextUpper(s));
    const m = club(s, 'TOR').players.find((p) => plain(p) && groupOf(p.position) === 'F' && p.expiring !== true)!;
    const room = upper - capNext(s, 'VAN') - gmHeld(s);
    expect(room).toBeGreaterThan(0);
    const into = (hit: number) => cannotTrade(withContract(s, m.id, { capHit: hit }), deal('TOR', 'VAN', [asP(m)]));
    expect(into(Math.floor(room / 2))).toBeNull();
    // His team holds back room for its own men: a hit that fits without it is refused with it.
    const free = upper - capNext(s, 'VAN');
    expect(free).toBeGreaterThan(room + 10_000_000);
    expect(into(free - 1_000_000)).toBe('Over the cap');
    expect(into(room + 5_000_000)).toBe('Over the cap');
    // The boundary is where the cap after the deal (with what is held after it) meets the limit.
    let lo = 0, hi = free;
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (into(mid) === null) lo = mid; else hi = mid; }
    expect(lo).toBeGreaterThanOrEqual(room);
    expect(lo).toBeLessThan(room + 3_000_000);
  });
  it('a legal deal is null', () => {
    const a = menOf(st, 'VAN', 'F')[6]!, b = menOf(st, 'TOR', 'F').find((p) => Math.abs(hitOf(p) - hitOf(a)) < 300_000)!;
    expect(cannotTrade(st, deal('VAN', 'TOR', [asP(a)], [asP(b)]))).toBeNull();
    const gift = menOf(st, 'VAN', 'F')[9]!;
    expect(cannotTrade(st, deal('VAN', takerOf(st, gift), [asP(gift)]))).toBeNull();
  });
});

describe('clauses', () => {
  it('a full no-move man refuses a rebuilding team and accepts a contender', () => {
    const star = st.clubs.flatMap((c) => c.players).find((p) => p.contract!.clause === 'NMC' && p.contract!.years.every((y) => y.clause === 'NMC'))!;
    const at = holder(st, star.id);
    const ds = st.clubs.filter((c) => c.id !== at).map((c) => ({ id: c.id, d: directionOf(st, c.id) }));
    const reb = ds.find((x) => x.d === 'rebuilding'), con = ds.find((x) => x.d === 'contending');
    expect(reb).toBeDefined();
    expect(con).toBeDefined();
    expect(waives(st, star, reb!.id)).toBe(false);
    expect(waives(st, star, con!.id)).toBe(true);
    expect(cannotTrade(st, deal(at, reb!.id, [asP(star)]))).toBe('He will not waive');
    expect(cannotTrade(st, deal(at, con!.id, [asP(star)]))).not.toBe('He will not waive');
    // A man with a no-trade clause is asked the same.
    const ntc = st.clubs.flatMap((c) => c.players).find((p) => p.contract!.clause === 'NTC' && p.contract!.years.every((y) => y.clause === 'NTC'))!;
    const own = directionOf(st, holder(st, ntc.id));
    for (const c of st.clubs) {
      if (c.id === holder(st, ntc.id)) continue;
      const d = directionOf(st, c.id);
      expect(waives(st, ntc, c.id)).toBe(d === 'contending' || (d === 'bubble' && (own === 'retooling' || own === 'rebuilding')));
    }
    // A clause that ends before this season does not count: the season's entry rules.
    const eased = { ...star, contract: { ...star.contract!, clause: 'NMC' as const, years: star.contract!.years.map((y) => ({ ...y, clause: null })) } };
    expect(waives(st, eased, reb!.id)).toBe(true);
    expect(noGo(st, star)).toEqual([]);
  });
  it('a modified one refuses exactly his ten', () => {
    const m = st.clubs.flatMap((c) => c.players).find((p) => p.contract!.clause === 'M-NTC' && p.contract!.years.every((y) => y.clause === 'M-NTC'))!;
    const at = holder(st, m.id);
    const list = noGo(st, m);
    expect(list).toHaveLength(10);
    expect(new Set(list).size).toBe(10);
    for (const id of list) expect(cannotTrade(st, deal(at, id, [asP(m)]))).toBe('He will not waive');
    for (const c of st.clubs) if (c.id !== at && !list.includes(c.id)) { expect(waives(st, m, c.id)).toBe(true); expect(cannotTrade(st, deal(at, c.id, [asP(m)]))).not.toBe('He will not waive'); }
    // The list is the same wherever he plays: after he is traded, after a save and a load, and on every call.
    const away = takerOf(st, m, undefined, [at]);
    const moved = makeTrade(st, deal(at, away, [asP(m)]));
    expect(noGo(moved, man(moved, m.id))).toEqual(list);
    const back = loadFromJson(saveToJson(st));
    expect(noGo(back, man(back, m.id))).toEqual(list);
    expect(noGo(st, m)).toEqual(list);
    // A new contract (a different last season) draws a new list.
    const renewed = withContract(st, m.id, { through: '2031-32' });
    expect(noGo(renewed, man(renewed, m.id))).not.toEqual(list);
    // No clause, no list.
    expect(noGo(st, menOf(st, at, 'F')[0]!)).toEqual([]);
  });
});

describe('carrying a trade out', () => {
  it('a trade moves everything', () => {
    const a = menOf(st, 'VAN', 'F')[4]!;
    const b = menOf(st, 'TOR', 'F').find((p) => Math.abs(hitOf(p) - hitOf(a)) < 300_000)!;
    const pr = st.prospects!.find((x) => x.club === 'VAN')!;
    const pk = picksOf(st, 'TOR')[3]!;
    const d = deal('VAN', 'TOR', [asP(a), { kind: 'prospect', id: pr.id }], [asP(b), { kind: 'pick', year: pk.year, round: pk.round, original: pk.original }]);
    expect(cannotTrade(st, d)).toBeNull();
    const before = JSON.stringify(st);
    const s1 = makeTrade(st, d);
    expect(JSON.stringify(st)).toBe(before);
    expect(s1).not.toBe(st);
    expect(club(s1, 'VAN').players.map((p) => p.id)).toContain(b.id);
    expect(club(s1, 'VAN').players.map((p) => p.id)).not.toContain(a.id);
    expect(club(s1, 'TOR').players.map((p) => p.id)).toContain(a.id);
    expect(club(s1, 'TOR').players.map((p) => p.id)).not.toContain(b.id);
    expect(man(s1, a.id).contract).toEqual(a.contract);
    expect(s1.prospects!.find((x) => x.id === pr.id)!.club).toBe('TOR');
    expect(ownerOf(s1, pk.year, pk.round, pk.original)).toBe('VAN');
    expect(picksOf(s1, 'VAN')).toHaveLength(picksOf(st, 'VAN').length + 1);
    // Both caps equal a fresh sum.
    for (const id of ['VAN', 'TOR']) {
      const c = club(s1, id);
      const hit = c.players.reduce((n, p) => n + p.contract!.capHit, 0);
      expect(c.cap).toEqual({ hit, dead: 0, space: upperFor(s1) - hit });
    }
    // The record, the list and who he came from.
    const rec = s1.trade!.done[0]!;
    expect(s1.trade!.done).toHaveLength(1);
    expect(s1.trade!.next).toBe(2);
    expect(saveToJson(loadFromJson(saveToJson(s1)))).toBe(saveToJson(s1));
    expect(rec).toMatchObject({ id: 1, day: 0, date: st.start, season: st.season, from: 'VAN', to: 'TOR' });
    expect(rec.gives).toEqual([{ kind: 'player', id: a.id, text: a.name }, { kind: 'prospect', id: pr.id, text: pr.name }]);
    expect(rec.gets).toEqual([{ kind: 'player', id: b.id, text: b.name }, { kind: 'pick', text: `${pk.year} ${ordinal(pk.round)} (${pk.original})` }]);
    expect(s1.trade!.got[a.id]).toEqual({ from: 'VAN', day: 0, season: st.season });
    expect(s1.trade!.got[b.id]).toEqual({ from: 'TOR', day: 0, season: st.season });
    // The news, once for each team.
    const line = `${club(st, 'VAN').name} trade ${a.name}, ${pr.name} to ${club(st, 'TOR').name} for ${b.name}, ${pk.year} ${ordinal(pk.round)}`;
    const items = s1.news.filter((n) => n.kind === 'trade');
    expect(items.map((n) => n.text)).toEqual([line]);
    expect(items[0]!.club).toBe('VAN');
    // Between two computer teams the item belongs to the team that gives.
    const c1 = menOf(st, 'TOR', 'F')[3]!;
    const cc = makeTrade(st, deal('TOR', takerOf(st, c1, undefined, ['VAN', 'TOR']), [asP(c1)]));
    expect(cc.news.filter((n) => n.kind === 'trade').map((n) => n.club)).toEqual(['TOR']);
    // One for one: each stored cap moves by exactly the difference of the two hits.
    for (const [id, delta] of [['VAN', hitOf(b) - hitOf(a)], ['TOR', hitOf(a) - hitOf(b)]] as const) {
      expect(club(s1, id).cap.hit).toBe(club(st, id).cap.hit + delta);
      expect(club(s1, id).cap.dead).toBe(club(st, id).cap.dead);
      expect(club(s1, id).cap.space).toBe(club(st, id).cap.space - delta);
    }
    expect(line).not.toMatch(/club/i);
    // A one-sided deal reads "nothing".
    const gift = menOf(st, 'VAN', 'F')[10]!;
    const s2 = makeTrade(st, deal('VAN', takerOf(st, gift), [asP(gift)]));
    expect(s2.news.find((n) => n.kind === 'trade')!.text).toMatch(/ for future considerations$/);
    expect(s2.news.find((n) => n.kind === 'trade')!.text).not.toMatch(/club/);
  });
  it('the rules refuse a trade that is not legal', () => {
    expect(() => makeTrade(st, deal('VAN', 'VAN', [asP(menOf(st, 'VAN', 'F')[0]!)]))).toThrow('Same team');
    expect(() => makeTrade({ ...st, day: deadlineDay(st) + 1 }, deal('VAN', 'TOR', [asP(menOf(st, 'VAN', 'F')[0]!)]))).toThrow('Window closed');
  });
  it('assetText names things', () => {
    const p = menOf(st, 'VAN', 'F')[0]!;
    expect(assetText(st, asP(p))).toBe(p.name);
    expect(assetText(st, { kind: 'pick', year: 2028, round: 3, original: 'TOR' })).toBe('2028 3rd (TOR)');
    expect(() => assetText(st, { kind: 'player', id: 'nobody' })).toThrow('Gone');
  });

  it('nothing of him is left behind', () => {
    const c0 = club(st, 'VAN');
    const team = coachSetup(c0, { backToBack: false, gameSeed: 0 });
    const star = team.lines.forwards[0]!.map((id) => man(st, id)).find((p) => plain(p))!;
    const slot = team.lines.forwards[0]!.indexOf(star.id);
    expect(slot).toBeGreaterThanOrEqual(0);
    const units = JSON.parse(JSON.stringify(clubUnits(c0))) as NonNullable<ClubState['units']>;
    units.powerPlay[0]![0] = star.id;
    const mine: LeagueState = {
      ...st,
      clubs: st.clubs.map((c) => (c.id === 'VAN'
        ? { ...c, lines: team.lines, units, goalie: team.lines.goalie, scratches: [star.id], locks: { [lockKey('powerPlay', 0, 0)]: star.id, [lockKey('forwards', 1, 1)]: star.id } }
        : c)),
    };
    const to = takerOf(mine, star);
    const after = makeTrade(mine, deal('VAN', to, [asP(star)]));
    const v = club(after, 'VAN');
    expect(JSON.stringify([v.lines, v.units, v.goalie, v.scratches, v.locks])).not.toContain(star.id);
    expect(v.players.some((p) => p.id === star.id)).toBe(false);
    expect(v.lines!.forwards[0]![slot]).toBe('');
    const hole = after.news.find((n) => n.kind === 'lineup' && n.text.includes(star.name));
    expect(hole).toBeDefined();
    expect(hole!.club).toBe('VAN');
    expect(hole!.text).toContain('traded');
    // The next game is played without a throw, by a line-up the coach filled.
    const next = simUntil(after, fakeSim(), 'nextUserGame');
    expect(next.results[Object.keys(next.results)[0]!]).toBeDefined();
    expect(simDay(next, fakeSim())).toBeDefined();
    // A goalie: his choice and his slot.
    const g = menOf(mine, 'VAN', 'G').find((x) => x.id === team.lines.goalie) ?? menOf(mine, 'VAN', 'G')[0]!;
    if (count(c0, 'G') >= 3) {
      const withG: LeagueState = { ...mine, clubs: mine.clubs.map((c) => (c.id === 'VAN' ? { ...c, goalie: g.id, lines: { ...c.lines!, goalie: g.id } } : c)) };
      const gone = makeTrade(withG, deal('VAN', takerOf(withG, g), [asP(g)]));
      expect(JSON.stringify([club(gone, 'VAN').lines, club(gone, 'VAN').goalie])).not.toContain(g.id);
      expect(club(gone, 'VAN').goalie).toBeNull();
    }
    // A computer team's coach fills its lines: nothing to tell.
    const other = menOf(st, 'TOR', 'F')[3]!;
    const s3 = makeTrade(st, deal('TOR', takerOf(st, other, undefined, ['TOR']), [asP(other)]));
    expect(s3.news.filter((n) => n.kind === 'lineup')).toHaveLength(0);
  });

  it('kept salary', () => {
    const cands = club(st, 'VAN').players.filter((p) => plain(p) && hitOf(p) > 1_000_000 && groupOf(p.position) === 'F');
    const m = cands.find((p) => p.contract!.through === st.season)!;
    const base = runThrough(st, m.id, '2028-29');
    const short = cands.find((p) => p.id !== m.id)!;
    expect(short.contract!.through).toBe(st.season);
    const mm = man(base, m.id);
    expect(mm.contract!.years).toHaveLength(3);
    const to = takerOf(base, mm, 0.5);
    const s1 = makeTrade(base, deal('VAN', to, [asP(mm, 0.5)]));
    const n = man(s1, m.id).contract!;
    expect(n.capHit).toBe(Math.round(hitOf(mm) * 0.5));
    expect(n.kept).toBe(0.5);
    expect(n.years.map((y) => y.capHit)).toEqual(mm.contract!.years.map((y) => Math.round(y.capHit * 0.5)));
    const dead = club(s1, 'VAN').deadMoney!.find((d) => d.id === m.id)!;
    expect(dead).toEqual({ id: m.id, name: m.name, hit: hitOf(mm) - n.capHit, through: '2028-29', kept: true });
    // The old team's cap counts it, and the new team's counts his reduced hit.
    expect(club(s1, 'VAN').cap.dead).toBe(dead.hit);
    expect(club(s1, 'VAN').cap.hit).toBe(club(base, 'VAN').players.reduce((a, p) => a + hitOf(p), 0) - hitOf(mm));
    expect(capNext(s1, to)).toBe(capNext(base, to) + n.capHit);
    expect(capNext(s1, 'VAN')).toBe(capNext(base, 'VAN') - n.capHit);
    expect(s1.trade!.done[0]!.gives[0]!.keep).toBe(0.5);
    expect(s1.news.find((x) => x.kind === 'trade')!.text).toContain(`${m.name} (50% kept)`);
    // A kept contract cannot be kept again.
    expect(cannotTrade(s1, deal(to, takerOf(s1, man(s1, m.id), undefined, ['VAN', to]), [asP(man(s1, m.id), 0.25)]))).toBe('Kept too often');
    // A second kept contract, on a deal that ends with the season.
    const toShort = takerOf(s1, short, 0.25, [to]);
    const s2 = makeTrade(s1, deal('VAN', toShort, [asP(short, 0.25)]));
    expect(club(s2, 'VAN').deadMoney!.filter((d) => d.kept === true).map((d) => d.id).sort()).toEqual([m.id, short.id].sort());
    // Next season the first entry is still counted; the one that ended with the season is gone.
    const open = openSummer(simUntil(s2, fakeSim(), 'end'));
    expect(club(open, 'VAN').deadMoney!.filter((d) => d.kept === true).map((d) => d.id)).toEqual([m.id]);
    const heldMen = club(open, 'VAN').players.reduce((a, p) => a + (p.expiring === true ? 0 : p.contract!.capHit), 0);
    expect(capNext(open, 'VAN')).toBe(heldMen + dead.hit);
    const ready = startNextSeason(marketSim(draftSim(setDraftAuto(open, true), 'end'), { staff: true }));
    expect(club(ready, 'VAN').deadMoney!.some((d) => d.id === m.id && d.kept === true)).toBe(true);
    expect(man(ready, m.id).contract!.kept).toBe(0.5);
    expect(man(ready, m.id).contract!.capHit).toBe(n.years[1]!.capHit);
    expect(club(ready, 'VAN').cap.dead).toBeGreaterThanOrEqual(dead.hit);
  }, 240000);

  it('a buy-out after a kept trade', () => {
    const m0 = club(st, 'VAN').players.find((p) => plain(p) && hitOf(p) > 2_000_000 && groupOf(p.position) === 'F')!;
    const base = runThrough(st, m0.id, '2028-29');
    const m = man(base, m0.id);
    const to = takerOf(base, m, 0.5);
    const s1 = makeTrade(base, deal('VAN', to, [asP(m, 0.5)]));
    const reduced = man(s1, m.id);
    const cost = buyOutOf(s1, reduced);
    const full = buyOutOf(base, m);
    expect(cost.hit).toBeLessThan(full.hit);
    expect(cost.hit).toBeGreaterThan(0);
    const oldTeam = club(s1, 'VAN').deadMoney;
    const s2 = releaseWithDeadMoney(s1, to, m.id);
    expect(club(s2, to).deadMoney!.find((d) => d.id === m.id)).toMatchObject({ hit: cost.hit, through: cost.through });
    expect(club(s2, 'VAN').deadMoney).toEqual(oldTeam);
    expect(oldTeam!.find((d) => d.id === m.id)).toMatchObject({ kept: true });
  });

  it('his stats row follows him', () => {
    const played = simUntil(mk(), fakeSim(), { date: addDays(st.start, 50) });
    const rows = played.stats.regular.skaters;
    const sk = club(played, 'VAN').players.filter((p) => plain(p) && groupOf(p.position) === 'F' && (rows[p.id]?.gp ?? 0) >= 15 && p.overall >= 78);
    expect(sk.length).toBeGreaterThan(0);
    const m = sk[0]!;
    const g0 = rows[m.id]!.gp;
    const to = takerOf(played, m);
    const s1 = makeTrade(played, deal('VAN', to, [asP(m)]));
    const row = s1.stats.regular.skaters[m.id]!;
    expect(row.club).toBe(to);
    expect(row.teams).toEqual(['VAN']);
    expect(row.gp).toBe(g0);
    expect(played.stats.regular.skaters[m.id]!.club).toBe('VAN');
    expect(played.stats.regular.skaters[m.id]!.teams).toBeUndefined();
    let s = s1;
    const start = s.records[to]!.gp;
    const sim = fakeSim();
    let guard = 0;
    while (s.records[to]!.gp < start + 5 && guard++ < 40) s = simDay(s, sim);
    expect(s.records[to]!.gp).toBe(start + 5);
    const after = s.stats.regular.skaters[m.id]!;
    expect(Object.keys(s.stats.regular.skaters).filter((id) => id === m.id)).toHaveLength(1);
    expect(after.club).toBe(to);
    expect(after.teams).toEqual(['VAN']);
    expect(after.gp).toBe(g0 + 5);
    // The season's line in the career books lists both teams.
    expect(seasonLines(s)[m.id]!.r[0]![1]).toBe(`VAN,${to}`);
    const list = (id: string) => skaterTotals(s, { club: id }).map((r) => r.id);
    expect(list('VAN')).not.toContain(m.id);
    expect(list(to)).toContain(m.id);
    // A man with no row yet gets one under his new team when he plays; the summer leaves the finished season's rows alone.
    const s3 = makeTrade(summer, deal('VAN', takerOf(summer, menOf(summer, 'VAN', 'F')[0]!), [asP(menOf(summer, 'VAN', 'F')[0]!)]));
    const mid = menOf(summer, 'VAN', 'F')[0]!.id;
    expect(s3.stats.regular.skaters[mid]).toEqual(summer.stats.regular.skaters[mid]);
  });

  it("a traded man's season splits by team: each team's part, the parts add up to his season, and the closed season keeps one line a team", () => {
    const played = simUntil(mk(), fakeSim(), { date: addDays(st.start, 50) });
    const m = club(played, 'VAN').players.find((p) => plain(p) && groupOf(p.position) === 'F' && (played.stats.regular.skaters[p.id]?.gp ?? 0) >= 15 && p.overall >= 78)!;
    const before = played.stats.regular.skaters[m.id]!;
    const to = takerOf(played, m);
    const s1 = makeTrade(played, deal('VAN', to, [asP(m)]));
    expect(s1.stats.regular.skaters[m.id]!.parts).toEqual([{ ...Object.fromEntries(Object.entries(before).filter(([k]) => k !== 'teams' && k !== 'parts')), club: 'VAN' }]);
    let s = s1;
    const start = s.records[to]!.gp;
    let guard = 0;
    while (s.records[to]!.gp < start + 6 && guard++ < 40) s = simDay(s, fakeSim());
    const row = s.stats.regular.skaters[m.id]!;
    const parts = teamParts(row);
    expect(parts.map((x) => x.club)).toEqual(['VAN', to]);
    expect(parts[0]!.gp).toBe(before.gp);
    expect(parts[1]!.gp).toBe(row.gp - before.gp);
    expect(parts[1]!.gp).toBeGreaterThan(0);
    for (const k of ['gp', 'g', 'a', 'pm', 'pim', 's', 'toi', 'hits', 'blk'] as const) expect(parts[0]![k] + parts[1]![k]).toBe(row[k]);
    const lines = seasonSplits(s)[m.id]!;
    expect(lines.map((l) => l[1])).toEqual(['VAN', to]);
    expect(lines[0]![2] + lines[1]![2]).toBe(seasonLines(s)[m.id]!.r[0]![2]);
    // A man never traded has no parts and no split lines.
    const stay = club(s, 'VAN').players.find((p) => (s.stats.regular.skaters[p.id]?.gp ?? 0) > 0)!;
    expect(teamParts(s.stats.regular.skaters[stay.id]!)).toEqual([]);
    expect(seasonSplits(s)[stay.id]).toBeUndefined();
    // The closed season keeps the split lines beside the one combined line.
    const closed = closeSeason(simUntil(s, fakeSim(), 'end'));
    const kept = closed.careerSplits![m.id]!;
    expect(kept.map((l) => l[1])).toEqual(['VAN', to]);
    expect(kept[0]![2] + kept[1]![2]).toBe(closed.careers![m.id]!.r.at(-1)![2]);
    expect(closed.careers![m.id]!.r.at(-1)![1]).toBe(`VAN,${to}`);
  });

  it('a man traded twice keeps one row under his third team, and a goalie follows too', () => {
    const played = simUntil(mk(), fakeSim(), { date: addDays(st.start, 50) });
    const m = club(played, 'VAN').players.find((p) => plain(p) && groupOf(p.position) === 'F' && (played.stats.regular.skaters[p.id]?.gp ?? 0) >= 15)!;
    const g0 = played.stats.regular.skaters[m.id]!.gp;
    const t1 = takerOf(played, m);
    const s1 = makeTrade(played, deal('VAN', t1, [asP(m)]));
    const t2 = takerOf(s1, man(s1, m.id), undefined, ['VAN', t1]);
    const s2 = makeTrade(s1, deal(t1, t2, [asP(man(s1, m.id))]));
    const row = s2.stats.regular.skaters[m.id]!;
    expect(row.club).toBe(t2);
    expect(row.teams).toEqual(['VAN', t1]);
    expect(row.gp).toBe(g0);
    let s = s2;
    const start = s.records[t2]!.gp;
    let guard = 0;
    while (s.records[t2]!.gp < start + 3 && guard++ < 30) s = simDay(s, fakeSim());
    expect(s.stats.regular.skaters[m.id]!.gp).toBe(g0 + 3);
    expect(skaterTotals(s, { club: t2 }).map((r) => r.id)).toContain(m.id);
    expect(seasonLines(s)[m.id]!.r[0]![1]).toBe(`VAN,${t1},${t2}`);
    // A goalie's row follows him.
    const gk = club(played, 'VAN').players.find((p) => p.position === 'G' && plain(p) && (played.stats.regular.goalies[p.id]?.gp ?? 0) > 0);
    const gm = gk ?? club(played, 'TOR').players.find((p) => p.position === 'G' && plain(p) && (played.stats.regular.goalies[p.id]?.gp ?? 0) > 0)!;
    const from = holder(played, gm.id);
    const gt = looseClub(played, 'G', [from]).id;
    const sg = makeTrade(played, deal(from, gt, [asP(gm)], []));
    expect(sg.stats.regular.goalies[gm.id]).toMatchObject({ club: gt, teams: [from], gp: played.stats.regular.goalies[gm.id]!.gp });
    expect(goalieTotals(sg, { club: from }).map((r) => r.id)).not.toContain(gm.id);
    expect(goalieTotals(sg, { club: gt }).map((r) => r.id)).toContain(gm.id);
  });

  it('a defenceman leaves his pair', () => {
    const c0 = club(st, 'VAN');
    const team = coachSetup(c0, { backToBack: false, gameSeed: 0 });
    const dm = team.lines.defence.flat().map((id) => man(st, id)).find((p) => plain(p))!;
    const mine: LeagueState = { ...st, clubs: st.clubs.map((c) => (c.id === 'VAN' ? { ...c, lines: team.lines, units: clubUnits(c0), goalie: team.lines.goalie, locks: { [lockKey('defence', 0, 0)]: dm.id } } : c)) };
    const after = makeTrade(mine, deal('VAN', takerOf(mine, dm), [asP(dm)]));
    const v = club(after, 'VAN');
    expect(JSON.stringify([v.lines, v.units, v.locks])).not.toContain(dm.id);
    expect(v.lines!.defence.flat()).toContain('');
    expect(after.news.find((n) => n.kind === 'lineup' && n.text.includes(dm.name))).toBeDefined();
    expect(simUntil(after, fakeSim(), 'nextUserGame')).toBeDefined();
  });

  it('a traded pick in an open draft', () => {
    const open = summer;
    const d = open.draft!;
    expect(d.done).toBe(false);
    const pk = d.picks[4]!;
    expect(pk.overall).toBe(5);
    const original = pk.from ?? pk.club;
    const from = pk.club;
    const to = open.clubs.map((c) => c.id).find((id) => id !== from && id !== original)!;
    const asset = { kind: 'pick' as const, year: d.year, round: 1, original };
    const s1 = makeTrade(open, deal(from, to, [asset]));
    const got = s1.draft!.picks[4]!;
    expect(got.club).toBe(to);
    expect(got.from).toBe(original);
    expect(got.overall).toBe(5);
    expect(ownerOf(s1, d.year, 1, original)).toBe(to);
    expect(expectedSlot(s1, { year: d.year, round: 1, original, owner: to })).toBe(5);
    expect(s1.draft!.picks.filter((x, i) => i !== 4 && JSON.stringify(x) !== JSON.stringify(d.picks[i]))).toHaveLength(0);
    // Back to its original team: no `from`.
    const s2 = makeTrade(s1, deal(to, original, [asset]));
    expect('from' in s2.draft!.picks[4]!).toBe(false);
    expect(s2.draft!.picks[4]!.club).toBe(original);
    expect(s2.draft!.picks[4]!.overall).toBe(5);
    expect(expectedSlot(s2, { year: d.year, round: 1, original, owner: original })).toBe(5);
    // The other drafts' picks move without touching the open one.
    const later = picksOf(open, from).find((x) => x.year === d.year + 1)!;
    const s3 = makeTrade(open, deal(from, to, [{ kind: 'pick', year: later.year, round: later.round, original: later.original }]));
    expect(s3.draft).toEqual(open.draft);
    expect(ownerOf(s3, later.year, later.round, later.original)).toBe(to);
    // A used pick is Not his.
    const used = draftSim(setDraftAuto(open, true), 'next');
    const u = used.draft!.picks[0]!;
    expect(cannotTrade(used, deal(u.club, u.club === 'TOR' ? 'VAN' : 'TOR', [{ kind: 'pick', year: d.year, round: 1, original: u.from ?? u.club }]))).toBe('Not his');
  });
});

describe('a game day left open', () => {
  /** Seed 3 on 2026-11-01: VAN's game of the day played alone, the rest of the day still to come. */
  function openDay(): { s: LeagueState; open: Set<string>; played: Set<string>; mine: LeagueState['schedule'][number] } {
    const s = simUntil(simUntil(mk(3), fakeSim(), { date: '2026-11-01' }), fakeSim(), 'nextUserGame');
    const today = s.schedule.filter((g) => g.day === s.day);
    const open = new Set<string>(), played = new Set<string>();
    for (const g of today) for (const t of [g.home, g.away]) (s.results[g.id] === undefined ? open : played).add(t);
    const mine = today.find((g) => g.home === 'VAN' || g.away === 'VAN')!;
    return { s, open, played, mine };
  }
  /** A forward of VAN's who played in tonight's game and has no clause. */
  const playedMan = (s: LeagueState, mine: LeagueState['schedule'][number]): LeaguePlayer => {
    const box = s.results[mine.id]!.result as { skaters: { id: string }[] };
    return club(s, 'VAN').players.filter((p) => plain(p) && groupOf(p.position) === 'F' && box.skaters.some((x) => x.id === p.id)).sort((a, b) => b.overall - a.overall)[0]!;
  };

  it('a man who played tonight is not sent to a team whose game is still to come: He played tonight', () => {
    const { s, open, played, mine } = openDay();
    expect(open.size).toBeGreaterThan(0);
    expect(played.has('VAN')).toBe(true);
    const p = playedMan(s, mine);
    const to = [...open].sort()[0]!;
    expect(cannotTrade(s, deal('VAN', to, [asP(p)]))).toBe('He played tonight');
    // The same deal the next morning is not refused for it.
    const morning = simDay(s, fakeSim());
    expect(morning.day).toBe(s.day + 1);
    expect(club(morning, 'VAN').players.some((x) => x.id === p.id)).toBe(true);
    expect(cannotTrade(morning, deal('VAN', to, [asP(p)]))).not.toBe('He played tonight');
    // Nor a man coming to VAN from a team that has not played (he played no game today).
    const fresh = club(s, to).players.filter((x) => plain(x) && groupOf(x.position) === 'F')[0]!;
    expect(cannotTrade(s, deal(to, 'VAN', [asP(fresh)]))).not.toBe('He played tonight');
  }, 120000);

  it('a man coming to a team whose game of the day is already played is not refused for it', () => {
    const { s, played, mine } = openDay();
    const other = mine.home === 'VAN' ? mine.away : mine.home;
    expect(played.has(other)).toBe(true);
    const p = playedMan(s, mine);
    expect(cannotTrade(s, deal('VAN', other, [asP(p)]))).not.toBe('He played tonight');
    // A man of the other team who played, going to VAN whose game is played too.
    const box = s.results[mine.id]!.result as { skaters: { id: string }[] };
    const q = club(s, other).players.find((x) => plain(x) && box.skaters.some((b) => b.id === x.id))!;
    expect(cannotTrade(s, deal(other, 'VAN', [asP(q)]))).not.toBe('He played tonight');
    // A prospect or a pick is not a man who played.
    const pick = s.trade!.picks.find((k) => k.owner === 'VAN')!;
    expect(cannotTrade(s, deal('VAN', [...new Set(s.schedule.filter((g) => g.day === s.day && s.results[g.id] === undefined).map((g) => g.home))][0]!, [{ kind: 'pick', year: pick.year, round: pick.round, original: pick.original }]))).not.toBe('He played tonight');
  }, 120000);
});

describe('the clock a trade is made on', () => {
  it('a trade in the season says its day and step; a summer trade says its stamp and step; a saved and loaded league keeps them', () => {
    const s0 = mk(3), m = menOf(s0, 'VAN', 'F')[0]!;
    const t = makeTrade(s0, deal('VAN', takerOf(s0, m), [asP(m)]));
    const rec = t.trade!.done[0]!;
    expect(rec.step).toBe('season');
    expect(rec.stamp).toBe(0);
    const item = t.news.find((n) => n.kind === 'trade')!;
    expect(item.step).toBe('season');
    expect(item.stamp).toBe(0);
    const again = loadFromJson(saveToJson(t));
    expect(again.trade!.done).toEqual(t.trade!.done);
    expect(again.news.find((n) => n.kind === 'trade')).toEqual(item);
  });
});
