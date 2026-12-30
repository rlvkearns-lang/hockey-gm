/** The Calendar's key dates: the marked cells, the phone rows, and the "Key dates" block. jsdom, the real worker. */
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '../format';
import type { ClubScheduleView, KeyDate, Summary } from '../protocol';
import { schedulePage } from './schedule';
import { flush, open, saves } from './test-rig';

let json: { mid: string; closed: string };
beforeAll(() => { const s = saves(); json = { mid: s.midSeason, closed: s.closed }; });

/** A fake app on a save, with today's date in its summary; `tweak` may change the schedule view the page is given. */
function setup(save: string, tweak?: (v: ClubScheduleView, today: string) => ClubScheduleView) {
  const o = open(save);
  const summary = o.call<Summary>({ type: 'get', view: { kind: 'summary' } });
  const app = o.app as unknown as { summary: Summary; client: { get: (v: { kind: string }) => Promise<unknown> } };
  app.summary = summary;
  if (tweak !== undefined) {
    const real = app.client.get;
    app.client.get = async (view) => { const r = await real(view); return view.kind === 'clubSchedule' ? tweak(r as ClubScheduleView, summary.date) : r; };
  }
  const view = o.call<ClubScheduleView>({ type: 'get', view: { kind: 'clubSchedule' } });
  return { o, app: o.app, view, today: summary.date };
}
async function show(app: ReturnType<typeof setup>['app'], arg?: string): Promise<HTMLElement> {
  document.body.replaceChildren();
  const root = document.createElement('div');
  document.body.append(root);
  await schedulePage(app, root, arg === undefined ? [] : [arg]);
  await flush();
  return root;
}
const key = (v: ClubScheduleView, kind: string): KeyDate => v.keyDates.find((k) => k.kind === kind)!;

describe('key dates on the Calendar: the month grid', () => {
  it('a key date\'s cell has key and key-<kind>, its label in bold, and a past one is marked done', async () => {
    const { app, view } = setup(json.mid);
    const opener = key(view, 'opener'), deadline = key(view, 'deadline');
    let root = await show(app, opener.date!.slice(0, 7));
    let cell = root.querySelector<HTMLElement>(`.cell[data-date="${opener.date}"]`)!;
    expect(cell.classList.contains('key')).toBe(true);
    expect(cell.classList.contains('key-opener')).toBe(true);
    expect(cell.classList.contains('key-done')).toBe(true);
    expect(cell.querySelector('.kd')!.textContent).toBe('Season opener');
    root = await show(app, deadline.date!.slice(0, 7));
    cell = root.querySelector<HTMLElement>(`.cell[data-date="${deadline.date}"]`)!;
    expect(cell.className).toMatch(/\bkey\b.*\bkey-deadline\b/);
    expect(cell.classList.contains('key-done')).toBe(false);
    expect(cell.querySelector('.kd')!.textContent).toBe('Trade deadline');
    expect(root.querySelectorAll('.cell.key').length).toBe(view.keyDates.filter((k) => k.date !== null && k.date.slice(0, 7) === deadline.date!.slice(0, 7)).length);
  });

  it('a game on the same day still shows with the key label', async () => {
    const { app, view } = setup(json.mid);
    const dated = view.keyDates.filter((k) => k.date !== null);
    const withGame = dated.find((k) => view.games.some((g) => g.date === k.date));
    expect(withGame, 'a key date falls on a game day of the team').toBeDefined();
    const root = await show(app, withGame!.date!.slice(0, 7));
    const cell = root.querySelector<HTMLElement>(`.cell[data-date="${withGame!.date}"]`)!;
    expect(cell.querySelector('.game')).not.toBeNull();
    expect(cell.querySelector('.kd')!.textContent).toBe(withGame!.label);
  });

  it('a key date after today stays pickable, and selecting it keeps the mark', async () => {
    const { app, today } = setup(json.mid, (v, t) => ({ ...v, keyDates: v.keyDates.map((k) => (k.kind === 'deadline' ? { ...k, date: addDays(t, 3), done: false } : k)) }));
    const date = addDays(today, 3);
    const root = await show(app, date.slice(0, 7));
    const cell = root.querySelector<HTMLElement>(`.cell[data-date="${date}"]`)!;
    expect(cell.classList.contains('pickable') && cell.classList.contains('key')).toBe(true);
    cell.querySelector<HTMLButtonElement>('button.n')!.click();
    const now = root.querySelector<HTMLElement>(`.cell[data-date="${date}"]`)!;
    expect(now.classList.contains('sel') && now.classList.contains('key-deadline')).toBe(true);
  });
});

