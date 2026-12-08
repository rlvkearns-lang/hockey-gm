/** The board's panel and table under slow replies: a late answer never replaces a newer choice, a star leaves the table where it is, a new game forgets the choice. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { LeagueFile, ProspectsFile } from '@hockey/league';
import type { FromWorker, Request, StarReply, SendScoutReply } from '../protocol';
import { Client } from '../client';
import { createHandler } from '../worker';
import type { App } from './app';
import { draftPage } from './draft';
import { typeAbbr } from '../type-abbr';
import { forgetSelections, shortRole } from './prospects';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;

function rig() {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROS);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error(reply?.type === 'reply' && !reply.ok ? reply.error : 'no reply');
    return reply.data as T;
  };
  call({ type: 'new', club: 'VAN', seed: 1 } as never);
  /** Replies held back until released, in the order a test chooses. */
  const held: { star: (() => void)[]; send: (() => void)[] } = { star: [], send: [] };
  const later = <T,>(list: (() => void)[], run: () => T): Promise<T> => new Promise((res) => { list.push(() => res(run())); });
  const app = {
    client: {
      get: async (view: unknown) => call({ type: 'get', view } as never),
      star: (id: string) => later(held.star, () => call<StarReply>({ type: 'star', prospect: id } as never)),
      sendScout: (id: string, focus?: string) => later(held.send, () => call<SendScoutReply>({ type: 'sendScout', prospect: id, ...(focus === undefined ? {} : { focus }) } as never)),
    },
    summary: null, from: null, setSummary() {}, status() {}, refresh() {},
  } as unknown as App;
  return { app, held };
}
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const draw = async (app: App): Promise<HTMLElement> => { const root = document.createElement('div'); await draftPage(app, root); return root; };
const rows = (root: HTMLElement) => [...root.querySelectorAll('tbody tr')] as HTMLElement[];
const choose = async (root: HTMLElement, i: number) => { (rows(root)[i]!.querySelector('a.plink') as HTMLElement).click(); await flush(); };
const shown = (root: HTMLElement): string | null => root.querySelector('.pp')?.getAttribute('data-prospect') ?? null;
const idOf = (tr: HTMLElement): string => tr.dataset.id!;

describe('a late answer', () => {
  it('after "Send a scout" for A and a click on B, A\'s reply leaves B\'s panel', async () => {
    forgetSelections();
    const { app, held } = rig();
    const root = await draw(app);
    await choose(root, 3);
    expect(shown(root)).toBe(idOf(rows(root)[3]!));
    (root.querySelector('[data-act="send"]') as HTMLButtonElement).click();
    (root.querySelector('.pp-menu [data-focus="type"]') as HTMLButtonElement).click();
    await choose(root, 5);
    expect(shown(root)).toBe(idOf(rows(root)[5]!));
    held.send.shift()!();
    await flush();
    expect(shown(root)).toBe(idOf(rows(root)[5]!));
  });
  it('after a star for A and a click on B, A\'s reply leaves B\'s panel, and A\'s row has its mark', async () => {
    forgetSelections();
    const { app, held } = rig();
    const root = await draw(app);
    await choose(root, 2);
    (root.querySelector('button.star-toggle') as HTMLButtonElement).click();
    await choose(root, 6);
    held.star.shift()!();
    await flush();
    expect(shown(root)).toBe(idOf(rows(root)[6]!));
    expect(rows(root)[2]!.querySelector('.m-star')).not.toBeNull();
    expect(rows(root)[6]!.querySelector('.m-star')).toBeNull();
  });
});

describe('a star', () => {
  it('marks the row where it stands: the table and the row are the same elements afterwards', async () => {
    forgetSelections();
    const { app, held } = rig();
    const root = await draw(app);
    await choose(root, 4);
    const wrap = root.querySelector('.table-wrap')!, tr = rows(root)[4]!, count = rows(root).length;
    (root.querySelector('button.star-toggle') as HTMLButtonElement).click();
    held.star.shift()!();
    await flush();
    expect(root.querySelector('.table-wrap')).toBe(wrap);
    expect(rows(root)[4]).toBe(tr);
    expect(rows(root)).toHaveLength(count);
    expect(tr.querySelector('.m-star')).not.toBeNull();
    expect(tr.querySelector('a.plink')).not.toBeNull();
    // The panel says so too, and taking it off again clears the mark.
    expect(root.querySelector('button.star-toggle')!.getAttribute('aria-pressed')).toBe('true');
    (root.querySelector('button.star-toggle') as HTMLButtonElement).click();
    held.star.shift()!();
    await flush();
    expect(tr.querySelector('.m-star')).toBeNull();
  });
});

describe('a new game or a loaded save', () => {
  it('forgets the chosen man; the page asks for it through the client', async () => {
    forgetSelections();
    const { app } = rig();
    let root = await draw(app);
    await choose(root, 1);
    root = await draw(app);
    expect(shown(root)).not.toBeNull();
    forgetSelections();
    root = await draw(app);
    expect(shown(root)).toBeNull();
    expect(root.querySelector('tr.sel')).toBeNull();
  });
  it('the client tells the page after newGame and after load, not after other requests', async () => {
    let told = 0;
    const c = new Client({ file: FILE, onGame: () => { told++; } });
    await c.newGame('VAN', 1);
    expect(told).toBe(1);
    const json = await c.get({ kind: 'save' });
    await c.load(json);
    expect(told).toBe(2);
    await c.get({ kind: 'summary' });
    expect(told).toBe(2);
  });
});

describe('the words the table writes short', () => {
  it('writes each type as three letters, in the league\'s wording and the engine\'s; a goalie has none', () => {
    const full = ['Playmaker', 'Sniper', 'Speedster', 'Grinder', 'Enforcer', 'Power forward', 'Two-way forward', 'Shutdown forward', 'Offensive defenceman', 'Defensive defenceman', 'Two-way defenceman'];
    expect(full.map(typeAbbr)).toEqual(['PLM', 'SNP', 'SPD', 'GRN', 'ENF', 'PWF', 'TWF', 'SHD', 'OFD', 'DFD', 'TWD']);
    const engine = ['Playmaker', 'Sniper', 'Speedster', 'Grinder', 'Enforcer', 'Power Forward', 'Two-Way Forward', 'Shutdown Forward', 'Offensive Defenceman', 'Defensive Defenceman', 'Two-Way Defenceman'];
    expect(engine.map(typeAbbr)).toEqual(full.map(typeAbbr));
    expect(typeAbbr('Goalie')).toBeNull();
  });
  it('writes the biggest role in one word', () => {
    expect(shortRole('Franchise player')).toBe('Franchise');
    expect(shortRole('Top-pair defenceman')).toBe('Top-pair');
    expect(shortRole('Top-line forward')).toBe('Top-line');
  });
});
