import { expect, it } from 'vitest';
import prospects from '@hockey/data/prospects.json';
import { loadFromJson, newLeague, saveToJson, simUntil, type ProspectsFile } from '../src/index';
import { interviewFor, interviewOptions, interviewTurn, interviewView } from '../src/interviews';
import { fakeSim, leagueFile } from './helpers';

const file = prospects as unknown as ProspectsFile;
const start = () => newLeague(leagueFile(), 'VAN', 7, { growth: true, prospects: file, talk: true });

it('gives the GM different reads within a position before there is any junior tape', () => {
  const st = start();
  for (const position of ['C', 'LW', 'RW', 'LD', 'RD', 'G']) {
    const group = st.prospects!.filter(p => p.position === position && p.id.startsWith('p2027-')).slice(0, 10);
    expect(group).toHaveLength(10);
    const answers = group.map(p => {
      const { key } = interviewView(st, p).choices.find(c => c.key.startsWith('type.0.'))!;
      const met = interviewTurn(st, p.id, key);
      const turn = interviewFor(met, p.id)!.turns[0]!;
      const reply = interviewOptions(met, p.id, key + '.next')[0]!;
      // Substituting the name of a team doesn't change the read.
      return [turn.reply, reply].map(line => line.replaceAll(p.team, 'team'));
    });
    for (const i of [0, 1]) expect(new Set(answers.map(pair => pair[i])).size, position).toBeGreaterThanOrEqual(4);
  }
});

it('leaves an earlier answer intact and the original follow-up open after an upgrade', () => {
  const st = start();
  const centre = st.prospects!.find(p => p.name === 'Braden Tessier')!;
  const { key } = interviewView(st, centre).choices.find(c => c.key.startsWith('type.'))!;
  const met = interviewTurn(st, centre.id, key);
  const original = interviewFor(met, centre.id)!.turns[0]!;
  original.reply = 'Tie up the centre. I don’t want him getting a free run at our goalie.';
  const loaded = loadFromJson(saveToJson(met), leagueFile(), undefined, file);
  const next = interviewTurn(loaded, centre.id, key + '.next');
  expect(interviewFor(next, centre.id)!.turns).toEqual([original, expect.objectContaining({
    key: key + '.next', subject: original.subject, question: 'What if their centre goes straight out to the point?',
  })]);
});

it.each(['opening', '2026-11-02', '2027-03-30'])('keeps all six answers distinct in a room of sixty at %s', date => {
  const base = start();
  let st = date === 'opening' ? base : simUntil(base, fakeSim(), { date });
  const group = ['C', 'LW', 'RW', 'LD', 'RD', 'G'].flatMap(position =>
    st.prospects!.filter(p => p.position === position && p.id.startsWith('p2027-')).slice(0, 10));
  const heard = new Set<string>();
  for (const p of group) {
    for (let turn = 0; turn < 6; turn++) {
      const { key } = interviewView(st, p).choices[0]!;
      const offered = interviewOptions(st, p.id, key);
      expect(new Set(offered).size).toBe(offered.length);
      expect(offered.some(s => heard.has(s))).toBe(false);
      const choice = turn % 2 ? offered.length - 1 : 0;
      st = interviewTurn(st, p.id, key, choice);
      const answer = interviewFor(st, p.id)!.turns[turn]!;
      expect(answer.reply).toBe(offered[choice]);
      heard.add(answer.reply);
    }
  }
  expect(heard.size).toBe(360);
}, 60_000);
