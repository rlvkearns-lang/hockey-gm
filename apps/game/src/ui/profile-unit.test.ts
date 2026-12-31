import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { linesView, playerView } from '../views-club';
import type { App } from './app';
import { barWidth, playerPage } from './player';

const fresh = () => newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);

it('matches Lineup for both teams, including pairs and special teams, without editing the league', () => {
  const st = fresh();
  const before = JSON.stringify(st);
  for (const team of ['VAN', 'MTL']) {
    const { groups, goalie } = linesView(st, team);
    for (const group of groups.slice(0, 2)) {
      const unit = group.units[0]!;
      const id = unit.slots[1]!.playing;
      const profile = playerView(st, id);
      const assignments = groups.slice(2).flatMap(g => g.units
        .filter(u => u.slots.some(slot => slot.playing === id)).map(u => u.label));
      expect(profile.deployment?.label).toBe([unit.label, ...assignments].join(' / '));
      expect(profile.deployment?.members.map(m => [m.role, m.id]))
        .toEqual(unit.slots.map(s => [s.label, s.playing]));
    }
    const starter = playerView(st, goalie.starter);
    expect(starter.deployment?.members.find(m => m.id === goalie.starter)?.role).toBe('Starter');
    expect(starter.deployment?.members.find(m => m.id === goalie.backup)?.role).toBe('Backup');
  }
  expect(JSON.stringify(st)).toBe(before);
});

it('links linemates, highlights the current player and keeps Trade separate from view selection', async () => {
  const st = fresh();
  const id = linesView(st).groups[0]!.units[0]!.slots[1]!.playing;
  const view = playerView(st, id);
  const app = { client: { get: async () => view }, summary: { trade: { open: true } } } as unknown as App;
  const root = document.createElement('div');
  await playerPage(app, root, [id]);
  expect(root.querySelector('.pl-mate strong')?.textContent).toBe(view.name);
  expect([...root.querySelectorAll('.pl-mate a')].map(a => a.getAttribute('href')))
    .toEqual(view.deployment!.members.filter(m => m.id !== id).map(m => '#/player/' + m.id));
  const dev = [...root.querySelectorAll<HTMLButtonElement>('.profile-nav button')].find(b => b.textContent === 'Development')!;
  dev.click();
  expect(dev.getAttribute('aria-pressed')).toBe('true');
  expect(root.querySelector('.pl-development')!.closest('[hidden]')).toBeNull();
  expect(root.querySelector('.trade-man')!.hasAttribute('aria-pressed')).toBe(false);
});

it('shows blocked shots immediately after hits for the phase shown on Overview', async () => {
  const st = fresh();
  const id = linesView(st).groups[0]!.units[0]!.slots[1]!.playing;
  const line = {
    club: 'VAN', gp: 1, g: 0, a: 0, pm: 0, pim: 0, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0,
    s: 0, hits: 3, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 900, toiPp: 0, toiSh: 0,
  };
  st.stats.regular.skaters[id] = line;
  const app = { client: { get: async () => playerView(st, id) }, summary: null } as unknown as App;
  const strip = async () => {
    const root = document.createElement('div');
    await playerPage(app, root, [id]);
    const cells = [...root.querySelectorAll('.skater-strip > div')].map(d =>
      [d.querySelector('span')?.textContent, d.querySelector('b')?.textContent]);
    const at = cells.findIndex(([name]) => name === 'HIT');
    return cells.slice(at, at + 2);
  };
  expect(await strip()).toEqual([['HIT', '3'], ['BLK', '0']]);
  st.stats.playoffs.skaters[id] = { ...line, hits: 1, blk: 4 };
  expect(await strip()).toEqual([['HIT', '1'], ['BLK', '4']]);
});

it('extends the overview bar only where the player view supplies a potential', async () => {
  const st = fresh();
  const id = linesView(st).groups[0]!.units[0]!.slots[1]!.playing;
  const view = playerView(st, id);
  const skills = view.ratings.flatMap(g => g.items).sort((a, b) => b.value - a.value);
  for (const skill of skills) skill.potential = null;
  skills[0]!.potential = 99;
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [id]);
  const bars = [...root.querySelectorAll<HTMLElement>('.skill-line .rb')];
  expect(bars).toHaveLength(7);
  expect(bars.map(b => b.style.getPropertyValue('--shown-pot'))).toEqual(['100%', '', '', '', '', '', '']);
  expect(bars[0]!.querySelector<HTMLElement>('.rb-fill')!.style.width).toBe(barWidth(skills[0]!.value));
});

