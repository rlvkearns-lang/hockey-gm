/**
 * The draft lottery and the seven-round draft. The lottery is the NHL's current one (two draws, by finish; a team moves up at most `maxJump` places;
 * a team with `winsIn.count` wins in the last `winsIn.years` drafts is out of the draws). The order is the lottery for picks 1 to 16, then the playoff
 * teams by how far they went and by points, the champion last; rounds 2 to 7 are the same order without the lottery. A rival picks by its own noisy
 * estimate of each prospect's ceiling and need; the user's team picks by command (`draftPick`) or, with `auto`, as a rival would.
 * Every draw has its own stream ("lottery:"): nothing here reads a stream the league already reads.
 */
import { streamOf } from './growth';
import { firstYear } from './labels';
import { estimatedCeil, goalieSqueeze, publicRank } from './prospects';
import { staffBlend, staffRead } from './scouting';
import { finishSummer } from './offseason';
import { pushNews } from './season';
import { afterPick, draftVoices } from './scout-draft';
import { floorStep, type Table } from './draft-floor';
import type { TalkState } from './talk';
import { ownerOf } from './picks';
import { leagueOrder } from './standings';
import { TUNING } from './tuning';
import type { DraftPick, DraftState, LeagueState, NewsItem, Prospect } from './types';

export type { DraftPick, DraftState };
const D = TUNING.draft;

/** The year of the draft that ends the season in progress (the 2027 draft during 2026-27). */
export const draftYear = (st: Pick<LeagueState, 'season'>): number => firstYear(st.season) + 1;

const groupOf = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');

// ---------------------------------------------------------------------------------------------------------------------
// The lottery and the order

/**
 * The lottery for the teams in `worstFirst` (the teams that missed the playoffs, worst first), by the NHL's rule. Both draws are among all the teams that
 * may win (not a team with `winsIn.count` wins in the last `winsIn.years` drafts; the first winner is out of the second draw), by `odds`.
 * Draw 1: the winner moves up to place max(1, place - `maxJump`). Draw 2: the winner moves up to max(2, place - `maxJump`), and below the first winner
 * (a draw never takes a pick the first winner holds, nor moves a team down). The others keep their order and slide down past the winners.
 */
export function drawLottery(worstFirst: readonly string[], seed: number, year: number, wins: Record<string, number[]>): { order: DraftState['lottery']; winners: string[] } {
  const r = streamOf(seed, 'draw', `lottery:${year}`);
  const blocked = (club: string): boolean => (wins[club] ?? []).filter((y) => y < year && y > year - D.winsIn.years).length >= D.winsIn.count;
  const weight = (i: number): number => D.odds[i] ?? D.odds[D.odds.length - 1]!;
  let order = worstFirst.map((_, i) => i);
  let firstSpot = 0;
  const winners: number[] = [];
  for (let draw = 1; draw <= 2 && draw <= worstFirst.length; draw++) {
    const eligible = order.filter((i) => !winners.includes(i) && !blocked(worstFirst[i]!));
    if (eligible.length === 0) break;
    let x = r() * eligible.reduce((s, i) => s + weight(i), 0);
    let chosen = eligible[eligible.length - 1]!;
    for (const i of eligible) { x -= weight(i); if (x < 0) { chosen = i; break; } }
    winners.push(chosen);
    const stands = order.indexOf(chosen) + 1;
    let spot = Math.max(draw, chosen + 1 - D.maxJump);
    if (draw === 2 && spot <= firstSpot) spot = firstSpot + 1;
    if (draw === 1) firstSpot = spot;
    if (spot >= stands) continue;
    order = order.filter((i) => i !== chosen);
    order.splice(spot - 1, 0, chosen);
  }
  return { order: order.map((i, k) => ({ club: worstFirst[i]!, before: i + 1, after: k + 1 })), winners: winners.map((i) => worstFirst[i]!) };
}

/** The teams that missed the playoffs, worst first. */
function missed(st: LeagueState): string[] {
  const qualified = new Set(st.playoffs?.order ?? []);
  return leagueOrder(st).slice().reverse().filter((id) => !qualified.has(id));
}

/** The 16 teams that missed the playoffs by pick after the draws (the two draws read this save's earlier lottery wins). */
export function lotteryOrder(st: LeagueState): DraftState['lottery'] {
  return drawLottery(missed(st), st.seed, draftYear(st), st.lotteryWins ?? {}).order;
}

/** The playoff teams in draft order: out in the first round first, the champion last; within a round, the fewer points first. */
function playoffOrder(st: LeagueState): string[] {
  const p = st.playoffs;
  if (p === null) return [];
  const out = new Map<string, number>(p.order.map((id) => [id, p.rounds + 1]));
  for (const s of p.series) if (s.winner !== null) out.set(s.winner === s.high ? s.low : s.high, s.round);
  if (p.champion !== null) out.set(p.champion, p.rounds + 1);
  const rank = new Map(leagueOrder(st).map((id, i) => [id, i] as const));
  return p.order.slice().sort((a, b) => out.get(a)! - out.get(b)! || rank.get(b)! - rank.get(a)!);
}

