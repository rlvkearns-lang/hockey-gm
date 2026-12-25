import { beforeAll, expect, it } from 'vitest';
import type { PlayoffsView } from '../protocol';
import { clubTag } from './dom';
import { offseasonPage } from './offseason';
import { playoffsPage } from './playoffs';
import { open, page, saves } from './test-rig';

let mid = '', closed = '';
beforeAll(() => {
  const s = saves();
  mid = s.midSeason;
  closed = s.closed;
}, 240_000);

it('opens the team’s conference and keeps every matchup reachable through the other tab', async () => {
  const { app } = open(mid);
  app.summary = await app.client.get({ kind: 'summary' });
  const v = await app.client.get({ kind: 'playoffs' });
  const root = await page(playoffsPage, app);
  const own = clubTag(app.summary!.userClub)!.conference;
  expect(root.querySelector('.season-tabs [aria-current]')?.textContent).toBe(own);
  const other = root.querySelector<HTMLAnchorElement>('.season-tabs a:not([aria-current])')!;
  const first = root.querySelectorAll('.po-picture .series').length;
  const next = await page(playoffsPage, app, other.hash.split('/').slice(2));
  expect(next.querySelector('.season-tabs [aria-current]')?.textContent).toBe(other.textContent);
  expect(first).toBeGreaterThan(0);
  expect(first + next.querySelectorAll('.po-picture .series').length).toBe(v.series.length);
});

it('both brackets lead to the final and each series links back to its conference', async () => {
  const { app } = open(closed);
  app.summary = await app.client.get({ kind: 'summary' });
  const v: PlayoffsView = await app.client.get({ kind: 'playoffs' });
  const final = v.series.find(s => s.round === v.rounds)!;
  for (const name of new Set(v.series.map(s => s.conference))) {
    if (name === null) continue;
    const root = await page(playoffsPage, app, ['conference', name]);
    expect(root.querySelector('.po-final a.series')?.getAttribute('href')).toBe('#/playoffs/' + final.id);
    const ids = v.series.filter(s => s.conference === name).map(s => s.id);
    const links = [...root.querySelectorAll<HTMLAnchorElement>('.bracket a.series')];
    expect(links.map(a => a.hash.split('/')[2]).sort()).toEqual(ids.sort());
    const detail = await page(playoffsPage, app, [ids[0]!]);
    expect(detail.querySelector('.back a')?.getAttribute('href')).toBe('#/playoffs/conference/' + name);
  }
});

it('keeps the summer action on the awards view and falls back to the team on an unknown tab', async () => {
  const { app } = open(closed);
  app.summary = await app.client.get({ kind: 'summary' });
  const awards = await page(offseasonPage, app, ['awards']);
  expect(awards.querySelector('.season-tabs [aria-current]')?.textContent).toBe('Awards');
  expect(awards.querySelector('.os-team')?.hasAttribute('hidden')).toBe(true);
  expect(awards.querySelector('.os-start')?.getAttribute('href')).toBe('#/lottery');
  const fallback = await page(offseasonPage, app, ['other']);
  expect(fallback.querySelector('.os-team')?.hasAttribute('hidden')).toBe(false);
});
