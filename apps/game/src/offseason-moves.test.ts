/** The year's biggest trades and signings on the Off-season page: the view the worker gives, and the two sections it draws. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile, LeagueState } from '@hockey/league';
import type { FromWorker, OffseasonView, Request } from './protocol';
import { createHandler } from './worker';
import { offseasonView } from './views-growth';
import { offseasonPage } from './ui/offseason';
import type { App } from './ui/app';

const FILE = leagueJson as unknown as LeagueFile;
const tag = (id: string) => ({ id, name: `${id} Team`, colour: '#123456', conference: '', division: '' });

function played(): { st: LeagueState; view: OffseasonView } {
  const handler = createHandler(undefined, FILE);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  call({ type: 'new', club: 'TOR', seed: 4 });
  call({ type: 'sim', stop: 'end' });
  return { st: handler.state()!, view: call<OffseasonView>({ type: 'get', view: { kind: 'offseason' } }) };
}

describe('the view', () => {
  const { st, view } = played();
  it('gives the closed season\'s trades, five at most, as the page writes them', () => {
    const m = view.moves!;
    expect(m.trades.length).toBeGreaterThan(0);
    expect(m.trades.length).toBeLessThanOrEqual(5);
    const kept = st.history[0]!.moves!.trades;
    expect(m.trades.length).toBe(kept.length);
    const t = m.trades[0]!, k = kept[0]!;
    expect(t.date).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/);
    expect(t.a.id).toBe(k.from);
    expect(t.b.id).toBe(k.to);
    expect(t.aGets.map((x) => x.text).length).toBe(k.gets.length);
    expect(t.bGets.length).toBe(k.gives.length);
    expect(t.mine).toBe(k.from === 'TOR' || k.to === 'TOR');
  });
  it('a man who can still be opened has an id; a pick has its text only and no team in brackets', () => {
    const odd: LeagueState = { ...st, history: st.history.map((e) => ({ ...e, moves: {
      trades: [{ date: '2027-03-04', from: 'TOR', to: 'BOS',
        gives: [{ kind: 'player' as const, id: st.clubs[0]!.players[0]!.id, text: st.clubs[0]!.players[0]!.name }, { kind: 'pick' as const, text: '2028 1st (TOR)' }],
        gets: [{ kind: 'player' as const, id: 'nobody', text: 'Gone Man' }] }],
      signings: [{ id: 'nobody', name: 'Gone Man', position: 'C', from: null, to: 'VAN', years: 7, capHit: 9_500_000, kind: 'fa' as const },
        { id: st.clubs[0]!.players[0]!.id, name: 'Here Man', position: 'LW', from: 'TOR', to: 'TOR', years: 3, capHit: 1_000_000, kind: 'resign' as const }],
    } })) };
    const m = offseasonView(odd).moves!;
    expect(m.trades[0]!.bGets[0]!.id).toBe(st.clubs[0]!.players[0]!.id);
    expect(m.trades[0]!.bGets[1]).toEqual({ text: '2028 1st' });
    expect(m.trades[0]!.aGets).toEqual([{ text: 'Gone Man' }]);
    expect(m.trades[0]!.date).toBe('Mar 4');
    expect(m.trades[0]!.mine).toBe(true);
    expect(m.signings[0]).toMatchObject({ id: null, kind: 'fa', mine: false, from: null });
    expect(m.signings[1]).toMatchObject({ id: st.clubs[0]!.players[0]!.id, kind: 'resign', mine: true });
  });
  it('an old summer (no moves in its history entry) has none', () => {
    const old: LeagueState = { ...st, history: st.history.map(({ moves: _m, ...e }) => e) };
    expect(offseasonView(old).moves).toBeUndefined();
  });
});

describe('the page', () => {
  const base = { season: '2026-27', next: '2027-28', champion: tag('TOR'), finalist: tag('VAN'), club: { record: '1-0-0', rank: '1st Atlantic', playoffs: 'Missed' }, retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  const moves: NonNullable<OffseasonView['moves']> = {
    trades: [
      { date: 'Mar 4', a: tag('TOR'), b: tag('BOS'), aGets: [{ text: 'Man One', id: 'p1' }, { text: '2028 1st' }], bGets: [{ text: 'Man Two' }], mine: true },
      { date: 'Jan 9', a: tag('EDM'), b: tag('CGY'), aGets: [], bGets: [{ text: 'Prospect Name' }], mine: false },
    ],
    signings: [
      { id: 'p3', name: 'Big Name', position: 'C', team: tag('VAN'), from: null, years: 7, capHit: 9_500_000, kind: 'fa', mine: false },
      { id: null, name: 'Gone Name', position: 'D', team: tag('TOR'), from: null, years: 2, capHit: 1_000_000, kind: 'resign', mine: true },
    ],
  };
  const render = async (over: Partial<OffseasonView>) => { const root = document.createElement('div'); await offseasonPage({ client: { get: async () => ({ ...base, ...over }) }, startSeason: async () => {} } as unknown as App, root); return root; };
  const sec = (root: HTMLElement, title: string) => [...root.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent === title);

  it('draws both headings with their rows', async () => {
    const root = await render({ moves });
    const trades = sec(root, 'Biggest trades')!, signs = sec(root, 'Biggest signings')!;
    expect(trades.querySelectorAll('li.mv-row').length).toBe(2);
    expect(signs.querySelectorAll('li.mv-row').length).toBe(2);
    const first = trades.querySelector('li.mv-row')!;
    expect(first.querySelector('.mv-date')!.textContent).toBe('Mar 4');
    expect(first.querySelectorAll('.mv-side').length).toBe(2);
    expect(first.querySelectorAll('.mv-mark .club').length).toBe(2);
    expect(first.querySelector('a.plink')!.textContent).toBe('Man One');
    expect(first.textContent).toContain('2028 1st');
    expect(first.querySelectorAll('a.plink').length).toBe(1);
  });
  it('a signing: name link, position, mark, years and money, a badge; a man who cannot be opened is text', async () => {
    const root = await render({ moves });
    const rows = [...sec(root, 'Biggest signings')!.querySelectorAll('li.mv-row')];
    expect(rows[0]!.querySelector('a.plink')!.textContent).toBe('Big Name');
    expect(rows[0]!.querySelector('.mv-pos')!.textContent).toBe('C');
    expect(rows[0]!.querySelector('.mv-terms')!.textContent).toBe('7 YR · $9.5M');
    expect(rows[0]!.querySelector('.badge')!.textContent).toBe('UFA');
    expect(rows[1]!.querySelector('a.plink')).toBeNull();
    expect(rows[1]!.querySelector('.mv-name')!.textContent).toBe('Gone Name');
    expect(rows[1]!.querySelector('.badge')!.textContent).toBe('RE-SIGNED');
  });
  it('a row with the team in it carries the accent mark', async () => {
    const root = await render({ moves });
    const t = [...sec(root, 'Biggest trades')!.querySelectorAll('li.mv-row')];
    expect(t.map((r) => r.classList.contains('mine'))).toEqual([true, false]);
    const s = [...sec(root, 'Biggest signings')!.querySelectorAll('li.mv-row')];
    expect(s.map((r) => r.classList.contains('mine'))).toEqual([false, true]);
  });
  it('a heading only when it has rows; no sections without moves; no "club"', async () => {
    const only = await render({ moves: { trades: [], signings: moves.signings } });
    expect(sec(only, 'Biggest trades')).toBeUndefined();
    expect(sec(only, 'Biggest signings')).toBeDefined();
    const none = await render({});
    expect(sec(none, 'Biggest trades')).toBeUndefined();
    expect(sec(none, 'Biggest signings')).toBeUndefined();
    const all = await render({ moves });
    expect(all.textContent).not.toMatch(/club/i);
  });
});
