import { describe, expect, it } from 'vitest';
import type { OffseasonView, Summary } from '../protocol';
import { NAV, topBar } from './nav';
import { offseasonPage } from './offseason';
import { page } from './test-rig';
import { termsText } from '../format';
import { market } from './market-rig';

const sel = <T extends Element = HTMLElement>(root: ParentNode, q: string) => root.querySelector(q) as T;

describe('the menu', () => {
  it('Contracts follows Roster in TEAM; Free agents follows Draft in LEAGUE', () => {
    const team = NAV.filter((n) => n.group === 'TEAM').map((n) => n.route);
    expect(team.slice(0, 2)).toEqual(['roster', 'contracts']);
    const league = NAV.filter((n) => n.group === 'LEAGUE').map((n) => n.route);
    expect(league[league.indexOf('draft') + 1]).toBe('free-agents');
    expect(NAV.find((n) => n.route === 'contracts')!.label).toBe('Contracts');
    expect(NAV.find((n) => n.route === 'free-agents')!.label).toBe('Free agents');
  });
});

describe('the top bar through the summer', () => {
  const bar = (s: Summary, route = 'home') => { const b = topBar(() => {}, () => {}); b.update(s, route); return b.el.querySelector('.sim')!; };
  it('Re-signing, then Free agency · Day n, then Start; the first problem when the team is not legal', () => {
    const r = market('resign');
    let s = r.sum();
    let a = sel<HTMLAnchorElement>(bar(s), 'a.btn.primary');
    expect(a.textContent).toBe('Re-signing');
    expect(a.getAttribute('href')).toBe('#/contracts');
    for (let i = 0; i < 5; i++) r.call({ type: 'marketNext' });
    s = r.sum();
    a = sel<HTMLAnchorElement>(bar(s), 'a.btn.primary');
    expect(a.textContent).toBe('Free agency · Day 1');
    expect(a.getAttribute('href')).toBe('#/free-agents');
    r.call({ type: 'autoContracts', on: true });
    r.call({ type: 'marketSim' });
    s = r.sum();
    expect(s.summer).toBe('ready');
    const start = bar(s).querySelector('[data-start]')!;
    expect(start.textContent).toBe(`Start ${s.nextSeason}`);
    const bad: Summary = { ...s, problem: 'Over the cap' };
    const link = sel<HTMLAnchorElement>(bar(bad), 'a.btn.primary');
    expect(link.textContent).toBe('Over the cap');
    expect(link.getAttribute('href')).toBe('#/contracts');
  });
});

describe('the off-season page through the market', () => {
  it('five steps, the current one lit, each a link; the foot button follows the step', async () => {
    const r = market('resign');
    let root = await page(offseasonPage, r.app);
    const chips = [...root.querySelectorAll('.os-steps > li')];
    expect(root.querySelector('ul.os-steps')).not.toBeNull();
    const links = [...root.querySelectorAll('.os-steps li a')] as HTMLAnchorElement[];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Lottery', '#/lottery'], ['Draft', '#/draft'], ['Re-signing', '#/contracts'], ['Free agency', '#/free-agents']]);
    expect(chips.map((c) => c.textContent)).toEqual(['Lottery', 'Draft', 'Re-signing', 'Free agency', 'Ready']);
    expect(chips.map((c) => c.classList.contains('on'))).toEqual([false, false, true, false, false]);
    expect(chips.map((c) => c.classList.contains('done'))).toEqual([true, true, false, false, false]);
        const foot = () => [...root.querySelectorAll('.os-foot button, .os-foot a')];
    expect(foot().map((b) => b.textContent)).toEqual(['Re-signing']);
    expect(foot()[0]!.getAttribute('href')).toBe('#/contracts');
    for (let i = 0; i < 5; i++) r.call({ type: 'marketNext' });
    root = await page(offseasonPage, r.app);
    expect(foot().map((b) => b.textContent)).toEqual(['Free agency']);
    expect(foot()[0]!.getAttribute('href')).toBe('#/free-agents');
    expect(root.textContent).not.toMatch(/\bclubs?\b/i);
  });

  it('Signed and Left lists show only when not empty; the problems label sits by a greyed Start', async () => {
    const r = market('resign');
    r.call({ type: 'autoContracts', on: true });
    r.call({ type: 'marketSim' });
    const real = r.call<OffseasonView>({ type: 'get', view: { kind: 'offseason' } });
    let root = await page(offseasonPage, r.app);
    expect(root.querySelector('.os-signed')).toBe(real.signed.length === 0 ? null : root.querySelector('.os-signed'));
    const get = r.app.client.get as (v: never) => Promise<unknown>;
    const fake: OffseasonView = {
      ...real, problems: ['Over the cap'],
      signed: [{ id: real.rookies[0]?.id ?? 'x', name: 'Alex Test', position: 'C', from: 'EDM', years: 4, capHit: 6_500_000 }],
      left: [{ id: 'y', name: 'Sam Gone', position: 'LW', to: 'TOR', years: 2, capHit: 1_000_000 }, { id: 'z', name: 'No Deal', position: 'D', to: null, years: null, capHit: null }],
    };
    (r.app.client as unknown as { get: unknown }).get = async (v: { kind: string }) => (v.kind === 'offseason' ? fake : get(v as never));
    root = await page(offseasonPage, r.app);
    expect(sel(root, '.os-signed').textContent).toContain('4 yrs · $6.5M');
    expect(sel(root, '.os-left').textContent).toContain('Unsigned');
    expect(sel(root, '.os-left').textContent).toContain('2 yrs · $1.0M');
    const start = sel<HTMLButtonElement>(root, '.os-foot [data-start]');
    expect(start.disabled).toBe(true);
    expect(sel(root, '.os-foot .problem').textContent).toBe('Over the cap');
  });
});

describe('a free agent', () => {
  it('his player page says "Free agent" and what he asks; his hover card too; no raw id on either', async () => {
    const r = market('fa');
    const man = r.pool().rows[0]!;
    const { playerPage } = await import('./player');
    const root = await page(playerPage, r.app, [man.id]);
    expect(root.textContent).toContain('Free agent');
    expect(root.textContent).toContain(termsText(man.ask));
    expect(root.querySelector('a[href="#/club/"]')).toBeNull();
    expect(root.textContent).not.toContain(man.id.length > 5 ? man.id : '\u0000');
    const card = r.call<import('../protocol').PlayerCard>({ type: 'get', view: { kind: 'playerCard', id: man.id } });
    const { content: cardContent } = await import('./player-card');
    const el = document.createElement('div');
    el.append(...cardContent(card));
    expect(el.textContent).toContain('Free agent');
    expect(el.textContent).toContain(termsText(man.ask));
  });
});
