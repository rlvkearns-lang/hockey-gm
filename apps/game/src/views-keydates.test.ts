/** The Calendar's key dates (the view): their order, the deadline's day, the playoffs' date once the bracket exists, the summer steps' days. */
import { describe, expect, it } from 'vitest';
import { addDays } from './format';
import { deadlineDay, type LeagueState } from '@hockey/league';
import { clubScheduleView } from './views';
import type { ClubScheduleView, KeyDate } from './protocol';
import { rig } from './ui/test-rig';

const cs = (r: ReturnType<typeof rig>) => r.call<ClubScheduleView>({ type: 'get', view: { kind: 'clubSchedule' } });
const by = (v: ClubScheduleView, kind: string): KeyDate => v.keyDates.find((k) => k.kind === kind)!;

describe('key dates: the view', () => {
  it('a new game: the season\'s dates in order, the deadline at start + deadlineDay, the playoffs without a date, the summer steps in order, nothing done', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 7 });
    const st = r.handler.state()!;
    const v = cs(r);
    expect(v.keyDates.map((k) => k.kind)).toEqual(['opener', 'deadline', 'seasonEnd', 'playoffs', 'lottery', 'combine', 'draft', 'resign', 'freeAgency']);
    expect(v.keyDates.map((k) => k.label)).toEqual(['Season opener', 'Trade deadline', 'Regular season ends', 'Playoffs begin', 'Lottery', 'Combine', 'Draft', 'Re-signing', 'Free agency']);
    const regular = st.schedule.filter((s) => s.round === undefined).map((s) => s.date).sort();
    expect(by(v, 'opener').date).toBe(regular[0]);
    expect(by(v, 'seasonEnd').date).toBe(regular[regular.length - 1]);
    expect(by(v, 'deadline').date).toBe(addDays(st.start, deadlineDay(st)));
    expect(by(v, 'playoffs').date).toBeNull();
    const summer = ['lottery', 'combine', 'draft', 'resign', 'freeAgency'].map((k) => by(v, k).date!);
    expect(summer.every((d) => d > by(v, 'seasonEnd').date!)).toBe(true);
    expect(summer).toEqual([...summer].sort());
    expect(by(v, 'freeAgency').date).toBe('2027-07-01');
    expect(v.keyDates.every((k) => !k.done)).toBe(true);
  });

  it('a date before today is done; the playoffs get their date once the bracket exists', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 7 });
    r.call({ type: 'sim', stop: { date: '2027-03-10' } });
    let v = cs(r);
    expect(by(v, 'opener').done).toBe(true);
    expect(by(v, 'deadline').done).toBe(true);
    expect(by(v, 'seasonEnd').done).toBe(false);
    expect(by(v, 'playoffs').date).toBeNull();
    r.call({ type: 'sim', stop: 'seasonEnd' });
    v = cs(r);
    const st = r.handler.state()!;
    const first = st.schedule.filter((s) => s.round !== undefined).map((s) => s.date).sort()[0]!;
    expect(by(v, 'playoffs').date).toBe(first);
    expect(by(v, 'seasonEnd').done).toBe(true);
  }, 60000);

  it('the summer steps have their dates and are done as the summer passes them', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 7 });
    r.call({ type: 'sim', stop: 'end' });
    const v = cs(r);
    expect(r.handler.state()!.offseason).not.toBeNull();
    expect(by(v, 'deadline').done).toBe(true);
    expect(by(v, 'playoffs').done).toBe(true);
    for (const k of ['lottery', 'draft', 'resign', 'freeAgency']) { expect(by(v, k).date, k).toMatch(/^2027-0[67]-\d\d$/); expect(by(v, k).done, k).toBe(false); }
    r.call({ type: 'lotteryReveal', all: true });
    const w = cs(r);
    expect(by(w, 'lottery').done).toBe(true);
    expect(by(w, 'draft').done).toBe(false);
  }, 120000);

  it('a league without trades has no deadline', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 7 });
    const st = r.handler.state()!;
    const { trade: _gone, ...bare } = st;
    expect(clubScheduleView(bare as LeagueState).keyDates.map((k) => k.kind)).toEqual(['opener', 'seasonEnd', 'playoffs', 'lottery', 'combine', 'draft', 'resign', 'freeAgency']);
  });
});
