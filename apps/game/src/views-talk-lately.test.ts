/** Task 10: what a scout has said to the GM lately about other players, for the prompt of his next note (`latelyOf`). */
import { describe, expect, it } from 'vitest';
import type { Message } from '@hockey/league';
import { latelyOf } from './views-talk';

let id = 0;
const m = (who: string, prospect: string | null, text: string, extra: Partial<Message> = {}): Message => ({
  id: ++id, date: '2027-01-10', who, from: 'them', kind: 'trip', text, ...(prospect === null ? {} : { prospect: { id: prospect, name: `Kid ${prospect}` } }), ...extra,
});

describe('latelyOf', () => {
  it('up to four of his newest lines about other players, newest last, the AI words where kept', () => {
    id = 0;
    const msgs: Message[] = [
      m('s1', 'a', 'Old one about a.'),
      m('s1', 'b', 'About b.'),
      m('s2', 'c', 'Another scout about c.'),
      m('s1', 'x', 'About x himself.'),
      m('s1', 'c', 'Built-in about c.', { ai: 'The AI about c.' }),
      m('s1', null, 'A line about nobody.'),
      m('s1', 'd', 'About d.', { kind: 'draft' }),
      m('s1', 'e', 'My own words.', { from: 'me', kind: 'me' }),
      m('s1', 'f', 'About f.', { kind: 'near' }),
    ];
    expect(latelyOf(msgs, 's1', 'x')).toEqual(['About b.', 'The AI about c.', 'About d.', 'About f.']);
    // Only what he had said before the line being asked for.
    expect(latelyOf(msgs, 's1', 'x', 6)).toEqual(['Old one about a.', 'About b.', 'The AI about c.']);
  });
  it('none when he has said nothing about anyone else; a "not much to tell you" line is no line', () => {
    id = 0;
    expect(latelyOf([], 's1', 'x')).toEqual([]);
    expect(latelyOf([m('s1', 'x', 'About him.'), m('s2', 'y', 'Other scout.')], 's1', 'x')).toEqual([]);
    expect(latelyOf([m('s1', 'y', "Haven't seen enough of him to say much.")], 's1', 'x')).toEqual([]);
  });
});