/** All the picks, in order, each with its team and no player yet. With trades, each pick is used by its owner (`from`: the team whose finish placed it, when that is another team). */
export function draftOrder(st: LeagueState, lottery: DraftState['lottery']): DraftPick[] {
  const playoff = playoffOrder(st);
  const unweighted = lottery.slice().sort((a, b) => a.before - b.before).map((l) => l.club);
  const first = lottery.slice().sort((a, b) => a.after - b.after).map((l) => l.club);
  const picks: DraftPick[] = [];
  for (let round = 1; round <= D.rounds; round++) {
    for (const club of [...(round === 1 ? first : unweighted), ...playoff]) picks.push({ round, overall: picks.length + 1, club, prospect: null });
  }
  if (st.trade === undefined) return picks;
  const year = draftYear(st);
  return picks.map((pk) => {
    const owner = ownerOf(st, year, pk.round, pk.club);
    return owner === pk.club ? pk : { ...pk, club: owner, from: pk.club };
  });
}

const nameOf = (st: LeagueState, id: string): string => st.clubs.find((c) => c.id === id)?.name ?? id;

/** The draft opens: the lottery, the order, the first pick on the clock. Called by `openSummer` for a league with prospects. */
export function openDraft(state: LeagueState): LeagueState {
  const st: LeagueState = { ...state, news: state.news.slice() };
  const year = draftYear(st);
  const { order: lottery, winners } = drawLottery(missed(st), st.seed, year, st.lotteryWins ?? {});
  const wins = { ...st.lotteryWins };
  for (const club of winners) wins[club] = [...(wins[club] ?? []), year];
  st.lotteryWins = wins;
  st.draft = { year, lottery, picks: draftOrder(st, lottery), at: 0, auto: false, done: false };
  const top = lottery.find((l) => l.after === 1);
  if (top !== undefined) pushNews(st, st.day, { kind: 'milestone', text: `${nameOf(st, top.club)} win the draft lottery`, club: top.club });
  return st;
}

// ---------------------------------------------------------------------------------------------------------------------
// The picks

/** The pick on the clock; null when there is no draft or it is over. */
export function onClock(st: LeagueState): DraftPick | null {
  const d = st.draft;
  return d === undefined || d === null ? null : d.picks[d.at] ?? null;
}

/** A draft in progress, as a working copy that takes picks (mutates only its own copies). */
class Run implements Table {
  readonly prospects: Prospect[];
  readonly picks: DraftPick[];
  at: number;
  readonly news: LeagueState;
  private readonly index = new Map<string, number>();
  private readonly avail = new Set<string>();
  private readonly count = new Map<string, { F: number; D: number; G: number }>();
  /** Goalies each team has taken in this draft so far. */
  private readonly goalies = new Map<string, number>();
  private readonly seen = new Map<string, number>();
  private readonly staffReads = new Map<string, ReturnType<typeof staffRead>>();
  private rank: Map<string, number> | null = null;
  /** The talk as the picks so far left it (`afterPick`); undefined for a league without talk, which this run leaves as it was. */
  private talk: TalkState | undefined;
  /** The staff make every pick left, the GM's too ("Sim to end"): he is not making his own picks. */
  staffAll = false;

  constructor(readonly st: LeagueState, readonly d: DraftState) {
    this.talk = st.talk;
    this.prospects = st.prospects!.slice();
    this.picks = d.picks.slice();
    this.at = d.at;
    this.news = { ...st, news: st.news.slice() };
    this.prospects.forEach((p, i) => {
      this.index.set(p.id, i);
      if (p.year === d.year && p.club === null) this.avail.add(p.id);
      if (p.club !== null) this.bump(p.club, p.position);
    });
    for (const c of st.clubs) for (const p of c.players) this.bump(c.id, p.position);
    for (const pk of d.picks) if (pk.prospect !== null && this.prospects[this.index.get(pk.prospect) ?? -1]?.position === 'G') this.goalies.set(pk.club, (this.goalies.get(pk.club) ?? 0) + 1);
  }

  private bump(club: string, position: string): void {
    let c = this.count.get(club);
    if (c === undefined) { c = { F: 0, D: 0, G: 0 }; this.count.set(club, c); }
    c[groupOf(position)]++;
  }

  has(id: string): boolean { return this.avail.has(id); }
  get over(): boolean { return this.at >= this.picks.length; }

