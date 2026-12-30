import { expect, it } from 'vitest';
import prospects from '@hockey/data/prospects.json';
import { newLeague, type ProspectsFile } from '../src/index';
import { interviewFor, interviewOptions, interviewTurn, interviewView } from '../src/interviews';
import { leagueFile } from './helpers';

it('keeps goalies in the crease even when the GM has heard the first character answers', () => {
  let st = newLeague(leagueFile(), 'VAN', 7, { growth: true, prospects: prospects as unknown as ProspectsFile, talk: true });
  const group = st.prospects!.filter(p => p.position === 'G' && p.id.startsWith('p2027-'));
  const heard = new Set<string>();
  const subjects = new Set<string>();
  // Use the same room for the entire class. A lone interview never exercises the alternate lines.
  for (const p of group) {
    const { key } = interviewView(st, p).choices.find(c => c.key.startsWith('character.'))!;
    for (const turn of [key, key + '.next']) {
      const replies = interviewOptions(st, p.id, turn);
      expect(replies.length).toBeGreaterThan(0);
      for (const reply of replies) {
        expect(reply, p.name).not.toMatch(/\bshifts?\b|over the boards/i);
        expect(heard.has(reply)).toBe(false);
      }
      st = interviewTurn(st, p.id, turn);
      const answer = interviewFor(st, p.id)!.turns.at(-1)!;
      subjects.add(answer.subject);
      heard.add(answer.reply);
    }
  }
  expect(group.length).toBeGreaterThan(20);
  expect(subjects.size).toBe(2);
  expect(heard.size).toBe(2 * group.length);
});
