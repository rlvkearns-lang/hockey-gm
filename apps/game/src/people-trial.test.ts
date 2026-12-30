import { expect, it } from 'vitest';
import { askCoach, coachOffer, interviewTurn, interviewView, loadFromJson, newLeague, promiseRole,
  roleOffer, saveToJson, setClub, simUntil, type LeagueState } from '@hockey/league';
import { lockKey } from '@hockey/league/src/coach';
import { arrive } from '@hockey/league/src/rookies';
import { addDays } from '@hockey/league/src/util';
import { simulateQuick } from '@hockey/sim';
import { privateLines, type PrivateLine } from './people-voice';
import { FILE } from './ui/test-rig';

const team = (s: LeagueState) => s.clubs.find(c => c.id === 'VAN')!;
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));

function unread(s: LeagueState, who: string) {
  const lines: PrivateLine[] = [];
  for (;;) {
    const next = privateLines(s, who, lines.map(l => l.msg))[0];
    if (!next) return lines.map(l => l.context);
    expect(lines.length).toBeLessThan(s.talk!.messages.length);
    lines.push(next);
  }
}

it('keeps the rookie and coach on their own side of a trial even when both threads stay closed for ten games', () => {
  const draft = newLeague(FILE, 'VAN', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.club === null && q.position === 'C')!;
  const met = interviewTurn(draft, p.id, interviewView(draft, p).choices[0]!.key);
  const kid = arrive({ ...p, picked: [1, 5], club: 'VAN' }, team(draft), '2027-28', 7);
  const forwards = team(draft).players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 12);
  const players = [kid, ...team(draft).players.filter(q => q.position === 'G' || q.position.endsWith('D')), ...forwards];
  const clubs = FILE.clubs.map(c => c.id === 'VAN' ? { ...c, players } : c);
  const schedule = Array.from({ length: 12 }, (_, i) => ({
    id: 'march-' + i, date: addDays('2028-03-04', 2 * i), home: 'VAN', away: 'NYI',
  }));
  schedule.unshift({ id: 'other', date: '2028-03-02', home: 'OTT', away: 'BUF' });
  const opener = schedule.find(g => g.home === 'VAN' || g.away === 'VAN')!;
  const base = newLeague({ ...FILE, clubs, season: '2027-28', schedule }, 'VAN', 7, { growth: true });
  const spring = { ...base, talk: met.talk };
  const coach = 'coach:VAN', player = 'player:' + p.id;

  function replay(choice: 'accept' | 'override' | 'respect' | 'skip') {
    let s = reload(spring);
    team(s).scratches = [p.id];
    s = promiseRole(s, p.id, roleOffer(s, p.id)!.key);
    const offer = s.talk!.messages.find(m => m.who === player && m.voice?.event === 'promise-made')!;
    expect(s.talk!.roles![0]!.games[0]).toBe(opener.id);
    team(s).scratches = [];
    // Force only the strength of the coach's alternative in this fixture.
    // The game makes the decision and supplies every actual appearance.
    team(s).players = team(s).players.map(q => q.position === 'G' || q.position.endsWith('D') ? q
      : { ...q, overall: q.id !== p.id ? 78 : choice === 'accept' ? 77 : 55 });
    if (choice !== 'skip') s = askCoach(s, p.id, coachOffer(s, p.id)!.key);
    if (choice === 'override') {
      team(s).lineControl = 'shared';
      team(s).locks = { [lockKey('forwards', 3, 1)]: p.id };
    }
    s = simUntil(reload(s), simulateQuick, 'nextUserGame');
    const first = s.results[opener.id]!;
    if (first.trimmed) throw new Error('Missing opener');
    const shift = first.result.skaters.find(q => q.id === p.id);
    team(s).locks = {};
    team(s).scratches = [p.id];
    for (let i = 1; i < 10; i++) s = simUntil(s, simulateQuick, 'nextUserGame');
    s = reload(s);
    const bench = unread(s, coach), rookie = unread(s, player);
    const played = choice === 'accept' || choice === 'override';
    expect(s.talk!.roles![0]).toMatchObject({ outcome: 'broken', played: 10, dressed: Number(played) });
    expect(rookie.map(c => c.event)).toEqual(['promise-made', 'promise-broken']);
    // The offer preceded the bench decision. Every rematch has the same opponent.
    expect(rookie[0]!.date).toBe('2028-03-02');
    expect(rookie[0]!.facts).toEqual({ opponent: 'Islanders', gameDate: opener.date, promised: 6, games: 10 });
    expect(rookie[0]!.facts).toEqual(offer.voice!.facts);
    expect(rookie[1]!.facts.openingDate).toBe(opener.date);
    expect(rookie[1]).toMatchObject({ date: '2028-03-22', facts: { playedOpener: played, healthyGamesOutSince: played ? 9 : 10 } });
    if (choice === 'skip') expect(bench).toEqual([]);
    else expect(bench[0]).toMatchObject({ event: 'coachRequest', date: '2028-03-02',
      facts: { gameDate: '2028-03-04', accepted: choice === 'accept' } });
    if (choice === 'override') {
      expect(bench[1]).toMatchObject({ event: 'coachOverride', date: '2028-03-04' });
      expect(shift!.toi).toBeGreaterThan(0);
      const seconds = Math.round(shift!.toi);
      expect(bench[1]!.facts.iceTime).toBe(Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'));
      for (const key of ['shots', 'goals', 'assists', 'giveaways', 'takeaways'] as const) {
        expect(bench[1]!.facts[key]).toBe(shift![key]);
        expect(bench[0]!.facts).not.toHaveProperty(key);
      }
      expect(bench[1]!.facts).not.toHaveProperty('play');
      expect(rookie[1]!.facts).not.toHaveProperty('incumbentPlayed');
    }
    if (choice === 'respect') expect(bench).toHaveLength(1);
    expect(JSON.stringify(bench)).not.toContain(rookie[0]!.draftConversation!.reply);
    for (const m of s.talk!.messages) {
      if (m.who === coach) expect(JSON.stringify(rookie)).not.toContain(m.text);
      if (m.who === player) expect(JSON.stringify(bench)).not.toContain(m.text);
    }
    // Give him the next rematch before ever reading either conversation.
    // His new shifts cannot repair last week's missed commitment.
    const recalled = setClub(s, 'VAN', { scratches: [], lineControl: 'shared',
      locks: { [lockKey('forwards', 3, 1)]: p.id } });
    const later = reload(simUntil(recalled, simulateQuick, 'nextUserGame'));
    const next = later.results['march-10']!;
    expect(!next.trimmed && next.result.skaters.some(q => q.id === p.id)).toBe(true);
    expect(unread(later, coach)).toEqual(bench);
    expect(unread(later, player)).toEqual(rookie);
    const replies = later.talk!.messages.filter(m => m.who === player && m.from === 'them').map(m => m.ai ?? m.text);
    return { rookie, replies };
  }

  // The bench dispute is private. With no change in usage, asking and
  // respecting the refusal cannot change what the player knows.
  expect(replay('respect')).toEqual(replay('skip'));
  replay('accept');
  replay('override');
}, 60_000);
