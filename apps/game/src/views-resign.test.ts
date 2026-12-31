/** The Contracts view's re-signing days and talks, through the worker: the day, mood, wants once asked, talks, clauses, thinking. */
import { describe, expect, it } from 'vitest';
import { gmHeld, gmStanding, groupOf, maxHitOf, needOf, preferredYears, TUNING } from '@hockey/league';
import type { ContractsView, MarketReply } from './protocol';
import { market } from './ui/market-rig';

const first = (v: ContractsView) => v.expiring.filter((e) => e.signed === null);
const talk = (r: ReturnType<typeof market>, player: string, say: string) => r.call<MarketReply>({ type: 'talkResign', player, say } as never);

describe('the Contracts view in the re-signing days', () => {
  it('after Stay for less the shown ask is the base ask times the ease, in steps of 25,000', () => {
    const r = market('resign');
    const base = new Map(first(r.contracts()).map((e) => [e.id, e.ask.capHit] as const));
    let lower = 0;
    for (const e of first(r.contracts())) {
      const after = talk(r, e.id, 'stay').contracts.expiring.find((x) => x.id === e.id)!;
      if (after.askMove < 0) {
        lower++;
        expect(after.ask.capHit).toBeLessThan(base.get(e.id)!);
        const want = Math.round((base.get(e.id)! * (1 + after.askMove / 100)) / 25_000) * 25_000;
        expect(Math.abs(after.ask.capHit - want)).toBeLessThanOrEqual(50_000);
      } else expect(after.ask.capHit).toBe(base.get(e.id));
    }
    expect(lower).toBeGreaterThan(0);
  });

  it('the view carries the day, mood, and no wants until asked', () => {
    const r = market('resign');
    const v = r.contracts();
    expect(v.step).toBe('resign');
    expect(v.day).toBe(1);
    expect(v.days).toBe(TUNING.market.resign.days);
    expect(first(v).length).toBeGreaterThan(0);
    for (const e of first(v)) {
      expect(['Cold', 'Cool', 'Open', 'Warm', 'Keen']).toContain(e.mood);
      expect(e.wants).toBeNull();
      expect(e.prefer).toBeNull();
      expect(e.askMove).toBe(0);
      expect(e.thinking).toBeNull();
      expect(e.say.map((s) => s.label)).toEqual(['What matters', 'Our direction', 'Stay for less', 'Last offer']);
      expect(e.say.map((s) => s.on)).toEqual([true, true, true, false]);
    }
    const keys = JSON.stringify(v);
    for (const hidden of ['ego', 'loyal', 'personality']) expect(keys).not.toContain(`"${hidden}"`);
    r.call({ type: 'marketNext' });
    expect(r.contracts().day).toBe(2);
  });

  it('wants and preferred years appear after asking', () => {
    const r = market('resign');
    const e = first(r.contracts())[0]!;
    const reply = talk(r, e.id, 'wants');
    expect(reply.refused).toBeUndefined();
    const after = reply.contracts.expiring.find((x) => x.id === e.id)!;
    expect(after.wants).toHaveLength(2);
    for (const w of after.wants!) expect(['Money', 'Term', 'Winning', 'Staying']).toContain(w);
    const st = r.handler.state()!;
    const man = st.clubs.find((c) => c.id === st.userClub)!.players.find((p) => p.id === e.id)!;
    expect(after.prefer).toBe(preferredYears(man, st));
    expect(after.say.find((s) => s.key === 'wants')!.on).toBe(false);
    // Only the man who was asked shows his wants.
    expect(reply.contracts.expiring.filter((x) => x.wants !== null)).toHaveLength(1);
    expect(JSON.stringify(reply.contracts)).not.toMatch(/"(ego|loyal|personality)"/);
  });

  it('talk through the worker: the reply carries the new mood and ask', () => {
    const r = market('resign');
    const before = first(r.contracts());
    let changed = 0;
    // A man who starts the window too cold to talk is refused (the case below); everyone else hears it.
    for (const e of before.filter((x) => x.closed === null)) {
      const reply = talk(r, e.id, 'stay');
      expect(reply.refused).toBeUndefined();
      const after = reply.contracts.expiring.find((x) => x.id === e.id)!;
      if (after.mood !== e.mood || after.askMove !== 0) changed++;
      if (after.askMove !== 0) expect(after.askMove).toBeLessThan(0);
    }
    expect(changed).toBeGreaterThan(0);
  });

  it('a second talk the same day is refused in words', () => {
    const r = market('resign');
    const e = first(r.contracts())[0]!;
    expect(talk(r, e.id, 'wants').refused).toBeUndefined();
    const again = talk(r, e.id, 'direction');
    expect(again.refused).toBe('Already talked today');
    expect(again.contracts.expiring.find((x) => x.id === e.id)!.canTalk).toBe(false);
    // The next day he talks again; the same thing twice is refused.
    r.call({ type: 'marketNext' });
    expect(talk(r, e.id, 'wants').refused).toBe('Already said');
  });

  it('an offer with a clause signs him with the clause', () => {
    const r = market('resign');
    const e = first(r.contracts()).find((x) => x.clauses.includes('NTC') && x.status === 'UFA')!;
    expect(e).toBeDefined();
    const reply = r.call<MarketReply>({ type: 'offerResign', player: e.id, terms: e.ask, clause: 'NTC' } as never);
    expect(reply.refused).toBeUndefined();
    const after = reply.contracts.expiring.find((x) => x.id === e.id)!;
    expect(after.signed).not.toBeNull();
    const st = r.handler.state()!;
    const man = st.clubs.find((c) => c.id === st.userClub)!.players.find((p) => p.id === e.id)!;
    expect(man.contract!.clause).toBe('NTC');
  });

  it('a thinking row shows the terms and cannot be offered again today', () => {
    const r = market('resign');
    const st = r.handler.state()!;
    const e = first(r.contracts())[0]!;
    const man = st.clubs.find((c) => c.id === st.userClub)!.players.find((p) => p.id === e.id)!;
    const years = preferredYears(man, st);
    const capHit = Math.floor((needOf(st, man) * 0.97) / 25_000) * 25_000;
    const reply = r.call<MarketReply>({ type: 'offerResign', player: e.id, terms: { years, capHit } } as never);
    expect(reply.refused).toBeUndefined();
    const after = reply.contracts.expiring.find((x) => x.id === e.id)!;
    expect(after.thinking).toEqual({ years, capHit, clause: null });
    expect(after.canOffer).toBe(false);
    expect(after.counter).toBeNull();
    // Last offer cannot be said to a man who is thinking, in the view or in the league's words.
    expect(after.say.find((s) => s.key === 'last')!.on).toBe(false);
    expect(talk(r, e.id, 'last').refused).toBe('He is thinking');
    const again = r.call<MarketReply>({ type: 'offerResign', player: e.id, terms: { years, capHit } } as never);
    expect(again.refused).toBe('Already offered today');
  });

  it('a man gone cold or broken off has no terms and says why he is closed', () => {
    const r = market('resign');
    const e = first(r.contracts())[0]!;
    // A last offer far from his price breaks him off.
    const low = r.call<MarketReply>({ type: 'offerResign', player: e.id, terms: { years: e.ask.years, capHit: Math.floor((e.ask.capHit * 0.8) / 25_000) * 25_000 } } as never);
    expect(low.refused).toBeUndefined();
    r.call({ type: 'marketNext' });
    const reply = talk(r, e.id, 'last');
    expect(reply.refused).toBeUndefined();
    const after = reply.contracts.expiring.find((x) => x.id === e.id)!;
    expect(after.closed).toBe('fa');
    expect(after.canOffer).toBe(false);
    expect(after.canTalk).toBe(false);
    expect(after.counter).toBeNull();
  });

  it('the other teams re-signings show with their day, newest first, at most 30', () => {
    const r = market('resign');
    expect(r.contracts().signedLeague).toEqual([]);
    for (let i = 0; i < 3; i++) r.call({ type: 'marketNext' });
    const list = r.contracts().signedLeague;
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(30);
    for (let i = 1; i < list.length; i++) expect(list[i - 1]!.day).toBeGreaterThanOrEqual(list[i]!.day);
    expect(list.every((s) => s.day >= 1 && s.day <= 5 && s.team !== 'VAN')).toBe(true);
  });
  it('Held and Space count a thinking offer as the league does, and an offer over the shown Space is refused Over the cap', () => {
    const r = market('resign');
    const st0 = r.handler.state()!;
    const mine = st0.clubs.find((c) => c.id === st0.userClub)!;
    const e = first(r.contracts()).find((x) => x.status === 'UFA')!;
    const man = mine.players.find((p) => p.id === e.id)!;
    const before = r.contracts().cap;
    const terms = { years: preferredYears(man, st0), capHit: Math.floor((needOf(st0, man) * 0.97) / 25_000) * 25_000 };
    r.call<MarketReply>({ type: 'offerResign', player: e.id, terms } as never);
    const st = r.handler.state()!;
    expect(st.market!.talks.find((t) => t.player === e.id)!.thinking).toBeDefined();
    const after = r.contracts().cap;
    // The page reads the league's own held figure, which includes his thinking offer.
    expect(after.held).toBe(gmHeld(st));
    expect(after.space).toBe(after.upper - after.hit - after.dead - after.offers - after.held);
    // His spot is filled and his dollars are held: Space falls by the offer less the rookie hit his spot no longer needs, never rises.
    expect(after.space).toBeLessThan(before.space);
    expect(before.space - after.space).toBe(after.held - before.held);
    // Sign other men until the room is under the league's maximum hit, so the cap (not the maximum) is what refuses. His thinking offer stays held throughout.
    const others = first(r.contracts()).filter((x) => x.id !== e.id);
    const other = others[others.length - 1]!;
    const maxHit = maxHitOf(after.upper);
    const manOf = (id: string) => r.handler.state()!.clubs.find((c) => c.id === r.handler.state()!.userClub)!.players.find((p) => p.id === id)!;
    const spotOf = () => { const s2 = r.handler.state()!; return gmHeld(s2) - gmStanding(s2, groupOf(manOf(other.id).position), other.id, true); };
    for (const x of others.slice(0, -1)) {
      if (r.contracts().cap.space + spotOf() < maxHit) break;
      r.call<MarketReply>({ type: 'offerResign', player: x.id, terms: x.ask } as never);
    }
    const now = r.contracts().cap;
    expect(now.space + spotOf()).toBeLessThan(maxHit);
    expect(gmHeld(r.handler.state()!)).toBe(now.held);
    // His own spot is one the team no longer holds a rookie hit for, so his room is the shown Space plus that hit; nothing else differs.
    const room = Math.floor((now.space + spotOf()) / 25_000) * 25_000;
    const no = r.call<MarketReply>({ type: 'offerResign', player: other.id, terms: { years: other.ask.years, capHit: room + 25_000 } } as never);
    expect(no.refused).toBe('Over the cap');
    const ok = r.call<MarketReply>({ type: 'offerResign', player: other.id, terms: { years: other.ask.years, capHit: room } } as never);
    expect(ok.refused).not.toBe('Over the cap');
  });
  it('after Stay for less a refused offer\'s counter equals the ask shown in the Asks cell', () => {
    const r = market('resign');
    let seen = 0;
    for (const e of first(r.contracts()).filter((x) => x.status === 'UFA')) {
      const talked = talk(r, e.id, 'stay').contracts.expiring.find((x) => x.id === e.id)!;
      if (talked.askMove >= 0 || talked.closed !== null) continue;
      const low = { years: talked.ask.years, capHit: Math.max(25_000, Math.floor((talked.ask.capHit * 0.5) / 25_000) * 25_000) };
      const after = r.call<MarketReply>({ type: 'offerResign', player: e.id, terms: low } as never).contracts.expiring.find((x) => x.id === e.id)!;
      if (after.counter === null) continue;
      seen++;
      expect(after.counter).toEqual(after.ask);
      expect(after.counter.capHit).toBeLessThan(e.ask.capHit);
    }
    expect(seen).toBeGreaterThan(0);
  });
});
