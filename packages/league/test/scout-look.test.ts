/** A quick look at a man some team already holds: who goes, when he is back, what he brings, and an offer that waits for him. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { assetValue, loadFromJson, lookAt, newLeague, openSummer, saveToJson, sendLook, simUntil, staffView, TUNING, type LeagueState, type Prospect, type ProspectsFile } from '../src/index';
import { calendarDate } from '../src/season-day';
import { isRealProspect } from '../src/prospects';
import { regionOfLeague } from '../src/scouting';
import { threadOf } from '../src/talk';
import { tradeStamp } from '../src/trade';
import { addDays } from '../src/util';
import { fakeSim, leagueFile, picksFile } from './helpers';

const L = TUNING.scouting.look;
let winter: LeagueState, real: Prospect, kid: Prospect;
beforeAll(() => {
  const s0 = newLeague(leagueFile(), 'VAN', 3, { growth: true, talk: true, prospects: prospectsJson as unknown as ProspectsFile, market: true, trades: true, picks: picksFile() });
  const w = simUntil(s0, fakeSim(), { date: s0.schedule[500]!.date }, () => {});
  real = w.prospects!.find((p) => p.club === 'CGY' && isRealProspect(p))!;
  // A made-up kid another team holds: one of the class, given to Calgary.
  const id = w.prospects!.find((p) => p.club === null && !isRealProspect(p) && staffView(w, p).seen === 0)!.id;
  winter = { ...w, prospects: w.prospects!.map((p) => (p.id === id ? { ...p, club: 'CGY' } : p)) };
  kid = winter.prospects!.find((p) => p.id === id)!;
}, 120000);
const view = (st: LeagueState, p: Prospect) => staffView(st, st.prospects!.find((x) => x.id === p.id)!);
const days = (st: LeagueState, n: number): LeagueState => simUntil(st, fakeSim(), { date: addDays(calendarDate(st), n) }, () => {});

describe('a quick look', () => {
  it('another team’s prospect can be seen: two days out, then the staff has a read and the scout says so', () => {
    expect(view(winter, real).scouted).toBe(false);
    expect(lookAt(winter, real.id)).toEqual({ state: 'can' });
    const sent = sendLook(winter, real.id), back = addDays(calendarDate(winter), L.days);
    expect(lookAt(sent, real.id)).toEqual({ state: 'out', back });
    expect(view(sent, real).scouted).toBe(false);
    expect(() => sendLook(sent, real.id)).toThrow('Already out');
    const home = days(sent, L.days);
    const seen = view(home, real);
    expect(seen.scouted && seen.seen).toBe(L.games);
    const said = threadOf(home, sent.looks![0]!.scout).filter((m) => m.prospect?.id === real.id);
    expect(said.map((m) => m.from)).toEqual(['me', 'them']);
    expect(said[1]!.date <= calendarDate(home)).toBe(true);
    // A real prospect: numbers, and no verdict for the AI to dress up.
    expect(said[1]!.voice).toBeUndefined();
  });

  it('of a made-up kid he says what he saw and whether he would want him', () => {
    const sent = sendLook(winter, kid.id), home = days(sent, L.days);
    const m = threadOf(home, sent.looks![0]!.scout).filter((x) => x.prospect?.id === kid.id && x.from === 'them').at(-1)!;
    expect(m.voice?.event).toBe('scout.look');
    expect(m.text).not.toMatch(/\{|always|never|club|undefined/i);
    expect(m.text.split(' ').length).toBeGreaterThan(5);
  });

  it('a scout is in one place at a time; the head scout covers for him, and then nobody is free', () => {
    const near = winter.prospects!.filter((p) => p.club !== null && p.club !== 'VAN' && regionOfLeague(p.league) === regionOfLeague(real.league)).slice(0, 3);
    const two = sendLook(sendLook(winter, near[0]!.id), near[1]!.id);
    expect(new Set(two.looks!.map((x) => x.scout)).size).toBe(2);
    expect(lookAt(two, near[2]!.id)).toEqual({ state: 'busy', back: addDays(calendarDate(winter), L.days) });
    expect(() => sendLook(two, near[2]!.id)).toThrow('Nobody free');
    expect(lookAt(days(two, L.days + 1), near[2]!.id)).toEqual({ state: 'can' });
  });

  it('an offer about to run out waits for the scout, and its GM is asked for the time', () => {
    const now = tradeStamp(winter), mine = winter.clubs.find((c) => c.id === 'VAN')!.players.find((p) => !p.contract?.clause)!;
    const offer = (until: number): LeagueState => ({ ...winter, trade: { ...winter.trade!, offers: [{ id: 900, from: 'CGY', day: now, until, deal: { from: 'CGY', to: 'VAN', gives: [{ kind: 'prospect', id: real.id }], gets: [{ kind: 'player', id: mine.id }] } }] } });
    const held = sendLook(offer(now), real.id);
    expect(held.trade!.offers[0]!.until).toBe(now + L.days + 1);
    expect(threadOf(held, 'gm:CGY').slice(-2).map((m) => m.from)).toEqual(['me', 'them']);
    expect(days(held, L.days).trade!.offers.some((o) => o.id === 900)).toBe(true);
    // One with the time left is not touched, and nobody is asked anything.
    const roomy = offer(now + 5), sent = sendLook(roomy, real.id);
    expect(sent.trade).toEqual(roomy.trade);
    expect(threadOf(sent, 'gm:CGY')).toEqual(threadOf(roomy, 'gm:CGY'));
  });

  it('in the summer he goes through the tape the same day, one man a day', () => {
    const summer = openSummer(simUntil(winter, fakeSim(), 'end'));
    const p = summer.prospects!.find((x) => x.club !== null && x.club !== 'VAN' && regionOfLeague(x.league) === regionOfLeague(real.league) && view(summer, x).seen === 0)!;
    const seen = sendLook(summer, p.id);
    expect(view(seen, p)).toMatchObject({ scouted: true, seen: L.tape });
    expect(seen.looks).toMatchObject([{ id: p.id, done: true }]);
    const same = summer.prospects!.filter((x) => x.club !== null && x.club !== 'VAN' && x.id !== p.id && regionOfLeague(x.league) === regionOfLeague(p.league)).slice(0, 2);
    expect(lookAt(sendLook(seen, same[0]!.id), same[1]!.id)?.state).toBe('busy');
  }, 60000);

  it('the class and his own men are for the monthly trips; what the market pays does not move with our read; a save keeps the scout out', () => {
    expect(lookAt(winter, winter.prospects!.find((p) => p.club === null)!.id)).toBeNull();
    expect(lookAt(winter, winter.prospects!.find((p) => p.club === 'VAN')!.id)).toBeNull();
    const sent = sendLook(winter, real.id), home = days(sent, L.days);
    expect(lookAt(loadFromJson(saveToJson(sent)), real.id)).toEqual(lookAt(sent, real.id));
    expect(assetValue({ ...sent, viewings: home.viewings }, 'VAN', { kind: 'prospect', id: real.id })).toBe(assetValue(sent, 'VAN', { kind: 'prospect', id: real.id }));
  });
});
