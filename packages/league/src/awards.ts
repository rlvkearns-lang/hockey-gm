/**
 * The season's awards (the league layer, when a season closes): Art Ross, Richard, Hart, Lindsay, Norris, Vezina, Calder,
 * Selke, Lady Byng, Conn Smythe, Jennings and the Defensive Defenceman, the two All-Star teams and the All-Rookie team.
 * Pure: it reads the books, the rosters (age, position) and `careerBase` as it stands before the season is added.
 * Every weight is in `TUNING.awards`. Ties end on the lower player id.
 */
import { leagueOrder } from './standings';
import { TUNING } from './tuning';
import type { AwardKey, AwardPick, AwardYear, GoalieSums, LeagueState, SkaterSums } from './types';

const T = TUNING.awards;
type Cand<S> = { id: string; name: string; position: string; age: number; sums: S };
type Ranked<S> = Cand<S> & { score: number };

const isD = (pos: string): boolean => pos === 'LD' || pos === 'RD';
const isF = (pos: string): boolean => pos === 'C' || pos === 'LW' || pos === 'RW';
const idLess = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Best first by `score` (then the lower id). */
function rank<S>(list: Cand<S>[], score: (c: Cand<S>) => number): Ranked<S>[] {
  return list.map((c) => ({ ...c, score: score(c) })).sort((a, b) => b.score - a.score || idLess(a.id, b.id));
}
const pts = (s: SkaterSums): number => s.g + s.a;

/** The league's save rate in a book. */
function leagueSv(goalies: Record<string, GoalieSums>): number {
  let sv = 0, sa = 0;
  for (const g of Object.values(goalies)) { sv += g.sv; sa += g.sa; }
  return sa === 0 ? 0 : sv / sa;
}
/** Goals saved above the league's rate. */
const gsaa = (g: GoalieSums, lg: number): number => (g.sa === 0 ? 0 : g.sa * (g.sv / g.sa - lg));

function skaterLine(s: SkaterSums): string { return `${s.g}-${s.a}-${s.g + s.a}`; }
function goalieLine(g: GoalieSums): string { return `${g.w} W, ${g.sa === 0 ? '.000' : (g.sv / g.sa).toFixed(3).replace(/^0/, '')}`; }

/** A rookie: under `maxAge`, with `maxGames` or fewer regular-season games before the season (`careerBase` when he has an entry, else `gamesBefore`). */
export function isRookie(st: LeagueState, p: { id: string; age: number }): boolean {
  return p.age < T.calder.maxAge && (st.careerBase?.[p.id]?.[0] ?? st.gamesBefore[p.id] ?? 0) <= T.calder.maxGames;
}

