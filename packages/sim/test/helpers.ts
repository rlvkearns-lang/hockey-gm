import { generateTeam, GOALIE_ATTRS } from '@hockey/engine';
import type { SimTeam } from '../src/types';

/** A generated club of `overall` (the engine's generateTeam: 12 forwards, 6 defencemen, 2 goalies). */
export function averageTeam(seed: number, name: string, abbr: string, overall = 70): SimTeam {
  return generateTeam(seed, name, abbr, overall);
}

/**
 * A copy of `team` with one rating of one player set to `value`. A goalie rating name (GOALIE_ATTRS) on a goalie sets his
 * goalie rating (puckHandling and poise are names in both lists); anything else sets his skater rating.
 */
export function withAttr(team: SimTeam, playerId: string, attr: string, value: number): SimTeam {
  return {
    ...team,
    players: team.players.map((p) => {
      if (p.id !== playerId) return p;
      if (p.goalie !== null && (GOALIE_ATTRS as readonly string[]).includes(attr)) return { ...p, goalie: { ...p.goalie, [attr]: value } };
      return { ...p, attrs: { ...p.attrs, [attr]: value } };
    }),
  };
}

/** A copy of `team` under the code `abbr`: the same players with ids prefixed by `abbr` (an equal opponent). */
export function renamed(team: SimTeam, abbr: string): SimTeam {
  const id = (x: string) => `${abbr}:${x}`;
  return {
    ...team,
    id: abbr.toLowerCase(),
    abbr,
    players: team.players.map((p) => ({ ...p, id: id(p.id) })),
    lines: {
      forwards: team.lines.forwards.map((l) => l.map(id) as [string, string, string]),
      defence: team.lines.defence.map((l) => l.map(id) as [string, string]),
      goalie: id(team.lines.goalie),
    },
    scratches: team.scratches?.map(id),
  };
}

/** A copy of `team` with every skater rating and every goalie rating raised by `points` (badges and habits unchanged). */
export function plusAll(team: SimTeam, points: number): SimTeam {
  const add = <T extends Record<string, number>>(r: T): T => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v + points])) as T;
  return { ...team, players: team.players.map((p) => ({ ...p, attrs: add(p.attrs), goalie: p.goalie === null ? null : add(p.goalie) })) };
}
