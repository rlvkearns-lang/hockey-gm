/** The Staff page as DOM: the scouts table, the three figures, the Auto scouting switch, each scout's trips (focus, cancel) and the "Send a scout" form. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TUNING } from '@hockey/league';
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
    expect(all(root, 'thead th').map(text)).toEqual(['SCOUT', 'REGION', 'VIEWINGS', 'PLAYERS', 'TRIPS', 'GAMES']);
    const v = staffOf(rg);
    const rows = all(root, 'tr.staff-scout');
    expect(rows).toHaveLength(7);
    rows.forEach((tr, i) => {
      const s = v.scouts[i]!;
      const cells = all(tr, 'td').map(text);
      expect(cells[0]).toContain(s.name);
      expect(cells.slice(1, 3)).toEqual([s.region, String(s.views)]);
      expect(cells.slice(3)).toEqual([String(s.players), '0', `0 of ${TUNING.scouting.perMonth}`]);
    });
    // The third figure is the drawn stone labelled "Liked", not a word (final fix wave, item 13).
    expect(all(root, '.pp-num').map((n) => [text(r$(n, 'b')), n.querySelector('i svg')?.getAttribute('aria-label') ?? text(r$(n, 'i'))])).toEqual([
      [String(v.season.views), 'VIEWINGS'], [String(v.season.players), 'PLAYERS SEEN'], [String(v.season.gems), 'Liked']]);
    expect(v.season.views).toBeGreaterThan(0);
  });
  it('has no voice or talk labels under a scout\'s name and no AI switch', async () => {
    const rg = open(midSeason);
    const root = await page(staffPage, rg.app);
    expect(all(root, '.staff-voice').length).toBe(0);
    expect(root.querySelector('button[data-act="ai"]')).toBeNull();
    expect(Object.keys(staffOf(rg).scouts[0]!).sort()).toEqual(['calls', 'canPick', 'id', 'month', 'name', 'owed', 'players', 'region', 'trips', 'views']);
    expect(Object.keys(staffOf(rg)).sort()).toEqual(['auto', 'canSend', 'scouts', 'season']);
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
  it('lists a trip as a prospect link with a focus select and Cancel, and counts the trips and the games owed for the scout', async () => {
    const rg = open(midSeason);
    const man = rg.call<{ rows: { id: string; name: string }[] }>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows[0]!;
    rg.call({ type: 'sendScout', prospect: man.id, focus: 'comp' });
    const root = await page(staffPage, rg.app);
    const d = detail(root, 'scout4');
    const link = r$<HTMLAnchorElement>(d, 'a.plink');
    expect([text(link), link.getAttribute('href')]).toEqual([man.name, `#/prospect/${encodeURIComponent(man.id)}`]);
    const sel = r$<HTMLSelectElement>(d, 'select[aria-label^="Focus"]');
    expect(sel.value).toBe('comp');
    expect([...sel.options].map((o) => o.text)).toEqual(['None', 'Potential', 'Type', 'Strengths and concerns', 'Comp', 'Character']);
    expect(all(row(root, 'scout4'), 'td').slice(4).map(text)).toEqual(['1', `${TUNING.scouting.sentViews} of ${TUNING.scouting.perMonth}`]);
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
    expect(all(row(root, 'scout4'), 'td').slice(4).map(text)).toEqual(['0', `0 of ${TUNING.scouting.perMonth}`]);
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
    expect(picker.length).toBeGreaterThan(4);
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
  it('a scout with no one to send to has no Send button; a scout over his month\'s games shows it in the warning colour and can still send', async () => {
    const rg = open(midSeason);
    const per = TUNING.scouting.perMonth, each = TUNING.scouting.sentViews;
    const need = Math.floor(per / each) + 1;
    const men = rg.call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows.slice(0, need);
    expect(men.length).toBe(need);
    for (const m of men) rg.call({ type: 'sendScout', prospect: m.id });
    const root = await page(staffPage, rg.app);
    const cell = r$(row(root, 'scout4'), 'td[data-games]');
    expect(text(cell)).toBe(`${need * each} of ${per}`);
    expect(cell.classList.contains('staff-over')).toBe(true);
    expect(r$(row(root, 'scout1'), 'td[data-games]').classList.contains('staff-over')).toBe(false);
    expect(r$<HTMLButtonElement>(detail(root, 'scout4'), 'button[data-act="send"]').disabled).toBe(false);
    const empty = staffOf(rg).scouts.filter((s) => !s.canPick);
    for (const s of empty) expect(r$(detail(root, s.id), 'button[data-act="send"]')).toBeNull();
    expect(all(root, 'button[data-act="send"]')).toHaveLength(7 - empty.length);
  });
  it('a man hidden by the filter is no longer chosen; the Learn choice survives a redraw; after a cancel the list is read again', async () => {
    const rg = open(midSeason);
    const picker = rg.call<{ rows: { id: string; name: string; menu: string[] }[] }>({ type: 'get', view: { kind: 'staffPicker', scout: 'scout4' } }).rows;
    const sent = picker[1]!;
    rg.call({ type: 'sendScout', prospect: sent.id });
    const root = await page(staffPage, rg.app);
    await click(r$(detail(root, 'scout4'), 'button[data-act="send"]'));
    const form = () => r$(detail(root, 'scout4'), '.staff-form');
    expect(all(form(), '.staff-pick').map((l) => l.getAttribute('data-id'))).not.toContain(sent.id);
    const man = picker.find((m) => m.menu.length > 2 && m.id !== sent.id)!;
    await click(all(form(), '.staff-pick').find((l) => l.getAttribute('data-id') === man.id)!);
    pick(r$<HTMLSelectElement>(form(), 'select[aria-label="Learn"]'), man.menu[2]!);
    // A redraw (the trip's focus changed) keeps him and the Learn choice.
    pick(r$<HTMLSelectElement>(detail(root, 'scout4'), 'select[aria-label^="Focus"]'), 'comp');
    await flush();
    expect(r$<HTMLSelectElement>(form(), 'select[aria-label="Learn"]').value).toBe(man.menu[2]);
    expect(r$<HTMLButtonElement>(form(), 'button[data-act="send-go"]').disabled).toBe(false);
    // Hiding him by the filter unchooses him: Send is off.
    const input = r$<HTMLInputElement>(form(), 'input[type="search"]');
    input.value = 'zzzzqq'; input.dispatchEvent(new Event('input'));
    expect(r$<HTMLButtonElement>(form(), 'button[data-act="send-go"]').disabled).toBe(true);
    input.value = ''; input.dispatchEvent(new Event('input'));
    expect(r$<HTMLButtonElement>(form(), 'button[data-act="send-go"]').disabled).toBe(true);
    // Cancelling the trip puts the man back into the open form's list.
    await click(r$(detail(root, 'scout4'), 'button[data-act="cancel"]'));
    expect(all(form(), '.staff-pick').map((l) => l.getAttribute('data-id'))).toContain(sent.id);
  });
  it('no trip can be sent once the monthly steps are over (the closed season): the button is off', async () => {
    const rg = open(closed);
    const root = await page(staffPage, rg.app);
    expect(all<HTMLButtonElement>(root, 'button[data-act="send"]').every((b) => b.disabled)).toBe(true);
  });
});

describe('a scout\'s calls', () => {
  /** The mid-season save with calls of the first scout: stored oldest first, on a skater and a goalie nobody has played, a man who is gone, and a kind of call that has no mark. */
  function withCalls() {
    const j = JSON.parse(midSeason) as { scouts: { id: string }[]; clubs: { id: string; players: { id: string; name: string; position: string }[] }[]; stats: { regular: { skaters: Record<string, unknown>; goalies: Record<string, unknown> } }; talk: { calls: unknown[] } };
    const unplayed = (g: boolean) => j.clubs.flatMap((c) => c.players.map((p) => ({ ...p, club: c.id }))).find((p) => (p.position === 'G') === g && j.stats.regular.skaters[p.id] === undefined && j.stats.regular.goalies[p.id] === undefined)!;
    const sk = unplayed(false), gk = unplayed(true), scout = j.scouts[0]!.id;
    const call = (prospect: string, name: string, feeling: string, year: number, overall: number) => ({ scout, prospect, name, feeling, date: `${year}-03-01`, pick: { year, round: 1, overall, team: 'TOR' } });
    j.talk.calls = [call(sk.id, sk.name, 'must', 2023, 14), call(gk.id, gk.name, 'bust', 2023, 20), call('gone-9', 'Gone Man', 'for', 2025, 5), call(sk.id, sk.name, 'fine', 2025, 31)];
    return { json: JSON.stringify(j), scout, sk, gk, quiet: j.scouts[1]!.id };
  }
  it('a scout with calls opens to them, newest first, and closes again; the others do not open', async () => {
    const { json, scout, quiet } = withCalls();
    const rg = open(json);
    const root = await page(staffPage, rg.app);
    expect(all(root, 'tr.staff-calls')).toHaveLength(0);
    expect(row(root, quiet).querySelector('button.call-open')).toBeNull();
    await click(row(root, quiet));
    expect(all(root, 'tr.staff-calls')).toHaveLength(0);
    const btn = r$<HTMLButtonElement>(row(root, scout), 'button.call-open');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    await click(btn);
    const rows = all(root, `tr.staff-calls[data-calls="${scout}"] .call`);
    expect(rows).toHaveLength(4);
    expect(r$(root, `tr[data-scout="${scout}"] button.call-open`).getAttribute('aria-expanded')).toBe('true');
    expect(rows.map((c) => text(r$(c, '.call-pick')))).toEqual(['2025 R1 #31 TOR', '2025 R1 #5 TOR', '2023 R1 #20 TOR', '2023 R1 #14 TOR']);
    await click(r$(root, `tr[data-scout="${scout}"] button.call-open`));
    expect(all(root, 'tr.staff-calls')).toHaveLength(0);
    await click(row(root, scout));
    expect(all(root, 'tr.staff-calls')).toHaveLength(1);
  });
  it('each call has a gem for must and for, a cracked stone for bust and nothing else, what he is now, and a tick or a cross only when it came good or went bad', async () => {
    const { json, scout, sk, gk } = withCalls();
    const rg = open(json);
    const root = await page(staffPage, rg.app);
    await click(r$(row(root, scout), 'button.call-open'));
    const [fine, gone, bust, must] = all(root, `tr.staff-calls[data-calls="${scout}"] .call`) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(fine.querySelector('svg')).toBeNull();
    expect(gone.querySelector('svg.mark-gem')).not.toBeNull();
    expect(bust.querySelector('svg.mark-bust')).not.toBeNull();
    expect(must.querySelector('svg.mark-gem')).not.toBeNull();
    expect(text(r$(must, '.call-man'))).toContain(sk.name);
    expect(text(r$(bust, '.call-man'))).toContain(gk.name);
    expect(text(r$(gone, '.call-now'))).toBe('Not in the league');
    expect(gone.querySelector('.chip')).toBeNull();
    // A skater: games and points; his team as the game's chip; a goalie: games and wins.
    expect(text(r$(must, '.call-now'))).toMatch(/^[A-Z]{3}0 GP, 0 PTS, \d+$/);
    expect(text(r$(gone, '.call-now'))).toBe('Not in the league');
    expect(r$(must, '.call-now .chip')).not.toBeNull();
    expect(text(r$(bust, '.call-now'))).toMatch(/^[A-Z]{3}0 GP, 0 W, \d+$/);
    // A man he liked who has not played: he was wrong (a red cross); one he called a bust who has not: right (a green tick). The rest have neither.
    expect(r$(must, '.call-tick').getAttribute('data-mark')).toBe('bad');
    expect(r$(must, '.call-tick').getAttribute('aria-label')).toBe('Wrong');
    expect(r$(bust, '.call-tick').getAttribute('data-mark')).toBe('good');
    expect(r$(bust, '.call-tick').getAttribute('aria-label')).toBe('Right');
    expect(r$(must, '.call-tick path')).not.toBeNull();
    expect(gone.querySelector('.call-tick')).toBeNull();
    expect(fine.querySelector('.call-tick')).toBeNull();
  });
  it('a call on a man a team still holds shows that team and "Prospect"; only a man who is gone says "Not in the league"', async () => {
    const { json, scout } = withCalls();
    const j = JSON.parse(json) as { talk: { calls: unknown[] } };
    const held = open(json).handler.state()!.prospects!.find((p) => p.club !== null)! as { id: string; name: string; club: string };
    j.talk.calls.push({ scout, prospect: held.id, name: held.name, feeling: 'fine', date: '2029-03-01', pick: { year: 2029, round: 2, overall: 40, team: held.club } });
    const rg = open(JSON.stringify(j));
    const root = await page(staffPage, rg.app);
    await click(r$(row(root, scout), 'button.call-open'));
    const first = all(root, `tr.staff-calls[data-calls="${scout}"] .call`)[0]!;
    expect(text(r$(first, '.call-man'))).toContain(held.name);
    expect(text(r$(first, '.call-now'))).toBe(`${held.club}Prospect`);
    expect(r$(first, '.call-now .chip')).not.toBeNull();
  });
  it('says nothing else: no sentence, no score for the scout, no gem or bust word, no club', async () => {
    const { json, scout } = withCalls();
    const rg = open(json);
    const root = await page(staffPage, rg.app);
    await click(r$(row(root, scout), 'button.call-open'));
    const calls = r$(root, 'tr.staff-calls');
    expect(all(calls, 'p')).toHaveLength(0);
    expect(text(calls)).not.toMatch(/\bclubs?\b|\bgems?\b|\bbust\b|score|grade|rating|record/i);
    expect(all(calls, '.call-open, [data-act], title')).toHaveLength(0);
  });
});
