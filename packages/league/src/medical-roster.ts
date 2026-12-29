/** Emergency recalls belong to the season's medical book. A call-up can be on
 * the game sheet without becoming a trade asset or displacing the injured
 * player's contract, jersey or standing instructions. */
import { streamOf } from './growth';
import { injuryFor } from './injuries';
import { flatContract } from './labels';
import { drawNumber, makeRookie } from './rookies';
import { TUNING } from './tuning';
import type { ClubState, LeaguePlayer, LeagueState } from './types';
import { groupOf, minimumHit } from './value';

function shortage(st: LeagueState, club: ClubState) {
  // A voluntary scratch still occupies a roster spot. Only an actual
  // shortage among the healthy players can open an emergency place.
  const need = { F: TUNING.dress.forwards, D: TUNING.dress.defence, G: TUNING.dress.goalies };
  for (const p of club.players) {
    if (!injuryFor(st, p.id)) need[groupOf(p.position)]--;
  }
  return need;
}

/** Called only on a state with a private reserves map. Reuse the same players
 * all season, including when one of the recalls needs cover himself. */
export function prepareReserves(st: LeagueState, club: ClubState): void {
  if (!st.health || st.offseason) return;
  const need = shortage(st, club);
  let pool = st.health.reserves[club.id] ?? [];
  // A new signing or trade can claim a previous recall's number even
  // when no extra cover is needed. Keep the player and the old save intact.
  if (pool.some(p => club.players.some(q => q.number === p.number))) {
    const occupied = new Set(club.players.map(p => p.number));
    const used = new Set([...occupied, ...pool.map(p => p.number)]);
    pool = pool.map(p => {
      if (!occupied.has(p.number)) return p;
      const number = drawNumber(streamOf(st.seed, p.id, 'replacement-jersey'), p.position, used);
      used.add(number);
      return { ...p, number };
    });
    st.health.reserves[club.id] = pool;
  }
  for (const p of pool) if (!injuryFor(st, p.id)) need[groupOf(p.position)]--;
  if (need.F <= 0 && need.D <= 0 && need.G <= 0) return;
  const taken = new Set(st.clubs.flatMap(c => c.players.map(p => p.name)));
  for (const players of Object.values(st.health.reserves)) for (const p of players) taken.add(p.name);
  for (const p of st.prospects ?? []) taken.add(p.name);
  const used = new Set([...club.players, ...pool].map(p => p.number));
  const next = pool.slice();
  for (const group of ['F', 'D', 'G'] as const) {
    const positions = group === 'F' ? ['C', 'LW', 'RW'] as const : group === 'D' ? ['LD', 'RD'] as const : ['G'] as const;
    const count = (pos: string) => [...club.players, ...next].filter(p => p.position === pos && !injuryFor(st, p.id)).length;
    for (let i = 0; i < need[group]; i++) {
      const position = [...positions].sort((a, b) => count(a) - count(b))[0]!;
      const id = 'emergency-' + st.season + '-' + club.id + '-' + next.length;
      const rnd = streamOf(st.seed, id, 'emergency');
      const p = makeRookie(rnd, club.id, position, TUNING.rookies.level.mean, id, st.season, taken);
      p.number = drawNumber(rnd, position, used);
      p.contract = flatContract(st.season, 1, minimumHit(st.capLimits.upper), 'UFA');
      taken.add(p.name);
      used.add(p.number);
      next.push(p);
    }
  }
  st.health.reserves[club.id] = next;
}

export function recallsFor(st: LeagueState, club: ClubState): LeaguePlayer[] {
  const pool = st.health?.reserves[club.id];
  if (!pool?.length || st.offseason) return [];
  const need = shortage(st, club);
  return pool.filter(p => !injuryFor(st, p.id) && need[groupOf(p.position)]-- > 0);
}

/** Clear holes for the coach to fill for this game only. No false scratch,
 * stale-lock warning or permanent change to a returning player's spot. */
export function availableTeam(st: LeagueState, club: ClubState): ClubState {
  if (!st.health) return club;
  const recalls = recallsFor(st, club);
  const out = new Set(club.players.filter(p => injuryFor(st, p.id)).map(p => p.id));
  if (!out.size && !recalls.length) return club;
  const clear = (id: string) => out.has(id) ? '' : id;
  const rows = (list: string[][]) => list.map(r => r.map(clear));
  const { lines, units, locks, goalie } = club;
  const players = [...club.players.filter(p => !out.has(p.id)), ...recalls];
  // A previously legal scratch list can leave no starter after a game.
  // Dress a healthy spare for the night before putting a skater in net.
  const cover = club.scratches.length && !players.some(p => p.position === 'G' && !club.scratches.includes(p.id))
    ? players.filter(p => p.position === 'G').sort((a, b) => b.overall - a.overall)[0] : undefined;
  return {
    ...club, players,
    scratches: club.scratches.filter(id => !out.has(id) && id !== cover?.id),
    goalie: goalie && out.has(goalie) ? null : goalie,
    lines: lines && {
      forwards: lines.forwards.map(([a, b, c]) => [clear(a), clear(b), clear(c)]),
      defence: lines.defence.map(([a, b]) => [clear(a), clear(b)]), goalie: clear(lines.goalie),
    },
    units: units && { powerPlay: rows(units.powerPlay), penaltyKill: rows(units.penaltyKill), overtime: rows(units.overtime) },
    locks: locks && Object.fromEntries(Object.entries(locks).filter(([, id]) => !out.has(id))),
  };
}
