import { expect, it } from 'vitest';
import prospects from '@hockey/data/prospects.json';
import { draftSim, loadFromJson, newLeague, openSummer, saveToJson, simUntil,
  type LeagueState, type ProspectsFile } from '../src/index';
import { checkInterview, checkOption } from '../src/interview-check';
import { interviewFor, interviewTurn, interviewView, interviewVoice } from '../src/interviews';
import { scoutsWhoSaw, setAutoScout, setSendFocus, tripGames, tripScout } from '../src/scouting';
import { fakeSim, leagueFile } from './helpers';

const reload = (st: LeagueState) => loadFromJson(saveToJson(st));
const advance = (st: LeagueState, date: string) => simUntil(st, fakeSim(), { date });

it('keeps the scout on the first question when the GM follows up and then asks about another play', () => {
  const league = newLeague(leagueFile(), 'VAN', 7, {
    growth: true, talk: true, prospects: prospects as unknown as ProspectsFile,
  });
  const start = advance(setAutoScout(league, false), '2026-11-02');
  const p = start.prospects!.find(q => q.name === 'Stanislav Čermák')!;
  const id = p.id, who = tripScout(start, id)!;
  const messages = (st: LeagueState) => st.talk!.messages.filter(m => m.prospect?.id === id);
  const first = interviewView(start, p).choices.find(c => c.key.startsWith('character.'))!;
  const met = interviewTurn(start, id, first.key);
  const sent = checkInterview(met, id, checkOption(met, p)!.key);

  const away = advance(reload(sent), '2026-11-28'), alone = advance(met, '2026-11-28');
  const follow = first.key + '.next';
  const voice = interviewVoice(alone, id, follow)!;
  expect(interviewVoice(away, id, follow)).toEqual(voice);
  const reply = { k: voice.k, text: 'I’d ask my partner to run it back with me before practice.' };
  const again = (st: LeagueState) => interviewTurn(st, id, follow, 0, reply);
  const second = again(away);
  const game = interviewView(second, second.prospects!.find(q => q.id === id)!).choices.find(c => c.key.startsWith('game.'))!;
  const pending = interviewTurn(second, id, game.key);
  const turns = interviewFor(pending, id)!.turns;
  expect(turns).toMatchObject([
    { subject: 'his response to mistakes' }, { key: follow, reply: reply.text }, { subject: 'his gap control' },
  ]);
  expect(checkOption(pending, p)).toBeUndefined();
  expect(pending.sent).toEqual([id]);

  const back = reload(advance(pending, '2026-12-01'));
  const skipped = advance(interviewTurn(again(alone), id, game.key), '2026-12-01');
  const changed = advance(setSendFocus(pending, id, 'game'), '2026-12-01');
  expect(scoutsWhoSaw(skipped, id)).toEqual([]);
  expect(messages(skipped)).toEqual([]);
  expect(scoutsWhoSaw(back, id)).toMatchObject([{ scout: { id: who }, views: tripGames('character') }]);
  expect(back.learned?.[id]).toBe('h');
  expect(interviewFor(back, id)?.check).toMatchObject({ key: first.key, who, returned: true, answered: true });
  expect(changed.learned?.[id]).toBe('g');
  expect(messages(changed).filter(m => m.interviewCheck && m.from === 'them')).toEqual([]);

  // A different private answer, with no follow-up, should produce the very same scout exchange.
  const other = interviewTurn(start, id, first.key, 0, {
    k: interviewVoice(start, id, first.key)!.k, text: 'I go straight back to the crease and take away the pass.',
  });
  expect(interviewFor(other, id)!.turns[0]!.reply).not.toBe(turns[0]!.reply);
  const control = advance(checkInterview(other, id, checkOption(other, p)!.key), '2026-12-01');
  const thread = messages(back);
  expect(thread).toMatchObject([
    { who, from: 'me', interviewCheck: true, text: expect.stringContaining(turns[0]!.subject) },
    { who, from: 'them', interviewCheck: true },
  ]);
  expect(thread).toEqual(messages(control));
  expect(JSON.stringify(thread)).not.toContain(first.question);
  expect(thread[1]!.feeling).toBeUndefined();

  // The player can still recall all three answers. Neither trip changes his next prompt.
  const next = game.key + '.next';
  const facts = interviewVoice(skipped, id, next)!.facts;
  expect(facts.history).toEqual(turns.map(({ question, reply, date }) => ({ question, reply, date })));
  for (const st of [back, changed]) expect(interviewVoice(st, id, next)!.facts).toEqual(facts);

  const drafted = draftSim(openSummer(simUntil(back, fakeSim(), 'end')), 'end');
  expect(drafted.draft!.picks.some(pick => pick.prospect === id)).toBe(true);
  expect(drafted.talk!.calls.filter(c => c.prospect === id)).toEqual([]);
});
