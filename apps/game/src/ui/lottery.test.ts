/** What the draft page says when a command is refused: the words for the three known refusals, and an unknown one is an error, not a refusal. */
import { describe, expect, it } from 'vitest';
import type { DraftBoardView, Summary } from '../protocol';
import type { App } from './app';
import { runDraft } from './lottery';

const board = { year: 2027, rows: [], leagues: [] } as unknown as DraftBoardView;
const summary = {} as Summary;
function run(reply: { refused?: string } | Error) {
  const statuses: string[] = [];
  const shown: DraftBoardView[] = [];
  const app = { setSummary() {}, status: (t: string) => { statuses.push(t); } } as unknown as App;
  return runDraft(app, async () => { if (reply instanceof Error) throw reply; return { summary, board, ...reply }; }, (b) => { shown.push(b); }).then(() => ({ statuses, shown }));
}

describe('runDraft', () => {
  it('"not available" reads "Already picked"', async () => {
    expect((await run({ refused: 'abc is not available' })).statuses).toEqual(['Already picked']);
  });
  it('"on the clock" keeps its own words', async () => {
    expect((await run({ refused: 'Boston Bruins are on the clock, not Vancouver Canucks' })).statuses).toEqual(['Not your pick']);
  });
  it('a draft that is over shows the board and says nothing', async () => {
    const r = await run({});
    expect(r.statuses).toEqual([]);
    expect(r.shown).toEqual([board]);
  });
  it('an unknown error is shown as an error, never as a refusal', async () => {
    const r = await run(new Error('boom'));
    expect(r.statuses).toEqual(['Not done: boom']);
    expect(r.shown).toEqual([]);
    expect((await run({ refused: 'something odd' })).statuses).toEqual(['Not done: something odd']);
  });
});
