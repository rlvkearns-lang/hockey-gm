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
