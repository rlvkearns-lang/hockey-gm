/**
 * What the Tactics page says each choice does is what the stats sim does: for every choice with an effect, 1,000 games
 * with it against the same 1,000 games with the default move each team stat its text names in the claimed direction;
 * every choice the page marks "no effect yet" gives identical results. Real clubs, coach line-ups; no particular player's
 * numbers are read.
 */
import { describe, expect, it } from 'vitest';
import { coachSetup, newLeague, type LeagueFile } from '@hockey/league';
import { simulateQuick, type SimResult, type SimTeam } from '@hockey/sim';
import leagueJson from '@hockey/data/league.json';
import type { TacticStat } from './protocol';
import { TACTIC_CHOICES } from './views-club';

const st = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 1);
const clubs = st.clubs.slice(0, 8);
const isD = new Set(st.clubs.flatMap((c) => c.players.filter((p) => p.position === 'LD' || p.position === 'RD').map((p) => p.id)));

function games(n: number, tactics: Partial<SimTeam['tactics']>): SimResult[] {
  const out: SimResult[] = [];
  for (let i = 0; i < n; i++) {
    const a = clubs[i % clubs.length]!, b = clubs[(i + 1 + (i >> 3) % (clubs.length - 1)) % clubs.length]!;
    const home = coachSetup(a, { backToBack: false, gameSeed: i });
    out.push(simulateQuick({ home: { ...home, tactics: { ...home.tactics, ...tactics } }, away: coachSetup(b, { backToBack: false, gameSeed: i + 7 }), seed: 5000 + i, kind: 'regular' }));
  }
  return out;
}

/** The home club's stat, a game on average. */
function mean(rs: SimResult[], stat: TacticStat): number {
  let s = 0;
  for (const r of rs) {
    const t = r.team.home;
    s += stat === 'hits' ? t.hits : stat === 'takeaways' ? t.takeaways : stat === 'blocks' ? t.blocks : stat === 'pim' ? t.pim
      : stat === 'shotsFor' ? t.shots : stat === 'shotsAgainst' ? r.team.away.shots : stat === 'goalsFor' ? r.score.home : stat === 'goalsAgainst' ? r.score.away
        : r.skaters.filter((x) => x.side === 'home' && isD.has(x.id) === (stat === 'defenceShots')).reduce((a, x) => a + x.shots, 0);
  }
  return s / rs.length;
}

describe('the Tactics page tells the truth', () => {
  const base = games(1000, {});
  for (const c of TACTIC_CHOICES) {
    for (const o of c.options) {
      if (o.value === c.default) continue;
      if (o.active) {
        it(`${c.key} ${o.value}: ${o.claims.map((x) => `${x.stat} ${x.dir}`).join(', ')}`, () => {
          expect(o.claims.length).toBeGreaterThan(0);
          const rs = games(1000, { [c.key]: o.value });
          for (const claim of o.claims) {
            const d = mean(rs, claim.stat) - mean(base, claim.stat);
            expect(claim.dir === 'up' ? d : -d, `${claim.stat}: ${d}`).toBeGreaterThan(0);
          }
        }, 60_000);
      } else {
        it(`${c.key} ${o.value}: no effect yet, identical games`, () => {
          expect(o.claims).toEqual([]);
          expect(games(40, { [c.key]: o.value })).toEqual(base.slice(0, 40));
        });
      }
    }
  }
  it('shift length: no effect yet, identical games', () => {
    expect(games(40, { shiftSeconds: { forwards: 30, defence: 90 } })).toEqual(base.slice(0, 40));
  });
});
