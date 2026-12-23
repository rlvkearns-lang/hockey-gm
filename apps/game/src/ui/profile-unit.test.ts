import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { linesView, playerView } from '../views-club';
import type { App } from './app';
import { playerPage } from './player';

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
