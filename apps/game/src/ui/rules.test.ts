/** The league settings: every rule has a row, a press changes the league and the save keeps it, and a new game starts with what was picked. */
import { describe, expect, it } from 'vitest';
import { RULES } from '@hockey/league';
import type { App } from './app';
import type { Summary } from '../protocol';
import { RULE_ROWS, ruleRows } from './rules';
import { settingsPage } from './settings';
import { flush, rig } from './test-rig';

const pressed = (root: Element) => Object.fromEntries([...root.querySelectorAll<HTMLElement>('.rule')].map((r) => [r.dataset.rule, r.querySelector<HTMLElement>('[aria-pressed="true"]')!.dataset.value]));

describe('league settings', () => {
  it('has a row for every rule, with exactly its choices', () => {
    expect(RULE_ROWS.map((r) => r.key).sort()).toEqual(Object.keys(RULES).sort());
    for (const r of RULE_ROWS) expect(r.choices.map((c) => c[0]).sort()).toEqual(Object.keys(RULES[r.key]).sort());
  });

  it('with injuries off there is nothing to end a career', () => {
    const el = ruleRows({ injuries: 'off' }, () => {});
    const ending = el.querySelectorAll<HTMLButtonElement>('[data-rule="ending"] button');
    expect([...ending].every((b) => b.disabled)).toBe(true);
    el.querySelector<HTMLButtonElement>('[data-rule="injuries"] [data-value="often"]')!.click();
    expect([...ending].some((b) => b.disabled)).toBe(false);
  });

  it('Settings changes this league, and the save keeps it', async () => {
    const r = rig();
    const app = { summary: r.call<Summary>({ type: 'new', club: 'VAN', seed: 5 } as never), setSummary(s: Summary) { app.summary = s; }, status() {},
      client: { get: async (view: unknown) => r.call({ type: 'get', view } as never), rules: async (change: unknown) => r.call({ type: 'rules', change } as never) } };
    const root = document.createElement('div');
    await settingsPage(app as unknown as App, root, []);
    expect(Object.values(pressed(root))).toEqual(RULE_ROWS.map((x) => x.key === 'injuries' ? app.summary.rules!.injuries : 'normal'));
    root.querySelector<HTMLButtonElement>('[data-rule="draft"] [data-value="strong"]')!.click();
    root.querySelector<HTMLButtonElement>('[data-rule="trades"] [data-value="busy"]')!.click();
    await flush();
    expect(app.summary.rules).toMatchObject({ draft: 'strong', trades: 'busy' });
    const again = rig(), json = r.call<string>({ type: 'get', view: { kind: 'save' } } as never);
    expect(again.call<Summary>({ type: 'load', json } as never).rules).toEqual(app.summary.rules);
    expect(() => r.call({ type: 'rules', change: { draft: 'nonsense' } } as never)).toThrow();
  });
});
