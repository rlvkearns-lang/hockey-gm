import { beforeAll, describe, expect, it } from 'vitest';
import { deadlineDay, draftYear, isRealProspect, say, type LeagueState, type Message, type TradeOffer } from '@hockey/league';
import { rig } from './ui/test-rig';
import { simAlerts, talkListView, talkThreadView } from './views-talk';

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