  /** The group the team is thinnest in, counting its roster and its prospects against the rookie minimum: goalies only when it holds fewer than the minimum, else defence or forwards (defence on a tie). */
  private thinnest(club: string): 'F' | 'D' | 'G' {
    const c = this.count.get(club) ?? { F: 0, D: 0, G: 0 };
    const min = TUNING.rookies.minimum;
    if (c.G < min.G) return 'G';
    return c.D / min.D <= c.F / min.F ? 'D' : 'F';
  }

  private estimate(p: Prospect, club: string): number {
    const key = `${club}|${p.id}`;
    let v = this.seen.get(key);
    if (v === undefined) { v = estimatedCeil(p, club, this.st.seed, this.st.season).value; this.seen.set(key, v); }
    return v;
  }

  /**
   * What a team makes of a prospect before need: a rival's own estimate of his ceiling blended with his level; the user's staff's read (ceiling and level as the scouts
   * read them, the goalie's ease left to the pick) when a scout has seen him, else the public's estimate with his level.
   */
  private ability(p: Prospect, club: string): number {
    if (club === this.st.userClub) {
      const read = this.staffReads.get(p.id) ?? (this.staffReads.set(p.id, staffRead(this.st, p)), this.staffReads.get(p.id)!);
      if (read !== null) return staffBlend(read);
      return D.blend.ceil * this.estimate(p, 'public') + D.blend.level * p.level;
    }
    return D.blend.ceil * this.estimate(p, club) + D.blend.level * p.level;
  }

  /** The prospect a team takes: the best blend of its own estimate of his ceiling and his level (a goalie's squeezed at the top), plus need; no more goalies once it has `goalieMax` in this draft (unless only goalies are left); ties by public rank, then id. */
  choose(club: string, round: number, capped = true): string | null {
    return this.best(club, undefined, capped)?.id ?? null;
  }

  /** The best man left for a team and what it makes of him, `without` some men (`choose`'s order). */
  best(club: string, without?: ReadonlySet<string>, capped = true): { id: string; score: number } | null {
    if (this.rank === null) this.rank = new Map(publicRank(this.st, this.d.year).map((id, i) => [id, i] as const));
    const thin = this.thinnest(club);
    const full = capped && (this.goalies.get(club) ?? 0) >= D.goalieMax;
    let best: { id: string; score: number } | null = null;
    for (const id of this.avail) {
      const p = this.prospects[this.index.get(id)!]!;
      const ability = this.ability(p, club), g = p.position === 'G';
      if ((g && full) || without?.has(id) === true) continue;
      const score = (g ? goalieSqueeze(ability) : ability) + (groupOf(p.position) === thin ? D.need : 0);
      if (best === null || score > best.score + 1e-9
        || (Math.abs(score - best.score) <= 1e-9 && ((this.rank.get(id) ?? 1e9) < (this.rank.get(best.id) ?? 1e9) || ((this.rank.get(id) ?? 1e9) === (this.rank.get(best.id) ?? 1e9) && id < best.id)))) best = { id, score };
    }
    return best === null && full ? this.best(club, without, false) : best;
  }

  /** The first `n` men left by the public's list: who will be gone in `n` picks, as anybody at a table would guess it. */
  firstNames(n: number): Set<string> {
    const out = new Set<string>();
    for (const id of publicRank(this.st, this.d.year)) { if (out.size >= n) break; if (this.avail.has(id)) out.add(id); }
    return out;
  }

  /** Makes the pick on the clock with `id` (null: nobody left, the pick stays empty); `staff`: the team's staff chose him (for the GM's team, his staff picking for him). */
  take(id: string | null, staff = false): void {
    const pk = this.picks[this.at]!;
    if (id !== null) {
      const i = this.index.get(id)!;
      const p = this.prospects[i]!;
      this.prospects[i] = { ...p, club: pk.club, picked: [pk.round, pk.overall] };
      this.avail.delete(id);
      this.bump(pk.club, p.position);
      if (p.position === 'G') this.goalies.set(pk.club, (this.goalies.get(pk.club) ?? 0) + 1);
      this.picks[this.at] = { ...pk, prospect: id };
      this.news.draft = { ...this.d, interviewsClosed: true, picks: this.picks, at: this.at };
      const team = nameOf(this.st, pk.club);
      if (pk.overall === 1) pushNews(this.news, this.st.day, { kind: 'milestone', text: `${team} select ${p.name} first overall`, club: pk.club });
      else if (pk.club === this.st.userClub) pushNews(this.news, this.st.day, { kind: 'milestone', text: `${team} select ${p.name} (${p.position}), round ${pk.round}, pick ${pk.overall}`, club: pk.club });
      // The scouts: a call on a man one wrote about, and what each makes of the GM's pick.
      if (this.talk !== undefined) {
        this.talk = afterPick({ ...this.st, talk: this.talk, prospects: this.prospects, draft: { ...this.d, picks: this.picks, at: this.at + 1, auto: staff } }, this.picks[this.at]!, !this.d.auto && !this.staffAll).talk;
      }
    }
    this.at++;
  }

