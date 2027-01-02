import { describe, expect, it } from 'vitest';
import { capNext, injuryFor, loadFromJson, makeTrade, medicalReport, newLeague, saveToJson, type LeagueState } from '../src/index';
import { newHealth, recordAbsences } from '../src/injuries';
import { closeResign, openResign } from '../src/market';
import { answer, coreOf, ownAssets } from '../src/trade-ai';
import { directionIn, fills, needsOf, playerValue } from '../src/trade-value';
import { worth } from '../src/value';
import { leagueFile, noClause, picksFile } from './helpers';

const start = noClause(newLeague(leagueFile(), 'SJS', 3, { growth: true, market: true, trades: true, picks: picksFile() }), '8478366');
const team = (s: LeagueState, id: string) => s.clubs.find(c => c.id === id)!;
function missing(st: LeagueState, ids: string[], games: number, cleared = 55): LeagueState {
  const health = newHealth();
  for (const id of ids) {
    const club = st.clubs.find(c => c.players.some(p => p.id === id))!;
    const p = club.players.find(q => q.id === id)!;
    health.latest[id] = health.cases.length;
    health.cases.push({
      id, team: club.id, name: p.name, season: st.season, game: 'fixture', day: 0,
      period: 2, elapsed: 400, kind: p.position === 'G' ? 'save' : 'hit', other: 'fixture',
      region: 'Lower body', diagnosis: 'Private diagnosis', cleared,
      missed: Array.from({ length: games }, (_, i) => String(i + 1)),
    });
  }
  return { ...st, day: 50, health };
}

describe('decisions while a player is out', () => {
  it('waits through a brief absence, then pays for goaltending depth until the starter returns', () => {
    const [starter, backup] = team(start, 'BOS').players.filter(p => p.position === 'G').sort((a,b) => b.overall - a.overall);
    const ids = [starter!.id];
    const brief = missing(start, ids, 1), out = missing(start, ids, 4);
    const back = { ...out, day: 55 };
    const request = {
      from: 'ANA', to: 'BOS', gives: [{ kind: 'player' as const, id: '8478024' }],
      gets: [{ kind: 'pick' as const, year: 2027, round: 6, original: 'BOS' }],
    };
    expect(capNext(out, 'BOS')).toBe(capNext(start, 'BOS'));
    expect(coreOf(out, 'BOS').has(backup!.id)).toBe(true);
    expect(fills(out, 'BOS', starter!)).toBe(false);
    for (const s of [brief, out, back]) {
      expect(needsOf(s, 'BOS').includes('G2')).toBe(s === out);
      expect(answer(s, 'BOS', request, { counter: false }).yes).toBe(s === out);
    }
  });

  it('prices lost production, never the private recovery date, and carries the absence to the new team', () => {
    const id = '8478366', man = team(start, 'ANA').players.find(p => p.id === id)!;
    const out = missing(start, [id], 8);
    const price = (s: LeagueState) => playerValue(s, 'SJS', man);
    expect(price(out)).toBeLessThan(price(start));
    expect(price(missing(start, [id], 8, 100))).toBe(price(out));
    expect(price({ ...out, day: 55 })).toBe(price(start));
    expect(medicalReport(out, id)).toBe('Lower body');
    const moved = makeTrade(out, { from: 'SJS', to: 'ANA', gives: [], gets: [{ kind: 'player', id }] });
    const saved = loadFromJson(saveToJson(moved));
    expect(medicalReport(saved, id)).toContain('Private diagnosis');
    expect(capNext(saved, 'SJS') - capNext(start, 'SJS')).toBe(man.contract!.capHit);
    recordAbsences(saved, team(saved, 'ANA'), 'old');
    recordAbsences(saved, team(saved, 'SJS'), 'new');
    expect(injuryFor(saved, id)!.missed.slice(8)).toEqual(['new']);
    expect(ownAssets(saved, 'ANA')).not.toContainEqual({ kind: 'player', id });
  });

  it('offers less term for a season with prolonged absences while meeting the asking price and keeping restricted rights', () => {
    const clubs = start.clubs.map(c => ({ ...c, players: c.players.map(p =>
      p.contract?.through === start.season ? { ...p, expiring: true as const } : p) }));
    const directions = Object.fromEntries(clubs.map(c => [c.id, directionIn(start, c.id)]));
    const summer = openResign({ ...start, clubs, market: { ...start.market!, directions } });
    const ids = clubs.flatMap(c => c.players.filter(p => p.expiring).map(p => p.id));
    const normal = closeResign(summer, true);
    const recovered = closeResign(missing(summer, ids, 20, 49), true);
    const signed = recovered.market!.signed;
    const before = normal.market!.signed;
    const changed = before.filter(a => signed.some(b => b.id === a.id && b.years < a.years));
    expect(changed.length).toBeGreaterThan(0);
    for (const s of changed) {
      const shorter = signed.find(b => b.id === s.id)!;
      expect(shorter.years).toBe(s.years - 1);
      expect(worth(shorter, s.years)).toBeGreaterThanOrEqual(s.capHit);
    }
    const restricted = new Set(clubs.flatMap(c => c.players.filter(p => p.expiring && p.contract?.expiry === 'RFA').map(p => p.id)));
    expect(signed.filter(s => restricted.has(s.id))).toEqual(before.filter(s => restricted.has(s.id)));
    expect(recovered.freeAgents!.filter(f => restricted.has(f.player.id))).toEqual(normal.freeAgents!.filter(f => restricted.has(f.player.id)));
  });
});
