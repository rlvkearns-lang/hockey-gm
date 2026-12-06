/**
 * Older seasons as a lower-weight prior (Task 11, ruling T6.6): a man whose two recent seasons hold few games leans on
 * the two seasons before them; a man with a full recent sample does not move.
 *
 * Fixture: 80 forward regulars of quality q = 0.6..1.6 (every per-60 rate scales with q, ice time 12 + 6q minutes a
 * game), 82 games last season and 28 this season. The veteran: 7 games this season at q 1.5 (his level), none last
 * season, and two 80-game seasons before at q 1.5 (near the group's top). His twin has those two strong seasons as his
 * recent ones. (A recent stretch under his level still counts: at q 1.0 for the 7 games he reads 82 against the twin's
 * 85, this season's 7 games at 1.5 times being an eighth of his weighted sample.) Results at the time of writing:
 * veteran 84, twin 84, without the older seasons 67; the 152-game man 71 with and without.
 */
import { describe, expect, it } from 'vitest';
import { STYLES, type PlayerDef, type Style } from '@hockey/engine';
import type { GoalieSeason, SkaterSeason } from '../src/load';
import { withOlder, type Two } from '../src/rates';
import { rateSkaters, type SkaterIn } from '../src/skater-ratings';
import { leagueSavePct, rateGoalie, withOlderGoalie, type GoalieIn } from '../src/goalie-ratings';
import { overall } from '../src/overall';

function season(gp: number, q: number): SkaterSeason {
  const min = gp * (12 + 6 * q);
  // Unrounded counts: a short stretch reads exactly at its rates (rounding seven games' counts moves a man several points
  // in this tightly spaced group).
  const per = (r: number) => (r * q * min) / 60;
  return {
    gp, toi: min * 60, evToi: min * 48, ppToi: gp * 60 * 2 * q, shToi: gp * 60 * q,
    goals: per(0.9), assists: per(1.3), primaryAssists: per(0.8), points: per(0.9) + per(1.3), ppGoals: per(0.2), ppPoints: per(0.5),
    shots: per(7), attempts: per(13), missed: per(4),
    goalsSlap: per(0.05), shotsSlap: per(0.6), goalsWrist: per(0.7), shotsWrist: per(5.5), goalsTip: per(0.15), shotsTip: per(0.9),
    hits: per(4), blocks: per(1.5), giveaways: min / 60, takeaways: per(1),
    faceoffs: per(10), faceoffsWon: per(10) * (0.4 + 0.1 * q),
    minors: min / 60 / 2, majors: 0, pim: min / 60, drawn: per(0.7),
    teams: ['AAA'],
  };
}

const man = (nhlId: number, two: Two): SkaterIn => ({ nhlId, two, heightCm: 185, weightKg: 88, age: 28, clubGames: 28, position: 'C' });
const regulars = Array.from({ length: 80 }, (_, i) => {
  const q = 0.6 + i / 79;
  return man(8_000_000 + i, { cur: season(28, q), prev: season(82, q) });
});

function overallOf(out: ReturnType<typeof rateSkaters>[number]): number {
  const def = { position: 'C', type: STYLES[out.style.primary as Style].typeKey, style: out.style, attrs: out.attrs, tendencies: out.tendencies, goalie: null } as unknown as PlayerDef;
  return overall(def);
}

/** Overalls of `extra` rated in the fixture group. */
const rate = (extra: SkaterIn[]): number[] => rateSkaters([...regulars, ...extra], 'F').slice(regulars.length).map(overallOf);

describe('older seasons as a prior', () => {
  const strong = [season(80, 1.5), season(80, 1.5)];
  it('rates a veteran with 7 recent games and two strong older seasons near his older-season level', () => {
    const recent: Two = { cur: season(7, 1.5), prev: undefined };
    // One NHL id for the three, so the build ratings' seeded noise is the same.
    const [vet, twin, without] = rate([
      man(1, withOlder(recent, strong)),
      man(1, { cur: undefined, prev: strong[0] }),
      man(1, recent),
    ]);
    expect(Math.abs(vet! - twin!), `veteran ${vet}, twin ${twin}`).toBeLessThanOrEqual(2);
    // Without the older seasons he reads far lower: the test tells the two apart.
    expect(twin! - without!).toBeGreaterThanOrEqual(8);
  });

  it('moves a man with 152 recent games (70 + 82) by at most 1 overall, even with very different older seasons', () => {
    const recent: Two = { cur: season(70, 1.0), prev: season(82, 1.0) };
    for (const older of [[season(82, 1.6), season(82, 1.6)], [season(82, 0.6), season(82, 0.6)]]) {
      const [a, b] = rate([man(1, withOlder(recent, older))]).concat(rate([man(1, recent)]));
      expect(Math.abs(a! - b!)).toBeLessThanOrEqual(1);
    }
  });

  it('counts the season before last for more than the one before it', () => {
    const t = withOlder({ cur: season(5, 1), prev: undefined }, [season(80, 1), season(80, 1)]);
    expect(t.older!.length).toBe(2);
    expect(t.older![0]!.w).toBeGreaterThan(t.older![1]!.w);
    expect(t.older![1]!.w).toBeGreaterThan(0);
  });
});

describe("a goalie's older seasons", () => {
  const g = (gp: number, sv: number): GoalieSeason => ({ gp, shotsAgainst: gp * 28, saves: gp * 28 * sv, toi: gp * 3600, teams: ['AAA'] });
  const field: GoalieIn[] = Array.from({ length: 60 }, (_, i) => ({ nhlId: 9_000_000 + i, cur: g(15, 0.895 + i * 0.0003), prev: g(50, 0.895 + i * 0.0003) }));
  const baseOf = (x: GoalieIn, all: GoalieIn[]) => rateGoalie(x, leagueSavePct(all)).base;
  it('leans a goalie with a thin recent sample on his older seasons', () => {
    const recent: GoalieIn = { nhlId: 1, cur: g(8, 0.87), prev: undefined };
    const vet = withOlderGoalie(recent, [g(60, 0.92), g(60, 0.92)]);
    const twin: GoalieIn = { nhlId: 2, cur: undefined, prev: g(60, 0.92) };
    const all = [...field, vet, twin, recent];
    expect(Math.abs(baseOf(vet, all) - baseOf(twin, all))).toBeLessThanOrEqual(3);
    expect(baseOf(twin, all) - baseOf(recent, all)).toBeGreaterThanOrEqual(5);
  });
  it('barely moves a goalie with a full recent sample (150 games)', () => {
    const recent: GoalieIn = { nhlId: 1, cur: g(70, 0.905), prev: g(80, 0.905) };
    const moved = withOlderGoalie(recent, [g(70, 0.93), g(70, 0.93)]);
    expect(Math.abs(baseOf(moved, [...field, moved]) - baseOf(recent, [...field, recent]))).toBeLessThanOrEqual(1);
  });
});
