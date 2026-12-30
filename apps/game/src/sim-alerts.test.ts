import { beforeAll, describe, expect, it } from 'vitest';
import { deadlineDay, draftYear, isRealProspect, say, type LeagueState, type Message, type TradeOffer } from '@hockey/league';
import { rig } from './ui/test-rig';
import { simAlerts, talkListView, talkThreadView } from './views-talk';
import type { ClubScheduleView, SimReply } from './protocol';

let base: LeagueState;
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  base = r.handler.state()!;
});

const again = { key: 'again', label: 'See him again' }, noted = { key: 'noted', label: 'Noted' };
function letter(st: LeagueState, changes: Partial<Message> = {}) {
  const p = st.prospects!.find(p => !isRealProspect(p) && p.year === draftYear(st) && p.club === null)!;
  return say(st, { who: st.scouts![0]!.id, from: 'them', kind: 'trip', text: 'Watch his first pass.',
    prospect: { id: p.id, name: p.name }, choices: [again, noted], ...changes });
}
function offer(id: number, until: number): TradeOffer {
  return { id, from: 'TOR', until, day: until - 1, deal: { from: 'TOR', to: 'VAN', gives: [], gets: [] } };
}
function withOffers(day: number, ...offers: TradeOffer[]): LeagueState {
  return { ...base, day, trade: { ...base.trade!, offers } };
}

