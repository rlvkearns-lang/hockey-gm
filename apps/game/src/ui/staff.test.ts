/** The Staff page as DOM: the scouts table, the three figures, the Auto scouting switch, each scout's trips (focus, cancel) and the "Send a scout" form. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { StaffPageView } from '../protocol';
import { forgetStaffForm, staffPage } from './staff';
import { click, flush, open, page, pick, rig, saves } from './test-rig';

let midSeason = '', closed = '';
beforeAll(() => { ({ midSeason, closed } = saves()); }, 120000);
beforeEach(() => { document.body.replaceChildren(); forgetStaffForm(); });

const r$ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as E;
const all = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll(sel)] as E[];
const text = (e: Element) => e.textContent ?? '';
const row = (root: HTMLElement, id: string) => r$(root, `tr[data-scout="${id}"]`);
const detail = (root: HTMLElement, id: string) => r$(root, `tr[data-trips="${id}"]`);
const staffOf = (rg: ReturnType<typeof open>) => rg.call<StaffPageView>({ type: 'get', view: { kind: 'staff' } });

describe('the table, the figures and the switch', () => {
  it('has a heading, seven scouts with region, viewings, players and trips, and three figures', async () => {
    const rg = open(midSeason);
    const root = await page(staffPage, rg.app);
    expect(text(r$(root, 'h1'))).toBe('Staff');
    expect(all(root, 'thead th').map(text)).toEqual(['SCOUT', 'REGION', 'VIEWINGS', 'PLAYERS', 'TRIPS']);
    const v = staffOf(rg);
    const rows = all(root, 'tr.staff-scout');
    expect(rows).toHaveLength(7);
    rows.forEach((tr, i) => {
      const s = v.scouts[i]!;
      const cells = all(tr, 'td').map(text);
      expect(cells[0]).toContain(s.name);
      expect(cells.slice(1, 3)).toEqual([s.region, String(s.views)]);
      expect(cells.slice(3)).toEqual([String(s.players), `0 of ${s.limit}`]);
    });
    expect(all(root, '.pp-num').map((n) => [text(r$(n, 'b')), text(r$(n, 'i'))])).toEqual([
      [String(v.season.views), 'VIEWINGS'], [String(v.season.players), 'PLAYERS SEEN'], [String(v.season.gems), 'GEMS']]);
    expect(v.season.views).toBeGreaterThan(0);
  });
  it('says nothing else: no club, no hiring or salaries, no explaining sentence', async () => {
    const rg = open(midSeason);
    const root = await page(staffPage, rg.app);
    expect(text(root)).not.toMatch(/\bclubs?\b|hire|salary|salaries|coach/i);
    expect(all(root, 'p').length).toBe(0);
  });
  it('the Auto scouting switch is on, sends autoScout when pressed, and shows the new state', async () => {
    const rg = open(midSeason);
    const root = await page(staffPage, rg.app);
    const sw = r$<HTMLButtonElement>(root, 'button.switch[data-act="auto"]');
    expect(text(sw)).toBe('Auto scouting');
    expect(sw.getAttribute('aria-pressed')).toBe('true');
    await click(sw);
    expect(rg.sent.at(-1)).toEqual({ type: 'autoScout', on: false });
    expect(r$(root, 'button.switch[data-act="auto"]').getAttribute('aria-pressed')).toBe('false');
    expect(staffOf(rg).auto).toBe(false);
    await click(r$(root, 'button.switch[data-act="auto"]'));
    expect(rg.sent.at(-1)).toEqual({ type: 'autoScout', on: true });
    expect(r$(root, 'button.switch[data-act="auto"]').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('the trips', () => {
  it('lists a trip as a prospect link with a focus select and Cancel, and counts "n of m" for the scout', async () => {
    const rg = open(midSeason);
    const man = rg.call<{ rows: { id: string; name: string }[] }>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows[0]!;
    rg.call({ type: 'sendScout', prospect: man.id, focus: 'comp' });
    const root = await page(staffPage, rg.app);
    const d = detail(root, 'scout4');
    const link = r$<HTMLAnchorElement>(d, 'a.plink');
    expect([text(link), link.getAttribute('href')]).toEqual([man.name, `#/prospect/${encodeURIComponent(man.id)}`]);
    const sel = r$<HTMLSelectElement>(d, 'select[aria-label^="Focus"]');
    expect(sel.value).toBe('comp');
    expect([...sel.options].map((o) => o.text)).toEqual(['None', 'Potential', 'Type', 'Likes and worries', 'Comp', 'Character']);
    expect(text(r$(row(root, 'scout4'), 'td:last-child'))).toBe(`1 of ${staffOf(rg).scouts[3]!.limit}`);
    expect(all(detail(root, 'scout1'), 'a.plink')).toHaveLength(0);
  });
  it('changing the focus sends setSendFocus (none: a plain trip) and keeps the trip', async () => {
    const rg = open(midSeason);
    const man = rg.call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows[0]!;
    rg.call({ type: 'sendScout', prospect: man.id, focus: 'comp' });
    const root = await page(staffPage, rg.app);
    pick(r$<HTMLSelectElement>(detail(root, 'scout4'), 'select[aria-label^="Focus"]'), 'character');
    await flush();
    expect(rg.sent.at(-1)).toEqual({ type: 'setSendFocus', prospect: man.id, focus: 'character' });
    expect(staffOf(rg).scouts[3]!.trips[0]!.focus).toBe('character');
    pick(r$<HTMLSelectElement>(detail(root, 'scout4'), 'select[aria-label^="Focus"]'), 'none');
    await flush();
    expect(rg.sent.at(-1)).toEqual({ type: 'setSendFocus', prospect: man.id, focus: null });
    expect(staffOf(rg).scouts[3]!.trips[0]!.focus).toBeNull();
    expect(r$<HTMLSelectElement>(detail(root, 'scout4'), 'select[aria-label^="Focus"]').value).toBe('none');
  });
  it('Cancel takes the trip off', async () => {
    const rg = open(midSeason);
    const man = rg.call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows[0]!;
    rg.call({ type: 'sendScout', prospect: man.id });
    const root = await page(staffPage, rg.app);
    await click(r$(detail(root, 'scout4'), 'button[data-act="cancel"]'));
    expect(rg.sent.at(-1)).toEqual({ type: 'cancelSend', prospect: man.id });
    expect(staffOf(rg).scouts[3]!.trips).toEqual([]);
    expect(all(detail(root, 'scout4'), 'a.plink')).toHaveLength(0);
    expect(text(r$(row(root, 'scout4'), 'td:last-child'))).toMatch(/^0 of /);
  });
});

describe('Send a scout', () => {
  it('opens a form in place with the region\'s class (rank, name, position, what is known), filters by name, and sends with the chosen part', async () => {
    const rg = open(midSeason);
    const root = await page(staffPage, rg.app);
    const picker = rg.call<{ rows: { id: string; name: string; rank: number; menu: string[]; known: string[] }[] }>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows;
    expect(r$(detail(root, 'scout4'), '.staff-form')).toBeNull();
    await click(r$(detail(root, 'scout4'), 'button[data-act="send"]'));
    const form = r$(detail(root, 'scout4'), '.staff-form');
    const lines = all(form, '.staff-pick');
    expect(lines).toHaveLength(picker.length);
    expect(text(lines[0]!)).toContain(picker[0]!.name);
    expect(text(lines[0]!)).toContain(String(picker[0]!.rank));
    expect(r$(lines[0]!, 'a.plink').getAttribute('href')).toBe(`#/prospect/${encodeURIComponent(picker[0]!.id)}`);
    // Filter by name: type a part of one name.
    const target = picker[3]!;
    const part = target.name.split(' ').at(-1)!.slice(0, 4).toLowerCase();
    const input = r$<HTMLInputElement>(form, 'input[type="search"]');
    input.value = part; input.dispatchEvent(new Event('input'));
    const shown = all(form, '.staff-pick').filter((l) => !l.hidden);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(lines.length);
    expect(shown.every((l) => text(l).toLowerCase().includes(part))).toBe(true);
    // Choose him, choose what to learn from his menu (parts known are left out), send.
    const mine = shown.find((l) => l.getAttribute('data-id') === target.id)!;
    await click(mine);
    const learn = r$<HTMLSelectElement>(form, 'select[aria-label="Learn"]');
    expect([...learn.options].map((o) => o.value)).toEqual(target.menu);
    pick(learn, target.menu.at(-1)!);
    await click(r$(form, 'button[data-act="send-go"]'));
    expect(rg.sent.at(-1)).toEqual({ type: 'sendScout', prospect: target.id, focus: target.menu.at(-1) });
    expect(staffOf(rg).scouts[3]!.trips.map((t) => t.id)).toEqual([target.id]);
    expect(all(detail(root, 'scout4'), 'a.plink').map(text)).toEqual([target.name]);
    expect(r$(detail(root, 'scout4'), '.staff-form')).toBeNull();
  });
  it('a scout with no one to send to says so with a dash, and a full scout cannot send more', async () => {
    const rg = open(midSeason);
    const limit = staffOf(rg).scouts[3]!.limit;
    const men = rg.call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows.slice(0, limit);
    for (const m of men) rg.call({ type: 'sendScout', prospect: m.id });
    const root = await page(staffPage, rg.app);
    expect(text(r$(row(root, 'scout4'), 'td:last-child'))).toBe(`${limit} of ${limit}`);
    expect(r$<HTMLButtonElement>(detail(root, 'scout4'), 'button[data-act="send"]').disabled).toBe(true);
    await click(r$(detail(root, 'scout7'), 'button[data-act="send"]'));
    expect(text(r$(detail(root, 'scout7'), '.staff-form'))).toContain('—');
  });
  it('no trip can be sent once the monthly steps are over (the closed season): the button is off', async () => {
    const rg = open(closed);
    const root = await page(staffPage, rg.app);
    expect(all<HTMLButtonElement>(root, 'button[data-act="send"]').every((b) => b.disabled)).toBe(true);
  });
});
