/** The AI voice on the page: the panel asks, shows the answer as text and the worker keeps it; a refusal turns it off; the Staff switch; no request with the setting off. */
import { beforeAll, afterEach, describe, expect, it } from 'vitest';
import type { ProspectPanelView, StaffPageView } from '../protocol';
import type { Sample } from '../ai-voice';
import type { App } from './app';
import { prospectPage } from './prospect';
import { staffPage } from './staff';
import { flush, open, page, saves } from './test-rig';

let midSeason = '';
beforeAll(() => { midSeason = saves().midSeason; }, 120000);
afterEach(() => { delete (globalThis as { claude?: unknown }).claude; });

const host = (sample: Sample | null): { asked: string[] } => {
  const asked: string[] = [];
  (globalThis as { claude?: unknown }).claude = { use: async (n: string) => (n === 'sample' && sample !== null ? ((p: string, o?: unknown) => { asked.push(p); return sample(p, o as never); }) : null) };
  return { asked };
};

/** A league mid-season with the AI voice on and a man who has a paragraph; `app` can also keep what the AI wrote and switch the voice. */
function ready(on = true, skip = 0) {
  const o = open(midSeason);
  if (on) o.call({ type: 'aiVoices', on: true });
  const board = o.call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'draftBoard' } }).rows;
  let man: ProspectPanelView | null = null;
  for (const r of board) {
    const v = o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: r.id } });
    if (v.report?.said != null && skip-- === 0) { man = v; break; }
  }
  const client = o.app.client as unknown as Record<string, unknown>;
  client.saidAi = async (prospect: string, k: string, text: string) => o.call({ type: 'saidAi', prospect, k, text } as never);
  client.aiVoices = async (on: boolean) => o.call({ type: 'aiVoices', on } as never);
  return { ...o, man: man!, id: man!.row.id };
}
const quote = (root: HTMLElement) => root.querySelector('.pp .pp-quote')!.textContent;

describe('the panel', () => {
  it('with the setting off v.ai is null and no request is made', async () => {
    const r = ready(false);
    expect(r.man.ai).toBeNull();
    const { asked } = host(async () => ({ text: 'Should not be asked.', truncated: false }));
    const root = await page(prospectPage, r.app, [r.id]);
    expect(asked).toEqual([]);
    expect(quote(root)).toBe(r.man.report!.said!.text);
  });
  it('draws the database paragraph, asks once, shows an answer with markup as plain text, and the worker stored it; a second open asks nothing', async () => {
    const r = ready();
    expect(r.man.ai).toMatchObject({ text: null });
    expect(r.man.ai!.prompt).toContain('Prospect:');
    const { asked } = host(async () => ({ text: '<b>Big</b> kid.', truncated: false }));
    const root = await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    expect(quote(root)).toBe('<b>Big</b> kid.');
    expect(root.querySelector('.pp-quote b')).toBeNull();
    const again = r.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: r.id } });
    expect(again.ai!.text).toBe('<b>Big</b> kid.');
    const root2 = await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    expect(root2.querySelector('.pp-quote')!.textContent).toBe('<b>Big</b> kid.');
  });
  it('a refusal keeps the database paragraph and the next Staff view has aiVoices false', async () => {
    const r = ready();
    host(async () => { throw { code: 'not_granted' }; });
    const root = await page(prospectPage, r.app, [r.id]);
    expect(quote(root)).toBe(r.man.report!.said!.text);
    expect(r.call<StaffPageView>({ type: 'get', view: { kind: 'staff' } }).aiVoices).toBe(false);
  });
  it('a failure (rate limited) changes nothing', async () => {
    const r = ready();
    const { asked } = host(async () => { throw { code: 'rate_limited' }; });
    const root = await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    expect(quote(root)).toBe(r.man.report!.said!.text);
    expect(r.call<StaffPageView>({ type: 'get', view: { kind: 'staff' } }).aiVoices).toBe(true);
  });
  it('a second open after a failure (an empty answer) asks nothing again', async () => {
    const r = ready(true, 1);
    const { asked } = host(async () => ({ text: '   ', truncated: false }));
    await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    const root2 = await page(prospectPage, r.app, [r.id]);
    expect(asked).toHaveLength(1);
    expect(quote(root2)).toBe(r.man.report!.said!.text);
    expect(r.call<StaffPageView>({ type: 'get', view: { kind: 'staff' } }).aiVoices).toBe(true);
  });
});

describe('the Staff switch', () => {
  const sw = (root: HTMLElement) => root.querySelector('button[data-act="ai"]') as HTMLButtonElement;
  it('with no window.claude it says Not available and stays off', async () => {
    const r = ready(false);
    const root = await page(staffPage, r.app);
    expect(sw(root).textContent).toBe('AI voices');
    expect(sw(root).getAttribute('aria-pressed')).toBe('false');
    sw(root).click(); await flush();
    expect(sw(root).textContent).toBe('Not available');
    expect(sw(root).getAttribute('aria-pressed')).toBe('false');
    expect(r.call<StaffPageView>({ type: 'get', view: { kind: 'staff' } }).aiVoices).toBe(false);
  });
  it('with the setting on but no host it shows off and Not available, asks the worker nothing and leaves the setting on', async () => {
    const r = ready(true);
    let calls = 0;
    (r.app.client as unknown as Record<string, unknown>).aiVoices = async () => { calls++; };
    const root = await page(staffPage, r.app);
    expect(sw(root).textContent).toBe('Not available');
    expect(sw(root).getAttribute('aria-pressed')).toBe('false');
    sw(root).click(); await flush();
    expect(sw(root).textContent).toBe('Not available');
    expect(sw(root).getAttribute('aria-pressed')).toBe('false');
    expect(calls).toBe(0);
    expect(r.call<StaffPageView>({ type: 'get', view: { kind: 'staff' } }).aiVoices).toBe(true);
  });
  it('with a host it turns on, and off again', async () => {
    const r = ready(false);
    host(async () => ({ text: 'x', truncated: false }));
    const root = await page(staffPage, r.app);
    sw(root).click(); await flush();
    expect(sw(root).getAttribute('aria-pressed')).toBe('true');
    expect(r.call<StaffPageView>({ type: 'get', view: { kind: 'staff' } }).aiVoices).toBe(true);
    sw(root).click(); await flush();
    expect(sw(root).getAttribute('aria-pressed')).toBe('false');
    expect(sw(root).textContent).toBe('AI voices');
  });
});
