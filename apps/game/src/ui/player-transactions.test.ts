import { expect, it } from 'vitest';
import { historyBlock } from './player';

const rossi = 8482079;
const acquisition = { date: '2025-12-12', from: 'MIN', to: 'VAN' };

it('shows the archived contract season separately from in-save signings and orders the trades newest first', () => {
  const moves = [{ date: '2027-01-05', from: 'VAN', to: 'SEA' }];
  const signings = [{ season: '2028-29', team: 'SEA', years: 2, capHit: 6600000 }];
  const panel = historyBlock({ nhlId: rossi, moves, signings })!;
  expect([...panel.querySelectorAll('h2')].map(h => h.textContent)).toEqual(['Signings', 'Trades', '2025–26 contract']);
  expect([...panel.querySelectorAll('time')].map(t => t.dateTime)).toEqual(['2027-01-05', '2025-12-12']);
  expect(panel.querySelector('section:last-child')?.textContent).toContain('$5,000,000');
  expect(panel.querySelector('section:last-child a')?.getAttribute('href')).toBe('#/club/MIN');
  expect(moves).toHaveLength(1);
  expect(signings).toHaveLength(1);
});

it('does not repeat an acquisition already recorded in a save', () => {
  const panel = historyBlock({ nhlId: rossi, moves: [acquisition] })!;
  expect(panel.querySelectorAll('time')).toHaveLength(1);
  expect([...panel.querySelectorAll('.pl-move a')].map(a => a.getAttribute('href'))).toEqual(['#/club/MIN', '#/club/VAN']);
});

it('omits a stale acquisition from a different team and never invents a signing date', () => {
  const panel = historyBlock({ nhlId: 8480043 })!;
  expect(panel.textContent).toContain('2025–26 contract');
  expect(panel.textContent).not.toMatch(/Trades|Signings/);
});

it('keeps profiles without an NHL identity or a matching record free of imported history', () => {
  expect(historyBlock({})).toBeNull();
  expect(historyBlock({ nhlId: 123 })).toBeNull();
  expect(historyBlock({ moves: [acquisition] })?.querySelector('time')?.dateTime).toBe(acquisition.date);
});
