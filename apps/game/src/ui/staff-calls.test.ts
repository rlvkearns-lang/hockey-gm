import { afterEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type Call, type LeagueFile, type LeagueState } from '@hockey/league';
import { staffPageView } from '../views-staff';
import type { App } from './app';
import { forgetStaffForm, staffPage } from './staff';

const fresh = () => newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7, { growth: true, talk: true });
const letter = (st: LeagueState, p: { id: string; name: string }): Call => ({
  scout: st.scouts![0]!.id, prospect: p.id, name: p.name, feeling: 'for',
  date: '2024-11-09', said: 'He read the backdoor pass twice.',
  pick: { year: 2025, round: 2, overall: 41, team: 'TOR' },
});

async function rows(st: LeagueState, ...calls: Call[]) {
  st.talk!.calls = calls;
  const view = staffPageView(st);
  const root = document.createElement('div');
  await staffPage({ summary: null, client: { get: async () => view } } as unknown as App, root);
  root.querySelector<HTMLButtonElement>('.call-open')!.click();
  return [...root.querySelectorAll<HTMLElement>('.staff-calls .call')];
}
afterEach(forgetStaffForm);

describe('Staff draft letters', () => {
  it('dates the saved words separately from the pick and links the goalie with his wins', async () => {
    const st = fresh();
    const goalie = st.clubs[0]!.players.find(p => p.position === 'G')!;
    st.careers = { [goalie.id]: { r: [[2025, 'TOR', 28, 15, 10, 3, 0, 0, 0, 0]], p: [] } };
    const call = letter(st, goalie);
    const row = (await rows(st, call))[0]!;
    expect(row.querySelector('.call-date')?.getAttribute('datetime')).toBe(call.date);
    expect(row.querySelector('.call-date')?.textContent).toContain('Nov 9, 2024');
    expect(row.querySelector('.call-pick')?.textContent).toBe('2025 R2 #41 TOR');
    expect(row.querySelector('.call-said')?.textContent).toBe(call.said);
    expect(row.querySelector('.call-now')?.textContent).toContain('28 GP, 15 W,');
    expect(row.querySelector('.call-man > a.plink')?.getAttribute('href')).toBe('#/player/' + encodeURIComponent(goalie.id));
  });

  it('links a held prospect by ID and leaves an unavailable namesake as plain text', async () => {
    const st = fresh();
    const held = st.prospects!.find(p => p.club !== null)!;
    const call = letter(st, held);
    const cards = await rows(st, { ...call, prospect: 'gone', date: '' }, call);
    expect(cards[0]!.querySelector('.call-man > a.plink')?.getAttribute('href')).toBe('#/prospect/' + encodeURIComponent(held.id));
    expect(cards[0]!.querySelector('.call-now')?.textContent).toContain('Prospect');
    expect(cards[1]!.querySelector('.call-man')?.textContent).toContain(held.name);
    expect(cards[1]!.querySelector('.call-now')?.textContent).toBe('Not in the league');
    expect(cards[1]!.querySelector('a, .call-date')).toBeNull();
    expect(cards[1]!.querySelector('.call-said')?.textContent).toBe(call.said);
  });

  it('preserves older calls without saved words', async () => {
    const st = fresh();
    const call = letter(st, st.clubs[0]!.players[0]!);
    delete call.said;
    const row = (await rows(st, call))[0]!;
    expect(row.querySelector('.call-pick')?.textContent).toBe('2025 R2 #41 TOR');
    expect(row.querySelector('.call-said, .call-date, a')).toBeNull();
  });

  it('recognizes player pages for alumni and unsigned free agents', async () => {
    const st = fresh();
    const player = { ...st.clubs[0]!.players[0]!, id: 'free/1' };
    st.freeAgents = [{ player, from: null, day: 1, ask: { years: 1, capHit: 1_000_000 } }];
    st.alumni = { retired: { name: 'Former Goalie', position: 'G', nhlId: 0, club: 'TOR', last: '2025-26' } };
    const cards = await rows(st, letter(st, player), letter(st, { id: 'retired', name: 'Former Goalie' }));
    expect(cards.map(c => c.querySelector('.call-man > a.plink')?.getAttribute('href')))
      .toEqual(['#/player/retired', '#/player/free%2F1']);
  });
});
