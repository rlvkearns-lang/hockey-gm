/**
 * The Draft page's worker side: the panel view, sending a scout, the picks strip, the summer step's missing statistics, a save from before scouting in the middle of
 * a draft, and the past players file reaching the reports.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import type { LeagueFile, ProspectsFile } from '@hockey/league';
import type { DraftBoardView, DraftReply, FromWorker, ProspectPanelView, Request, SendScoutReply, Summary } from './protocol';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
const COMPS = compsJson as unknown as CompsFile;

function rig(comps: CompsFile | null = COMPS) {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROS, comps ?? undefined);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  return { handler, call };
}
type R = ReturnType<typeof rig>;
const board = (r: R) => r.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
const panel = (r: R, id: string) => r.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } });
const save = (r: R) => r.call<string>({ type: 'get', view: { kind: 'save' } });

let closed: string;
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  expect(r.call<{ summary: Summary }>({ type: 'sim', stop: 'end' }).summary.phase).toBe('offseason');
  closed = save(r);
}, 120000);
const open = (comps: CompsFile | null = COMPS): R => { const r = rig(comps); r.call({ type: 'load', json: closed }); return r; };

describe('sending a scout', () => {
  it('the command puts him on the list, the panel says so, and a month played gives him viewings', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 1 });
    // A man the auto scouting is not likely to reach first: the last of the public order.
    const id = board(r).rows.at(-1)!.id;
    expect(panel(r, id)).toMatchObject({ canSend: true, row: { sent: false, scouted: false } });
    expect(r.call<SendScoutReply>({ type: 'sendScout', prospect: id })).toEqual({ sent: true });
    expect(panel(r, id)).toMatchObject({ canSend: false, row: { sent: true, scouted: false } });
    // Sending twice changes nothing and is no error.
    expect(r.call<SendScoutReply>({ type: 'sendScout', prospect: id })).toEqual({ sent: true });
    expect(r.handler.state()!.sent).toEqual([id]);
    r.call({ type: 'sim', stop: { date: '2026-12-05' } });
    const st = r.handler.state()!;
    expect((st.viewings?.[id] ?? []).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(st.sent ?? []).not.toContain(id);
    // A man the staff has watched can be sent for a part of him it does not know yet.
    expect(panel(r, id)).toMatchObject({ canSend: true, row: { scouted: true, sent: false } });
    expect(board(r).rows.find((x) => x.id === id)!.scouted).toBe(true);
  }, 60000);
  it('an unknown prospect is an error', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 1 });
    expect(() => r.call({ type: 'sendScout', prospect: 'nobody' })).toThrow();
    expect(() => panel(r, 'nobody')).toThrow();
  });
});

describe('the picks the GM holds', () => {
  it('are empty until the lottery is turned over, then every pick the team holds; each made pick leaves the list', () => {
    const r = open();
    expect(board(r).picks).toEqual([]);
    r.call<DraftReply>({ type: 'lotteryReveal' });
    expect(board(r).picks).toEqual([]);
    const all = r.call<DraftReply>({ type: 'lotteryReveal', all: true }).board;
    const mine = all.day!.picks.filter((p) => p.mine).map((p) => p.overall);
    expect(mine.length).toBeGreaterThan(0);
    expect(all.picks).toEqual(mine);
    expect(all.picks).toEqual([...all.picks].sort((a, b) => a - b));
    const after = r.call<DraftReply>({ type: 'draftSim', until: 'mine' }).board;
    expect(after.day!.mineNext!.overall).toBe(mine[0]);
    // On the clock with his first pick: it still counts; once he has picked it is gone.
    const id = after.rows[0]!.id;
    expect(panel(r, id).canDraft).toBe(true);
    const done = r.call<DraftReply>({ type: 'draftPick', prospect: id }).board;
    expect(done.picks).toEqual(mine.slice(1));
    const end = r.call<DraftReply>({ type: 'draftSim', until: 'end' }).board;
    expect(end.picks).toEqual([]);
  });
  it('the panel offers the draft only to the team on the clock, and only for an undrafted man of this class', () => {
    const r = open();
    r.call<DraftReply>({ type: 'lotteryReveal', all: true });
    const first = r.handler.state()!.draft!.picks[0]!.club;
    expect(panel(r, board(r).rows[0]!.id).canDraft).toBe(first === 'VAN');
    const now = r.call<DraftReply>({ type: 'draftSim', until: 'mine' }).board;
    const id = now.rows[0]!.id;
    expect(panel(r, id).canDraft).toBe(true);
    // A man held by a team already (a real pick of an earlier year) is not draftable.
    const held = r.handler.state()!.prospects!.find((p) => p.club !== null)!;
    expect(panel(r, held.id).canDraft).toBe(false);
    r.call<DraftReply>({ type: 'draftAuto', on: true });
    expect(panel(r, id).canDraft).toBe(false);
  });
});

describe('the summer step', () => {
  it('has statistics beyond points and games while the draft runs, none from the day it is done until the next season starts', () => {
    const r = open();
    expect(board(r).rows.some((x) => x.position !== 'G' && x.s !== null && x.s > 0)).toBe(true);
    const sc = board(r).rows.find((x) => x.scouted && x.position !== 'G')!;
    expect(panel(r, sc.id).games.length).toBeGreaterThan(0);
    r.call<DraftReply>({ type: 'lotteryReveal', all: true });
    r.call<DraftReply>({ type: 'draftSim', until: 'end' });
    r.call({ type: 'marketSim' });
    const end = board(r);
    expect(end.rows.every((x) => x.s === null && x.plusMinus === null && x.pim === null)).toBe(true);
    const left = end.rows.find((x) => x.position !== 'G')!;
    const v = panel(r, left.id);
    expect(v.games).toEqual([]);
    expect(v.season.map((c) => c.k)).toEqual(['GP', 'G', 'A', 'P']);
  });
});

describe('a save from before scouting, in the middle of a draft', () => {
  it('shows every man unscouted, says "Not scouted" in the panel, and draft day still completes', () => {
    const old = JSON.parse(closed) as Record<string, unknown>;
    for (const k of ['scouts', 'viewings', 'seenIn', 'sent', 'autoScout']) delete old[k];
    const r = rig();
    r.call({ type: 'load', json: JSON.stringify(old) });
    const b = board(r);
    expect(b.rows).toHaveLength(300);
    expect(b.rows.every((x) => !x.scouted && x.seen === 0 && x.stars === null && x.range === null && x.type === null)).toBe(true);
    const v = panel(r, b.rows[0]!.id);
    expect(v.headline).toEqual(['NOT SCOUTED']);
    expect(v.report).toBeNull();
    r.call<DraftReply>({ type: 'lotteryReveal', all: true });
    r.call<DraftReply>({ type: 'draftSim', until: 'mine' });
    const end = r.call<DraftReply>({ type: 'draftSim', until: 'end' });
    expect(end.board.day!.done).toBe(true);
    expect(end.summary.summer).toBe('resign');
    expect(r.call<{ summary: Summary }>({ type: 'marketSim' }).summary.summer).toBe('ready');
  });
});

describe('the past players file', () => {
  it('reaches the panel: with it a report names a past player (no id), without it none', () => {
    const withFile = open();
    const ids = board(withFile).rows.filter((x) => x.scouted && x.type !== null).map((x) => x.id);
    const reports = ids.map((id) => panel(withFile, id).report!).filter((x) => x !== null);
    expect(reports.length).toBeGreaterThan(10);
    expect(reports.some((x) => x.comp !== null && x.comp.id === null)).toBe(true);
    const without = open(null);
    const bare = ids.map((id) => panel(without, id).report!).filter((x) => x !== null);
    expect(bare.some((x) => x.comp !== null && x.comp.id === null)).toBe(false);
    // The file is the worker's variable: it is never in the state or the save.
    expect(closed).not.toContain(COMPS.players[0]![0]);
  });
});