describe('after an advance', () => {
  it('reports just our new cases, including an injury-only stop and recoveries during a longer sim', () => {
    const schedule = (worker: ReturnType<typeof rig>) => worker.call<ClubScheduleView>({ type: 'get', view: { kind: 'clubSchedule' } });
    const r = rig();
    r.call({ type: 'new', club: 'TOR', seed: 9, injuries: true });
    const before = r.handler.state()!;
    expect(schedule(r)).not.toHaveProperty('injuries');
    const opener = r.call<SimReply>({ type: 'sim', stop: 'nextUserGame' });
    const after = r.handler.state()!;
    const c = after.health!.cases.find(i => i.team === 'TOR')!;
    const { id, name, game } = c;
    expect(game).toBe(opener.game);
    expect(c.kind).toBe('save');
    expect(opener.alerts).toEqual({ offers: [], talks: [], injuries: [{ id, name, game, out: true }] });
    expect(simAlerts(after, after)).not.toHaveProperty('injuries');
    expect(simAlerts(base, base)).not.toHaveProperty('injuries');
    expect(simAlerts(before, { ...after, results: {} })).not.toHaveProperty('injuries');
    const clubs = after.clubs.map(t => t.id === 'TOR' ? { ...t, players: t.players.filter(p => p.id !== id) } : t);
    expect(simAlerts(before, { ...after, clubs }).injuries).toEqual([{ id, name, game, out: false, departed: true }]);

    const loaded = rig();
    loaded.call({ type: 'load', json: r.call<string>({ type: 'get', view: { kind: 'save' } }) });
    const next = loaded.call<SimReply>({ type: 'sim', stop: { date: '2026-10-09' } });
    const end = loaded.handler.state()!;
    expect(end.health!.cases.find(i => i.id === id)!.missed.length).toBeGreaterThan(0);
    const ourNew = end.health!.cases.filter(i => i.team === 'TOR' && i.game !== game);
    expect(ourNew.some(i => i.cleared <= end.day)).toBe(true);
    expect(end.health!.cases.some(i => i.team !== 'TOR')).toBe(true);
    expect(next.alerts?.injuries).toEqual(ourNew.map(i => ({ id: i.id, name: i.name, game: i.game, out: i.cleared > end.day })));

    // The calendar retains the opener and closed cases when the one-time alert is gone.
    const history = schedule(loaded).injuries;
    const ours = end.health!.cases.filter(i => i.team === 'TOR');
    const played = end.schedule.filter(g => end.results[g.id] && (g.home === 'TOR' || g.away === 'TOR'));
    expect(history).toHaveLength(ours.length);
    for (const i of ours) {
      const missed = played.filter(g => i.missed.includes(g.id)).length;
      expect(history!.find(row => row.game === i.game && row.id === i.id)).toStrictEqual({
        game: i.game, id: i.id, name: i.name, missed, out: i.cleared > end.day,
      });
    }
    const json = loaded.call<string>({ type: 'get', view: { kind: 'save' } });
    const reloaded = rig();
    reloaded.call({ type: 'load', json });
    expect(schedule(reloaded).injuries).toStrictEqual(history);

    // A later absence for another club must not inflate Toronto's count.
    const other = end.schedule.find(g => g.day > c.day && end.results[g.id] && g.home !== 'TOR' && g.away !== 'TOR')!;
    const fixture = JSON.parse(json) as Required<Pick<LeagueState, 'health'>>;
    fixture.health.cases.find(i => i.id === id)!.missed.push(other.id);
    reloaded.call({ type: 'load', json: JSON.stringify(fixture) });
    expect(schedule(reloaded).injuries).toStrictEqual(history);

    // The injury can follow him to Toronto's opponent. The same game
    // appears on both calendars, but only the new club missed him.
    const openerCase = fixture.health.cases.find(i => i.id === id)!;
    const shared = openerCase.missed.find(key => played.some(g => g.id === key))!;
    expect(shared).toBeDefined();
    openerCase.missedElsewhere = [shared];
    reloaded.call({ type: 'load', json: JSON.stringify(fixture) });
    const row = history!.find(i => i.id === id && i.game === game)!;
    expect(schedule(reloaded).injuries!.find(i => i.id === id && i.game === game))
      .toStrictEqual({ ...row, missed: row.missed - 1 });
  });

  it('counts a replacement offer on its last day once, including when the GM writes about it', () => {
    const day = deadlineDay(base);
    const before = withOffers(day - 1, offer(1, day - 1));
    const next = offer(2, day);
    const after = say(withOffers(day, offer(1, day - 1), next), {
      who: 'gm:TOR', from: 'them', kind: 'offer', text: 'Interested?',
      cards: [{ deal: next.deal, offer: next.id, gives: [], gets: [] }],
    });
    expect(simAlerts(before, after)).toEqual({ offers: [{ id: 2, team: 'TOR' }], talks: [] });
    expect(simAlerts(after, after).offers).toEqual([]);
    expect(simAlerts(before, withOffers(day + 1, offer(3, day + 2))).offers).toEqual([]);
  });

  it('reports each scout once and keeps their choices independent for the same prospect', () => {
    const [a, b] = base.scouts!;
    const before = letter(base);
    const after = letter(letter(letter(before), { who: b!.id }), { kind: 'again' });
    expect(simAlerts(before, after).talks.map(t => t.name)).toEqual([a!.name, b!.name]);
    expect(simAlerts(after, after).talks).toEqual([]);
    expect(talkListView(after).threads.map(t => t.waiting)).toEqual([true, true]);
    expect(talkThreadView(after, a!.id).lines.map(l => l.choices.length)).toEqual([0, 0, 2]);
  });

  it('ignores superseded mail, routine lines and closed decisions', () => {
    const first = letter(base);
    const updates: Partial<Message>[] = [{ choices: [noted] }, { picked: 'noted' }, { read: true }];
    for (const change of updates) expect(simAlerts(base, letter(first, change)).talks).toEqual([]);
    expect(simAlerts(base, letter(base, { kind: 'draft' })).talks).toEqual([]);
    expect(simAlerts(base, { ...first, phase: 'done' }).talks).toEqual([]);
    const m = first.talk!.messages.at(-1)!;
    expect(simAlerts(base, { ...first, prospects: [] }).talks).toEqual([]);
    const sent = { ...first, sent: [m.prospect!.id] };
    expect(simAlerts(base, sent).talks).toEqual([]);
    expect(talkThreadView(sent, m.who).lines.at(-1)!.choices).toEqual([again, noted]);
  });
});