it('shares a month only within that month and keeps full dates and box links for the latest five games', async () => {
  const st = fresh();
  const id = linesView(st).groups[0]!.units[0]!.slots[1]!.playing;
  const view = playerView(st, id);
  const draw = async (dates: string[]) => {
    view.log = dates.map(date => ({
      date, id: 'game/' + date, label: null, opp: 'MTL', home: true, result: 'W 2-1 OT', outcome: 'W',
      g: 1, a: 1, plusMinus: 1, shots: 3, pim: 0, fights: 0, hits: 2, blocks: 1, toi: 900,
      sa: 0, sv: 0, ga: 0, decision: null,
    }));
    const root = document.createElement('div');
    await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [id]);
    return root;
  };
  const games = ['2026-12-31', '2027-01-02', '2027-01-05', '2027-01-07', '2027-01-09'];
  const mixed = await draw(games);
  expect(mixed.querySelector('.recent-line.labels span')?.textContent).toBe('Date');
  expect([...mixed.querySelectorAll('.recent-line time')].map(t => t.textContent))
    .toEqual(['Jan 9', 'Jan 7', 'Jan 5', 'Jan 2', 'Dec 31']);
  const single = await draw([...games, '2027-01-11']);
  expect(single.querySelector('.recent-line.labels span')?.textContent).toBe('Jan');
  expect(single.querySelectorAll('a.recent-line')).toHaveLength(5);
  const row = single.querySelector('a.recent-line')!;
  expect(row.getAttribute('href')).toBe('#/game/game%2F2027-01-11');
  expect(row.querySelector('time')?.textContent).toBe('11');
  expect(row.querySelector('time')?.getAttribute('datetime')).toBe('2027-01-11');
  expect(row.querySelector('time')?.getAttribute('aria-label')).toContain('January 11, 2027');
  expect(row.lastElementChild?.textContent).toBe('2');
});

it('shows the exact Lineup role without a prefix and opens each skill group before a growth step', async () => {
  const st = fresh();
  const lines = linesView(st);
  const id = lines.groups[0]!.units[0]!.slots[1]!.playing;
  const view = playerView(st, id);
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [id]);
  expect(root.querySelector('.pl-banner .pl-type')?.textContent).toBe(lines.skaters.find(p => p.id === id)!.style);
  expect(root.querySelector('.dev-recent')).toBeNull();
  const categories = [...root.querySelectorAll('.dev-skills details')];
  expect(categories).toHaveLength(view.ratings.length);
  for (const [index, group] of view.ratings.entries()) {
    const category = categories[index]!;
    const summary = category.querySelector('summary')!;
    expect(summary.querySelector('b')?.textContent).toBe(String(group.average));
    expect(summary.querySelector<HTMLElement>('.dev-track')?.style.getPropertyValue('--rating')).toBe(barWidth(group.average));
    summary.click();
    expect(category.hasAttribute('open')).toBe(true);
    expect([...category.querySelectorAll(':scope > .dev-rating b')].map(b => Number(b.textContent))).toEqual(group.items.map(i => i.value));
  }
});

it('plots only recorded changes around zero and only shows supplied growth room', async () => {
  const st = fresh();
  const id = linesView(st).goalie.starter;
  const view = playerView(st, id);
  const skills = view.ratings.flatMap(g => g.items);
  for (const skill of skills) skill.potential = null;
  Object.assign(skills[0]!, { value: 86, was: 84, potential: 91 });
  Object.assign(skills[1]!, { value: 83, was: 84 });
  Object.assign(skills[2]!, { value: 84, was: 84 });
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [id]);
  expect(root.querySelector('.pl-type')).toBeNull();
  expect([...root.querySelectorAll('.dev-skills summary b')]).toHaveLength(view.ratings.length);
  expect([...root.querySelectorAll('.pl-change b')].map(b => b.textContent)).toEqual(['+2', '−1']);
  expect(root.querySelector<HTMLElement>('.dev-axis .up')?.style.width).toBe('50%');
  expect(root.querySelector<HTMLElement>('.dev-axis .down')?.style.width).toBe('25%');
  expect(root.querySelectorAll('.dev-outlook .dev-track')).toHaveLength(1);
  expect(root.querySelector<HTMLElement>('.dev-outlook .dev-track')?.style.getPropertyValue('--potential')).toBe(barWidth(91));
});
