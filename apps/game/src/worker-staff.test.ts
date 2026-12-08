/** The Staff page through the worker: the views, the Auto scouting command (the next month honours it), and a save from before scouting. */
import { describe, expect, it } from 'vitest';
import { rig, FILE } from './ui/test-rig';
import type { AutoScoutReply, SendScoutReply, StaffPageView, StaffPickerView, Summary } from './protocol';

const staff = (r: ReturnType<typeof rig>) => r.call<StaffPageView>({ type: 'get', view: { kind: 'staff' } });
const season = (v: StaffPageView) => v.season.views;

describe('the staff view and the Auto scouting command', () => {
  it('a fresh game has seven scouts and the switch on; the command turns it off and on again and says where it stands', () => {
    const r = rig();
    r.call<Summary>({ type: 'new', club: 'VAN', seed: 5 });
    expect(staff(r)).toMatchObject({ auto: true });
    expect(staff(r).scouts).toHaveLength(7);
    expect(r.call<AutoScoutReply>({ type: 'autoScout', on: false })).toEqual({ auto: false });
    expect(staff(r).auto).toBe(false);
    expect(r.call<AutoScoutReply>({ type: 'autoScout', on: true })).toEqual({ auto: true });
    expect(staff(r).auto).toBe(true);
  });
  it('with auto off a month is played with no new viewings unless a man is starred (then he is watched); with it on the staff watch the class', () => {
    const off = rig();
    off.call({ type: 'new', club: 'VAN', seed: 5 });
    off.call({ type: 'autoScout', on: false });
    off.call({ type: 'sim', stop: { date: '2026-12-15' } });
    expect(season(staff(off))).toBe(0);
    const board = off.call<{ rows: { id: string; league: string }[] }>({ type: 'get', view: { kind: 'draftBoard' } }).rows;
    const star = board.find((x) => x.league.length > 0)!;
    off.call({ type: 'star', prospect: star.id });
    off.call({ type: 'sim', stop: { date: '2027-01-15' } });
    const seen = off.call<{ rows: { id: string; seen: number }[] }>({ type: 'get', view: { kind: 'draftBoard' } }).rows;
    expect(seen.find((x) => x.id === star.id)!.seen).toBeGreaterThan(0);
    expect(seen.filter((x) => x.seen > 0).map((x) => x.id)).toEqual([star.id]);
    const on = rig();
    on.call({ type: 'new', club: 'VAN', seed: 5 });
    on.call({ type: 'sim', stop: { date: '2026-12-15' } });
    expect(season(staff(on))).toBeGreaterThan(100);
  });
  it('a trip sent from the page shows on the scout\'s row and the picker leaves him out', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 5 });
    const pick = (): StaffPickerView => r.call<StaffPickerView>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } });
    const man = pick().rows[0]!;
    expect(r.call<SendScoutReply>({ type: 'sendScout', prospect: man.id, focus: 'type' })).toEqual({ sent: true });
    expect(staff(r).scouts[3]!.trips).toEqual([{ id: man.id, name: man.name, focus: 'type' }]);
    expect(pick().rows.map((x) => x.id)).not.toContain(man.id);
  });
  it('a save from before scouting opens with a staff and zeros; one from before focus shows its trips with none', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 5 });
    const man = r.call<StaffPickerView>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows[0]!;
    r.call({ type: 'sendScout', prospect: man.id, focus: 'comp' });
    const json = r.call<string>({ type: 'get', view: { kind: 'save' } });
    const old = JSON.parse(json) as Record<string, unknown>;
    for (const k of ['sentFor', 'learned']) delete old[k];
    const a = rig();
    a.call({ type: 'load', json: JSON.stringify(old) });
    expect(staff(a).scouts.flatMap((s) => s.trips)).toEqual([{ id: man.id, name: man.name, focus: null }]);
    for (const k of ['scouts', 'viewings', 'seenIn', 'sent', 'autoScout']) delete old[k];
    const b = rig();
    b.call({ type: 'load', json: JSON.stringify(old) });
    const v = staff(b);
    expect(v.scouts).toHaveLength(7);
    expect(v.scouts.every((s) => s.views === 0 && s.players === 0 && s.trips.length === 0)).toBe(true);
    expect(v.season).toEqual({ views: 0, players: 0, gems: 0 });
    expect(v.auto).toBe(true);
    expect(FILE).toBeDefined();
  });
});