export function seasonAwards(st: LeagueState): AwardYear {
  if (st.phase !== 'done' || st.playoffs === null || st.playoffs.champion === null) throw new Error('the season is not over: play the final first');
  const po = st.playoffs;
  const champion = po.champion!;
  const final = po.series.find((s) => s.round === po.rounds)!;
  const finalists = new Set([final.high, final.low]);
  const made = new Set(po.order);
  const roster = new Map<string, { name: string; position: string; age: number }>();
  for (const c of st.clubs) for (const p of c.players) roster.set(p.id, p);
  // A recall can be back in the minors by the final. Use his team and
  // appearances in this competition, even if he only played in relief.
  const who = (id: string, line: SkaterSums | GoalieSums) =>
    roster.get(id) ?? (line.gp > 0 ? st.health?.reserves[line.club]?.find(p => p.id === id) : undefined);
  const reg = st.stats.regular, ply = st.stats.playoffs;
  const lgReg = leagueSv(reg.goalies), lgPly = leagueSv(ply.goalies);

  const skaters = (book: Record<string, SkaterSums>): Cand<SkaterSums>[] => {
    const out: Cand<SkaterSums>[] = [];
    for (const [id, s] of Object.entries(book)) { const p = who(id, s); if (p !== undefined && p.position !== 'G') out.push({ id, name: p.name, position: p.position, age: p.age, sums: s }); }
    return out;
  };
  const goalies = (book: Record<string, GoalieSums>): Cand<GoalieSums>[] => {
    const out: Cand<GoalieSums>[] = [];
    for (const [id, g] of Object.entries(book)) { const p = who(id, g); if (p !== undefined && p.position === 'G') out.push({ id, name: p.name, position: p.position, age: p.age, sums: g }); }
    return out;
  };
  const S = skaters(reg.skaters);
  const G = goalies(reg.goalies).filter((g) => g.sums.gp >= T.vezina.minGames);

  const lindsayS = (c: Cand<SkaterSums>): number => (pts(c.sums) + T.lindsay.goals * c.sums.g) * (isD(c.position) ? T.lindsay.defence : 1);
  const lindsayG = (c: Cand<GoalieSums>): number => T.lindsay.gsaa * gsaa(c.sums, lgReg) + T.lindsay.wins * c.sums.w;
  const vezina = (c: Cand<GoalieSums>): number => gsaa(c.sums, lgReg) + T.vezina.wins * c.sums.w;
  const norris = (c: Cand<SkaterSums>): number => pts(c.sums) + T.norris.goals * c.sums.g + T.norris.toi * (c.sums.gp === 0 ? 0 : c.sums.toi / c.sums.gp / 60 - T.norris.base) + T.norris.pm * c.sums.pm;

  const pickS = (c: Cand<SkaterSums>, line?: string): AwardPick => ({ id: c.id, name: c.name, club: c.sums.club, position: c.position, line: line ?? skaterLine(c.sums) });
  const pickG = (c: Cand<GoalieSums>, line?: string): AwardPick => ({ id: c.id, name: c.name, club: c.sums.club, position: c.position, line: line ?? goalieLine(c.sums) });
  const top = <S2>(r: Ranked<S2>[], pick: (c: Ranked<S2>) => AwardPick, n = 1 + T.finalists): AwardPick[] => r.slice(0, n).map(pick);

  // A rookie: under `maxAge`, with `maxGames` or fewer regular-season games before the season.
  const rookie = (c: { id: string; age: number }): boolean => isRookie(st, c);

  const awards = {} as Record<AwardKey, AwardPick[]>;
  awards.artRoss = S.slice().sort((a, b) => pts(b.sums) - pts(a.sums) || b.sums.g - a.sums.g || a.sums.gp - b.sums.gp || idLess(a.id, b.id)).slice(0, 3).map((c) => pickS(c));
  awards.richard = S.slice().sort((a, b) => b.sums.g - a.sums.g || a.sums.gp - b.sums.gp || idLess(a.id, b.id)).slice(0, 3).map((c) => pickS(c));

  // The Lindsay score over skaters and goalies together; the Hart adds the playoff lean.
  type Both = Ranked<SkaterSums | GoalieSums> & { goalie: boolean };
  const both = (lean: boolean): Both[] => {
    const lin: Both[] = [
      ...S.map((c) => ({ ...c, score: lindsayS(c), goalie: false })),
      ...G.map((c) => ({ ...c, score: lindsayG(c), goalie: true })),
    ] as Both[];
    for (const c of lin) if (lean && made.has(c.sums.club)) c.score *= 1 + T.hart.lean;
    return lin.sort((a, b) => b.score - a.score || idLess(a.id, b.id));
  };
  const pickB = (c: Both): AwardPick => (c.goalie ? pickG(c as unknown as Cand<GoalieSums>) : pickS(c as unknown as Cand<SkaterSums>));
  awards.lindsay = both(false).slice(0, 1 + T.finalists).map(pickB);
  awards.hart = both(true).slice(0, 1 + T.finalists).map(pickB);

  const D = S.filter((c) => isD(c.position));
  awards.norris = top(rank(D, norris), (c) => pickS(c));
  awards.vezina = top(rank(G, vezina), (c) => pickG(c));

  // Calder: rookies; points + the Lindsay goal weight x goals, times `calder.defence` for a defenceman (no Lindsay defenceman factor); a goalie's Vezina score times `goalie`.
  const calderS = (c: Cand<SkaterSums>): number => (pts(c.sums) + T.lindsay.goals * c.sums.g) * (isD(c.position) ? T.calder.defence : 1);
  const rookS = S.filter(rookie), rookG = G.filter(rookie);
  const calder: Both[] = [
    ...rookS.map((c) => ({ ...c, score: calderS(c), goalie: false })),
    ...rookG.map((c) => ({ ...c, score: vezina(c) * T.calder.goalie, goalie: true })),
  ] as Both[];
  calder.sort((a, b) => b.score - a.score || idLess(a.id, b.id));
  awards.calder = calder.slice(0, 1 + T.finalists).map(pickB);

  const fw = S.filter((c) => isF(c.position) && c.sums.gp >= T.selke.minGames);
  const k = T.selke;
  const selke = (c: Cand<SkaterSums>): number => {
    const s = c.sums, taken = s.fow + s.fol;
    return k.takeaways * s.tk + k.blocks * s.blk + k.killMinutes * (s.toiSh / 60) + (taken === 0 ? 0 : (k.faceoffs * (100 * s.fow / taken - 50) * taken) / 1000) + k.pm * s.pm + k.points * pts(s);
  };
  awards.selke = top(rank(fw, selke), (c) => pickS(c));

  const byng = S.filter((c) => c.sums.gp >= T.byng.minGames).sort((a, b) => pts(b.sums) - pts(a.sums) || idLess(a.id, b.id)).slice(0, T.byng.top);
  awards.byng = top(rank(byng, (c) => pts(c.sums) - T.byng.pim * c.sums.pim), (c) => pickS(c));

  // Conn Smythe: the two finalists' players only; the champion's get a lean. The line is the playoff line.
  const sm = T.smythe;
  const smythe: Both[] = [
    ...skaters(ply.skaters).filter((c) => finalists.has(c.sums.club)).map((c) => ({ ...c, score: pts(c.sums) + sm.goals * c.sums.g, goalie: false })),
    ...goalies(ply.goalies).filter((c) => finalists.has(c.sums.club) && c.sums.gp > 0).map((c) => ({ ...c, score: (gsaa(c.sums, lgPly) + sm.wins * c.sums.w) * sm.goalie, goalie: true })),
  ] as Both[];
  for (const c of smythe) if (c.sums.club === champion) c.score *= sm.champion;
  smythe.sort((a, b) => b.score - a.score || idLess(a.id, b.id));
  awards.smythe = smythe.slice(0, 1 + T.finalists).map(pickB);

  // Jennings: fewest goals against (then more wins, then the id); his team's goalies with the games.
  const teams = st.clubs.map((c) => c.id).filter((id) => st.records[id] !== undefined).sort((a, b) => st.records[a]!.ga - st.records[b]!.ga || st.records[b]!.w - st.records[a]!.w || idLess(a, b));
  awards.jennings = teams.length === 0 ? [] : goalies(reg.goalies).filter((c) => c.sums.club === teams[0] && c.sums.gp >= T.vezina.minGames).sort((a, b) => b.sums.gp - a.sums.gp || idLess(a.id, b.id)).map((c) => pickG(c));

  const dd = T.defD;
  const defD = D.filter((c) => c.sums.gp >= dd.minGames);
  awards.defD = top(rank(defD, (c) => dd.blocks * c.sums.blk + dd.hits * c.sums.hits + dd.takeaways * c.sums.tk + dd.killMinutes * (c.sums.toiSh / 60) + dd.pm * c.sums.pm), (c) => pickS(c));

  // The teams: best two at each place by the position's score.
  const team = (pool: Cand<SkaterSums>[], poolG: Cand<GoalieSums>[], sc: (c: Cand<SkaterSums>) => number, scG: (c: Cand<GoalieSums>) => number): { first: AwardPick[]; second: AwardPick[] } => {
    const at = (list: Ranked<SkaterSums>[], n: number): AwardPick[][] => [list.slice(0, n).map((c) => pickS(c)), list.slice(n, 2 * n).map((c) => pickS(c))];
    const fwd = (pos: string) => rank(pool.filter((c) => c.position === pos), sc);
    const c = at(fwd('C'), 1), l = at(fwd('LW'), 1), r = at(fwd('RW'), 1), d = at(rank(pool.filter((x) => isD(x.position)), norris), 2);
    const g = rank(poolG, scG).map((x) => pickG(x));
    return { first: [...c[0]!, ...l[0]!, ...r[0]!, ...d[0]!, ...g.slice(0, 1)], second: [...c[1]!, ...l[1]!, ...r[1]!, ...d[1]!, ...g.slice(1, 2)] };
  };
  const allStar = team(S, G, lindsayS, vezina);
  // The score of a defenceman in `team` is the Norris score; a forward's the Lindsay score.
  const rk = {
    f: rank(rookS.filter((c) => isF(c.position)), lindsayS).slice(0, 3).map((c) => pickS(c)),
    d: rank(rookS.filter((c) => isD(c.position)), norris).slice(0, 2).map((c) => pickS(c)),
    g: rank(rookG, vezina).slice(0, 1).map((c) => pickG(c)),
  };
  return { season: st.season, awards, presidents: leagueOrder(st)[0] ?? '', allStar, allRookie: [...rk.f, ...rk.d, ...rk.g] };
}
