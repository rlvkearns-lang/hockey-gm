import { expect, it } from 'vitest';
import prospects from '@hockey/data/prospects.json';
import { interviewFor, interviewTurn, interviewView, lastGames, newLeague, setAutoScout, simUntil,
  tripGames, viewsOf, type ProspectsFile } from '../src/index';
import { checkInterview, checkOption } from '../src/interview-check';
import { spokenTeam } from '../src/places';
import { fakeSim, leagueFile } from './helpers';

// Egorov's three marked games are October 16, 28 and 30. The monthly step
// records them together, even if the GM sent his scout between those games.
it.each([
  ['2026-10-31', 0],
  ['2026-10-30', 0],
  ['2026-10-29', 1],
] as const)('a trip requested on %s cites only later games at the same scouting cost', (date, eligible) => {
  const start = setAutoScout(newLeague(leagueFile(), 'VAN', 7, {
    growth: true, prospects: prospects as unknown as ProspectsFile, talk: true,
  }), false);
  const st = simUntil(start, fakeSim(), { date });
  const id = 'p2027-4', p = st.prospects!.find(q => q.id === id)!;
  const question = interviewView(st, p).choices.find(c => c.key.startsWith('game.'))!;
  const met = interviewTurn(st, id, question.key);
  expect(interviewFor(met, id)!.turns[0]!.subject).toBe('his gap control');
  const option = checkOption(met, p)!;
  const sent = checkInterview(met, id, option.key);
  expect(sent.sentFor?.[id]).toBe('game');
  const back = simUntil(sent, fakeSim(), { date: '2026-11-01' });
  expect(interviewFor(back, id)!.check).toMatchObject({ date, who: option.who, returned: true, answered: true });
  expect(viewsOf(back, id) - viewsOf(st, id)).toBe(tripGames('game'));
  const answers = back.talk!.messages.filter(m => m.interviewCheck && m.from === 'them' && m.prospect?.id === id);
  expect(answers).toHaveLength(1);
  const answer = answers[0]!;
  expect(answer).toMatchObject({ who: option.who, date: '2026-11-01' });
  const seen = lastGames(back, back.prospects!.find(q => q.id === id)!, 40).filter(g => g.seen);
  expect(seen).toHaveLength(tripGames('game'));
  const later = seen.filter(g => g.date > date);
  expect(later).toHaveLength(eligible);
  for (const game of seen.filter(g => g.date <= date)) {
    expect(answer.text).not.toContain(spokenTeam(game.opponent));
    expect(answer.text).not.toContain(game.toi);
  }
  if (eligible) expect(answer.text).toContain(spokenTeam(later[0]!.opponent));
});
