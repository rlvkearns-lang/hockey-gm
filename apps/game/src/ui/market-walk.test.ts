/** The contracts market by clicks through the real pages, and what its views never carry. */
import { describe, expect, it } from 'vitest';
import type { ContractsView, FreeAgentsView } from '../protocol';
import { contractsPage } from './contracts';
import { freeAgentsPage } from './free-agents';
import { offseasonPage } from './offseason';
import { click, page } from './test-rig';
import { market } from './market-rig';

const sel = <T extends Element = HTMLElement>(root: ParentNode, q: string) => root.querySelector(q) as T;

describe('the summer by clicks', () => {
  it('a summer by clicks still reaches free agency', async () => {
    const r = market('resign');
    const contracts = await page(contractsPage, r.app);
    expect(r.sum().summer).toBe('resign');
    // Four days on with "Next day", the page stays; the last day's button opens free agency.
    for (let day = 1; day <= 4; day++) {
      expect(sel(contracts, '.draft-bar').textContent).toContain(`Day ${day} of 5`);
      await click(sel(contracts, 'button[data-act="resign-next"]'));
      expect(r.went).toEqual([]);
      expect(r.sum().summer).toBe('resign');
    }
    expect(contracts.querySelector('button[data-act="resign-next"]')).toBeNull();
    await click(sel(contracts, 'button[data-act="open-fa"]'));
    expect(r.went).toEqual(['#/free-agents']);
    expect(r.sum().summer).toBe('fa');
  });

  it('Contracts, Open free agency, Next day, Sim to the end, and the off-season page shows the next step', async () => {
    const r = market('resign');
    // Contracts: the window is open; four days on, then "Open free agency" closes it and takes the page to Free agents.
    const contracts = await page(contractsPage, r.app);
    expect(r.sum().summer).toBe('resign');
    for (let i = 0; i < 4; i++) await click(sel(contracts, 'button[data-act="resign-next"]'));
    await click(sel(contracts, 'button[data-act="open-fa"]'));
    expect(r.sent.at(-1)).toEqual({ type: 'marketNext' });
    expect(r.went).toEqual(['#/free-agents']);
    expect(r.sum().summer).toBe('fa');
    // Free agents: day 1, "Next day" goes to day 2 and stays, "Sim to the end" goes to the off-season.
    const pool = await page(freeAgentsPage, r.app);
    expect(sel(pool, '.draft-bar').textContent).toContain('Day 1 of 10');
    await click(sel(pool, 'button[data-act="next-day"]'));
    expect(r.sent.at(-1)).toEqual({ type: 'marketNext' });
    expect(sel(pool, '.draft-bar').textContent).toContain('Day 2 of 10');
    expect(r.went).toEqual(['#/free-agents']);
    await click(sel(pool, 'button[data-act="sim-end"]'));
    expect(r.sent.at(-1)).toEqual({ type: 'marketSim' });
    expect(r.went.at(-1)).toBe('#/offseason');
    expect(r.sum().summer).toBe('ready');
    // The off-season page: Free agency is behind, Ready is lit.
    const off = await page(offseasonPage, r.app);
    const chips = [...off.querySelectorAll('.os-steps > li')];
    expect(chips.map((c) => c.textContent)).toEqual(['Lottery', 'Draft', 'Re-signing', 'Free agency', 'Ready']);
    expect(chips.map((c) => c.classList.contains('on'))).toEqual([false, false, false, false, true]);
    expect(chips.map((c) => c.classList.contains('done'))).toEqual([true, true, true, true, false]);
  });
});

describe('what the market views never carry', () => {
  const hidden = new Set(['dev', 'ceil', 'level', 'teamPays', 'ability']);
  const keys = (v: unknown, out: string[] = []): string[] => {
    if (Array.isArray(v)) for (const x of v) keys(x, out);
    else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.push(k); keys(x, out); }
    return out;
  };

  it('the contracts and freeAgents views, as JSON, hold none of dev, ceil, level, teamPays, ability', () => {
    for (const at of ['resign', 'fa'] as const) {
      const r = market(at);
      const c = r.call<ContractsView>({ type: 'get', view: { kind: 'contracts' } });
      const f = r.call<FreeAgentsView>({ type: 'get', view: { kind: 'freeAgents' } });
      if (at === 'fa') expect(f.rows.length).toBeGreaterThan(0);
      expect(c.rows.length).toBeGreaterThan(0);
      for (const view of [c, f]) {
        const seen = keys(JSON.parse(JSON.stringify(view)));
        expect(seen.length).toBeGreaterThan(at === 'fa' || view === c ? 20 : 5);
        expect(seen.filter((k) => hidden.has(k)), at).toEqual([]);
      }
    }
  });
});
