/** The player page's Drafted fact: the slot as the prospects file has it, "Undrafted" for a real man with none, nothing for a man the save invented. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { CareersFile, LeagueFile, ProspectsFile } from '@hockey/league';
import { Client } from '../client';
import type { FromWorker, PlayerView, Request } from '../protocol';
import { createHandler } from '../worker';
import { playerPage } from './player';
import type { App } from './app';

const FILE = leagueJson as unknown as LeagueFile;
const REAL = careersJson as unknown as CareersFile;
const PROS = prospectsJson as unknown as ProspectsFile;
const all = FILE.clubs.flatMap((c) => c.players);
const mcdavid = all.find((p) => p.name === 'Connor McDavid')!;
const undrafted = all.find((p) => PROS.drafted[p.id] === undefined)!;

function rig(withFile = true) {
  const handler = createHandler(undefined, FILE, REAL, undefined, withFile ? PROS : undefined);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
    return reply.data as T;
  };
  const view = (id: string) => call<PlayerView>({ type: 'get', view: { kind: 'player', id } } as never);
  const page = async (id: string): Promise<HTMLElement> => {
    const app = { client: { get: async (v: unknown) => call({ type: 'get', view: v } as never) }, summary: null, from: null, setSummary() {}, status() {}, refresh() {} } as unknown as App;
    const root = document.createElement('div');
    await playerPage(app, root, [id]);
    return root;
  };
  return { handler, call, view, page };
}
const fact = (root: HTMLElement): string | null => {
  const k = [...root.querySelectorAll('.kvs > *')].map((e) => e.textContent ?? '').join('|');
  const m = /Drafted(.*?)(\||$)/.exec(k);
  return m === null ? null : m[1]!;
};

describe('Drafted on the player page', () => {
  it('a new game shows McDavid at 2015 round 1 pick 1', async () => {
    const r = rig(); r.call({ type: 'new', club: 'VAN', seed: 1 } as never);
    expect(fact(await r.page(mcdavid.id))).toBe('2015 · Round 1 · Pick 1 · EDM');
  });
  it('a real man with no draft slot is Undrafted', async () => {
    const r = rig(); r.call({ type: 'new', club: 'VAN', seed: 1 } as never);
    expect(r.view(undrafted.id).drafted).toBeNull();
    expect(fact(await r.page(undrafted.id))).toBe('Undrafted');
  });
  it('a save from before this version, loaded, shows the draft fact', async () => {
    const r = rig(); r.call({ type: 'new', club: 'VAN', seed: 1 } as never);
    const old = JSON.parse(r.call<string>({ type: 'get', view: { kind: 'save' } } as never)) as { clubs: { players: Record<string, unknown>[] }[] };
    for (const c of old.clubs) for (const p of c.players) delete p.drafted;
    delete (old as Record<string, unknown>).prospects;
    const r2 = rig(); r2.call({ type: 'load', json: JSON.stringify(old) } as never);
    expect(fact(await r2.page(mcdavid.id))).toBe('2015 · Round 1 · Pick 1 · EDM');
  });
  it('a retired real man shows his', async () => {
    const r = rig(); r.call({ type: 'new', club: 'VAN', seed: 1 } as never);
    const st = JSON.parse(r.call<string>({ type: 'get', view: { kind: 'save' } } as never)) as { clubs: { players: { id: string }[] }[]; alumni?: Record<string, unknown> };
    for (const c of st.clubs) c.players = c.players.filter((p) => p.id !== mcdavid.id);
    st.alumni = { ...(st.alumni ?? {}), [mcdavid.id]: { name: mcdavid.name, position: mcdavid.position, nhlId: mcdavid.nhlId, club: 'EDM', last: '2026-27' } };
    const r2 = rig(); r2.call({ type: 'load', json: JSON.stringify(st) } as never);
    const root = await r2.page(mcdavid.id);
    expect(root.textContent).toContain('Retired');
    expect(fact(root)).toBe('2015 · Round 1 · Pick 1 · EDM');
  });
  it('a released man reads Released, not Retired', async () => {
    const r = rig(); r.call({ type: 'new', club: 'VAN', seed: 1 } as never);
    const st = JSON.parse(r.call<string>({ type: 'get', view: { kind: 'save' } } as never)) as { clubs: { players: { id: string }[] }[]; alumni?: Record<string, unknown> };
    for (const c of st.clubs) c.players = c.players.filter((p) => p.id !== mcdavid.id);
    st.alumni = { ...(st.alumni ?? {}), [mcdavid.id]: { name: mcdavid.name, position: mcdavid.position, nhlId: mcdavid.nhlId, club: 'EDM', last: '2026-27', left: 'released' } };
    const r2 = rig(); r2.call({ type: 'load', json: JSON.stringify(st) } as never);
    const root = await r2.page(mcdavid.id);
    expect(root.querySelector('.kvs')!.textContent).toContain('Released');
    expect(root.textContent).not.toContain('Retired');
  });
  it('a man the save invented shows no Drafted fact', async () => {
    const r = rig(); r.call({ type: 'new', club: 'VAN', seed: 1 } as never);
    const st = JSON.parse(r.call<string>({ type: 'get', view: { kind: 'save' } } as never)) as { clubs: { players: { id: string; nhlId?: number; drafted?: unknown }[] }[] };
    const p = st.clubs[0]!.players[0]!;
    p.id = 'inv-1'; p.nhlId = 0; delete p.drafted;
    const r2 = rig(); r2.call({ type: 'load', json: JSON.stringify(st) } as never);
    expect(r2.view('inv-1').drafted).toBeUndefined();
    expect(fact(await r2.page('inv-1'))).toBeNull();
  });
  it('the fallback client (no worker) shows the same', async () => {
    const c = new Client({ file: FILE, careers: REAL, prospects: PROS, makeWorker: () => { throw new Error('blocked'); } });
    await c.newGame('VAN', 1);
    const v = await c.get({ kind: 'player', id: mcdavid.id });
    expect(v.drafted).toEqual({ year: 2015, round: 1, pick: 1, club: 'EDM' });
  });
});

it('shows asking terms instead of a signed contract for a free agent', async () => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 1 } as never);
  const player = { ...r.view(mcdavid.id), club: '', contract: null,
    freeAgent: { from: 'EDM', ask: { years: 2, capHit: 7875000 } } };
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => player }, summary: null } as unknown as App, root, [mcdavid.id]);
  const metrics = root.querySelector('.pl-metrics')!.textContent;
  expect(metrics).toContain('Asking$7.875M');
  expect(metrics).toContain('Years2');
  expect(metrics).not.toContain('Signed through');
});