  /** The state after the picks so far, the draft still open. */
  state(): LeagueState {
    const news: NewsItem[] = this.news.news;
    return { ...this.st, news, prospects: this.prospects, draft: { ...this.d, picks: this.picks, at: this.at }, ...(this.talk === undefined ? {} : { talk: this.talk }) };
  }

  /** The state after the picks so far; the summer's rest follows when the last pick is made. */
  result(): LeagueState {
    return this.over ? finishSummer(this.state()) : this.state();
  }
}

function open(st: LeagueState): { run: Run; d: DraftState } {
  const d = st.draft;
  if (d === undefined || d === null) throw new Error('there is no draft');
  if (d.done || d.at >= d.picks.length) throw new Error('the draft is over');
  return { run: new Run(st, d), d };
}

/** The floor before the pick on the clock (draft-floor.ts, once a pick): the run goes on from what a trade left. `rang`: a team called the GM. */
function onTheFloor(run: Run): { run: Run; rang: boolean } {
  if (run.over || run.st.trade === undefined || run.d.floor === run.at) return { run, rang: false };
  const st = run.state(), staff = run.staffAll || run.d.auto;
  const at = { ...st, draft: { ...st.draft!, interviewsClosed: true as const, floor: run.at } };
  const next = floorStep(at, run, staff);
  const fresh = new Run(next, next.draft!);
  fresh.staffAll = run.staffAll;
  return { run: fresh, rang: next.trade!.offers.some((o) => !st.trade!.offers.includes(o)) };
}

/** The user's pick, when his team is on the clock. Throws when it is not his turn or the player is not in the class or has been taken. */
export function draftPick(st: LeagueState, prospectId: string): LeagueState {
  const { run } = open(st);
  const pk = run.picks[run.at]!;
  if (pk.club !== st.userClub) throw new Error(`${nameOf(st, pk.club)} are on the clock, not ${nameOf(st, st.userClub)}`);
  if (!run.has(prospectId)) throw new Error(`${prospectId} is not available`);
  run.take(prospectId);
  const out = onTheFloor(run).run.result();
  return out.talk === undefined ? out : draftVoices(out);
}

/**
 * Rivals pick until the user's team is on the clock ('mine': it stops there, unless the staff are making his picks), until the last pick ('end': the
 * staff make his picks too) or one pick ('next': the staff of the team on the clock make exactly one; with the user on the clock and auto off it does
 * nothing). The summer's rest runs when the last pick is made. A draft that is over (or none) is returned as it is. A team that calls the GM between picks stops
 * the run there (never with the staff making his picks).
 */
export function draftSim(st: LeagueState, until: 'mine' | 'end' | 'next'): LeagueState {
  const d = st.draft;
  if (d === undefined || d === null || d.done || d.at >= d.picks.length) return st;
  let { run } = open(st);
  run.staffAll = until === 'end';
  let rang: boolean;
  ({ run, rang } = onTheFloor(run));
  while (!run.over && !rang) {
    const pk = run.picks[run.at]!;
    if (until !== 'end' && pk.club === st.userClub && !run.d.auto) break;
    run.take(run.choose(pk.club, pk.round), true);
    ({ run, rang } = onTheFloor(run));
    if (until === 'next') break;
  }
  const out = run.at === d.at && run.d.floor === d.floor ? st : run.result();
  // The GM's team on the clock: the scouts speak up (a league without talk is left as it is).
  return out.talk === undefined ? out : draftVoices(out);
}

/** How many places of the lottery show (from the 16th up): all once the draft has begun or is done, else the count the user has turned over (none in a save that has no count). */
export function lotteryShown(d: DraftState): number {
  return d.done || d.at > 0 ? d.lottery.length : Math.min(d.shown ?? 0, d.lottery.length);
}

/** The lottery shown up to `count` places (never fewer than before; more than there are shows all). A new state; the same one when nothing changes or there is no draft. */
export function revealLottery(st: LeagueState, count: number): LeagueState {
  const d = st.draft;
  if (d === undefined || d === null) return st;
  const next = Math.min(Math.max(Math.floor(count), d.shown ?? 0), d.lottery.length);
  return next === (d.shown ?? 0) ? st : { ...st, draft: { ...d, shown: next } };
}

/** The staff make the user's picks (on) or he does (off). */
export function setDraftAuto(st: LeagueState, on: boolean): LeagueState {
  const d = st.draft;
  if (d === undefined || d === null || d.auto === on) return st;
  return { ...st, draft: { ...d, auto: on } };
}
