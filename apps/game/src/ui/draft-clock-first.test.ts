/**
 * The first pick of a draft is his (he won the lottery): the clock does not run while he is still on the lottery page.
 * It starts when he opens the Draft page, and from then on runs wherever he is, as for any later pick.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { clearClock } from '../draft-clock';
import type { DraftDayView } from '../protocol';
import { resetDraftClockUi, runningSeconds, syncDraftClock } from './draft-clock';

const day = (at: number): DraftDayView => ({ year: 2027, done: false, auto: false, at, onClock: { overall: at + 1, mine: true } }) as unknown as DraftDayView;

describe('the clock before the draft has begun', () => {
  beforeEach(() => { clearClock(); resetDraftClockUi(); });

  it('holding the first pick, no clock runs until the Draft page is opened; then it runs on every page', () => {
    syncDraftClock(day(0), 1000);
    expect(runningSeconds(1000)).toBeNull();
    syncDraftClock(day(0), 61000, true);
    expect(runningSeconds(61000)).toBe(180);
    syncDraftClock(day(0), 71000);
    expect(runningSeconds(71000)).toBe(170);
  });

  it('a later pick of his starts the clock wherever he is', () => {
    syncDraftClock(day(8), 1000);
    expect(runningSeconds(1000)).toBe(180);
  });
});