describe('key dates on the Calendar: the phone list', () => {
  it('a key date with no game of the team gets its own row, in date order with the games; one on a game day adds its label to that row', async () => {
    const { app, view } = setup(json.mid);
    const games = new Set(view.games.map((g) => g.date));
    const empty = view.keyDates.find((k) => k.date !== null && !games.has(k.date));
    expect(empty, 'a key date with no game of the team').toBeDefined();
    const root = await show(app, empty!.date!.slice(0, 7));
    const row = root.querySelector<HTMLElement>(`.cal-list li[data-date="${empty!.date}"]`)!;
    expect(row.classList.contains('key')).toBe(true);
    expect(row.textContent).toContain(empty!.label);
    expect(row.querySelector('.kd-sq')).not.toBeNull();
    const dates = [...root.querySelectorAll<HTMLElement>('.cal-list li')].map((li) => li.dataset.date!);
    expect(dates).toEqual([...dates].sort());
    const withGame = view.keyDates.find((k) => k.date !== null && games.has(k.date))!;
    const r2 = await show(app, withGame.date!.slice(0, 7));
    const li = r2.querySelector<HTMLElement>(`.cal-list li[data-date="${withGame.date}"]`)!;
    expect(li.querySelector('.opp')).not.toBeNull();
    expect(li.querySelector('.kd')!.textContent).toBe(withGame.label);
    expect(r2.querySelectorAll(`.cal-list li[data-date="${withGame.date}"]`).length).toBe(1);
  });
});

describe('key dates on the Calendar: the Key dates block', () => {
  it('lists every entry in order, the days left on the next one not done only, a link to the month on dated ones', async () => {
    const { app, view, today } = setup(json.mid);
    const root = await show(app);
    const side = root.querySelector('aside.cal-side')!;
    expect(side.querySelector('.kd-panel h2')!.textContent).toBe('Key dates');
    const lis = [...side.querySelectorAll<HTMLElement>('.kd-list li')];
    expect(lis.map((li) => li.querySelector('.kd-name')!.textContent)).toEqual(view.keyDates.map((k) => k.label));
    const nextAt = view.keyDates.findIndex((k) => !k.done);
    lis.forEach((li, i) => {
      const k = view.keyDates[i]!;
      expect(li.classList.contains('key-done'), k.label).toBe(k.done);
      expect(li.querySelector('.kd-sq'), k.label).not.toBeNull();
      expect(li.querySelector('.kd-date')!.textContent, k.label).toBe(k.date === null ? '' : new Date(`${k.date}T00:00:00Z`).toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }));
      const left = li.querySelector('.kd-left')!.textContent;
      if (i === nextAt && k.date !== null) expect(left).toBe(`${Math.round((Date.parse(k.date) - Date.parse(today)) / 86_400_000)} d`);
      else expect(left, k.label).toBe('');
      const a = li.querySelector('a');
      if (k.date === null) expect(a, k.label).toBeNull(); else expect(a!.getAttribute('href')).toBe(`#/schedule/${k.date.slice(0, 7)}`);
    });
    expect(key(view, 'deadline').done).toBe(false);
    expect(lis[nextAt]!.querySelector('.kd-left')!.textContent).toMatch(/^\d+ d$/);
  });

  it('the summer steps show with their dates, done as the summer passes them', async () => {
    const { app } = setup(json.closed);
    const root = await show(app);
    const lis = [...root.querySelectorAll<HTMLElement>('.kd-list li')];
    const by = (k: string) => lis.find((li) => li.dataset.kind === k)!;
    for (const k of ['lottery', 'draft', 'resign', 'freeAgency']) { expect(by(k).querySelector('.kd-date')!.textContent, k).toMatch(/^(Jun|Jul) \d+$/); expect(by(k).querySelector('a')!.getAttribute('href'), k).toMatch(/^#\/schedule\/2027-0[67]$/); }
    expect(by('opener').classList.contains('key-done')).toBe(true);
    expect(by('lottery').classList.contains('key-done')).toBe(false);
  });

  it('with no games to show, the block still shows', async () => {
    const { app } = setup(json.closed, (v) => ({ ...v, games: [] }));
    const root = await show(app);
    expect(root.querySelector('.empty')!.textContent).toBe('No games');
    expect(root.querySelectorAll('.kd-list li').length).toBeGreaterThan(5);
  });
});

it('keeps the full key dates list open when choosing a future game', async () => {
  const { app } = setup(json.mid);
  const root = await show(app);
  const allDates = () => root.querySelector<HTMLInputElement>('.kd-toggle input')!;
  expect(allDates().checked).toBe(false);
  allDates().click();
  root.querySelector<HTMLButtonElement>('.cell.pickable button.n')!.click();
  expect(allDates().checked).toBe(true);
  allDates().click();
  expect(allDates().checked).toBe(false);
});
