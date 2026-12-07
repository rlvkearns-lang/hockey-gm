/**
 * Ratings into the numbers the sim draws with, worked out once per player per game. Every rating enters through
 * `up(r, slope)` = 1 + slope * (r - 70) or `down(r, slope)` = 1 - slope * (r - 70), so a rating moves its outcome
 * smoothly and about linearly round 70; badges multiply by their stated bonus (TUNING.badges).
 */
import type { Badge, PlayerDef } from '@hockey/engine';
import { TUNING, tuned } from './tuning';

const T = TUNING;

/** Shot kinds by index: wrist, backhand, slap, oneTimer, tip, rebound. */
export const KINDS = ['wrist', 'backhand', 'slap', 'oneTimer', 'tip', 'rebound'] as const;
export const WRIST = 0, BACKHAND = 1, SLAP = 2, ONE_TIMER = 3, TIP = 4, REBOUND = 5;

export const up = (r: number, slope: number): number => Math.max(T.minFactor, 1 + slope * T.ratingScale * (r - T.neutral));
export const down = (r: number, slope: number): number => Math.max(T.minFactor, 1 - slope * T.ratingScale * (r - T.neutral));
const has = (p: PlayerDef, b: Badge): boolean => p.badges?.includes(b) ?? false;
const bonus = (p: PlayerDef, b: Badge, x: number): number => (has(p, b) ? x : 1);

export type SkaterRates = {
  def: PlayerDef;
  isD: boolean;
  /** His part in his unit's attack and defence composites (rating points). */
  attack: number;
  defence: number;
  /** Weight to be the shooter of an attempt; to set it up; to shoot a rebound. */
  shootW: number;
  passW: number;
  netW: number;
  /** Pick weights of a kind of attempt (wrist, backhand, slap, oneTimer, tip). */
  kindW: number[];
  /** Factors by kind (all six) on his chance to miss the net and to score on a shot on goal. */
  missF: number[];
  goalF: number[];
  /** Factor on his attempts being blocked. */
  blockedF: number;
  /** His part in his unit's blocking; his weight to be the blocker. */
  blockF: number;
  blockW: number;
  /** Danger factor of a shot he sets up. */
  passDanger: number;
  /** Rate factors (unit means set the counts) and pick weights (who gets each). */
  hitF: number; hitW: number;
  giveF: number; giveW: number;
  takeF: number; takeW: number;
  /** Faceoff rating (points) and the badge's added win chance. */
  faceoff: number;
  faceoffBonus: number;
  /** Factor on his line's ice-time share. */
  toiF: number;
  /** Penalties: his factor on his side's rate and his weight to be the offender (down(discipline) * up(aggression)). */
  penF: number;
  /** How rough he is in a scrum: up(aggression, rough.aggression) * down(discipline, rough.discipline). */
  roughF: number;
  /** His weight to be the man who fights: exp(fights.slope * (min(fighting, fights.cap) - 50)). */
  fightF: number;
  /** Clearing (on the kill) and rushing (short-handed) composites, rating points. */
  clear: number;
  rush: number;
  /** Shootout composite, rating points. */
  so: number;
  /** On the power play: his pick weights to set up and to take a shot, his goal factor, his set-up danger factor (TUNING.strength.ppPoint). */
  ppPassW: number;
  ppShootW: number;
  ppGoalF: number[];
  ppPassDanger: number;
};

export type GoalieRates = {
  def: PlayerDef;
  /** Factor on the goal chance of a shot of each kind (reflexes, positioning, poise; lateral on one-timers, tips, rebounds). */
  kindF: number[];
  /** Extra factor on a glove-side and a blocker-side shot. */
  gloveF: number;
  blockerF: number;
  /** Chance a save gives a rebound. */
  rebound: number;
  /** His team's share of the play moves by this (puck handling). */
  share: number;
};

/** Weighted mean of ratings `w` of `attr` (a rating getter). */
export function composite(attr: (k: string) => number, w: Record<string, number>): number {
  let s = 0, t = 0;
  for (const k in w) { s += attr(k) * w[k]!; t += w[k]!; }
  return s / t;
}

export function skaterRates(p: PlayerDef): SkaterRates {
  const offset = ((p.form + p.morale) / 2) * T.formPoints;
  const a = p.attrs as Record<string, number>;
  const r = (k: string): number => (a[k] === undefined ? T.neutral : tuned(a[k]!)) + offset;
  const isD = p.position === 'LD' || p.position === 'RD';
  const tend = p.tendencies;
  const S = T.shooter, K = T.kinds, G = T.goal, B = T.badges, HB = T.habitBase;

  const talent = (r('wristAccuracy') + r('wristPower') + r('slapAccuracy') + r('slapPower')) / 4;
  const shootW = (isD ? S.defence : S.forward) * (HB.shoot + tend.shoot) * up(r('speed'), S.speed) * up(r('iq'), S.iq) *
    up(r('acceleration'), S.acceleration) * up(talent, S.talent) * bonus(p, 'Burner', B.burnerShooter);

  const base = isD ? K.defence : K.forward;
  const kindW = [
    base[0]!,
    base[1]!,
    base[2]! * up(r('slapPower'), K.slapPower) * bonus(p, 'Heavy Slapshot', B.heavySlapPick),
    base[3]! * up(r('slapAccuracy'), K.oneTimerSlapAccuracy) * bonus(p, 'One-Timer', B.oneTimerPick),
    base[4]! * (tend.netFront / T.tipNetFront) * up(r('handEye'), K.tipHandEye) * bonus(p, 'Tip', B.tipPick) * bonus(p, 'Net-Front Presence', B.netFrontPresencePick),
  ];

  const poiseGoal = up(r('poise'), G.poise);
  const wristGoal = up(r('wristAccuracy'), G.accuracy) * up(r('wristPower'), G.power) * poiseGoal;
  const slapGoal = up(r('slapAccuracy'), G.accuracy) * up(r('slapPower'), G.power) * poiseGoal;
  const handEye = up(r('handEye'), G.handEye);
  const dekeGoal = up(r('deking'), G.deking);
  const nff = bonus(p, 'Net-Front Finisher', B.netFrontFinisherGoal);
  const pos = isD ? G.defence : 1;
  const goalF = [
    wristGoal * dekeGoal * bonus(p, 'Quick Release', B.quickReleaseGoal),
    wristGoal * dekeGoal,
    slapGoal * bonus(p, 'Heavy Slapshot', B.heavySlapGoal),
    slapGoal * handEye * bonus(p, 'One-Timer', B.oneTimerGoal),
    handEye * poiseGoal * bonus(p, 'Tip', B.tipGoal) * nff,
    handEye * up(r('wristAccuracy'), G.reboundAccuracy) * poiseGoal * nff,
  ].map((x) => x * pos);

  const M = T.miss;
  const missPoise = down(r('poise'), M.poise);
  const wristMiss = down(r('wristAccuracy'), M.accuracy) * missPoise;
  const slapMiss = down(r('slapAccuracy'), M.accuracy) * missPoise;
  const heMiss = down(r('handEye'), M.accuracy) * missPoise;
  const missF = [wristMiss, wristMiss, slapMiss, slapMiss, heMiss, heMiss];

  const BL = T.block;
  const blockedF = down(r('poise'), BL.shooterPoise) * down(r('iq'), BL.shooterIq) * down(r('deking'), BL.shooterDeking) * bonus(p, 'Quick Release', B.quickReleaseBlocked);
  const blockF = up(r('shotBlocking'), BL.shotBlocking) * up(r('compete'), BL.compete);
  const blockW = (isD ? BL.pickDefence : BL.pickForward) * (HB.block + (tend.block ?? T.habitDefault.block)) * up(r('shotBlocking'), BL.pickShotBlocking) *
    up(r('compete'), BL.pickCompete) * bonus(p, 'Shot Blocker', B.shotBlocker);

  const AS = T.assist;
  const passW = (isD ? AS.defence : AS.forward) * (HB.pass + tend.pass) * up(r('passing'), AS.passing) * up(r('vision'), AS.vision) *
    bonus(p, "Playmaker's Vision", B.playmakerAssist);
  const passDanger = up(r('vision'), G.passerVision) * up(r('passing'), G.passerPassing) * bonus(p, "Playmaker's Vision", B.playmakerDanger);

  const NF = T.netFront;
  const netW = (isD ? NF.defence : 1) * (HB.netFront + tend.netFront) * up(r('strength'), NF.strength) * up(r('handEye'), NF.handEye) *
    bonus(p, 'Net-Front Presence', B.netFrontPresencePick);

  const H = T.hits, GV = T.giveaways, TK = T.takeaways;
  const hitF = up(r('bodyChecking'), H.bodyChecking) * up(r('aggression'), H.aggression) * up(r('strength'), H.strength) * bonus(p, 'Big Hitter', B.bigHitter);
  const giveF = down(r('puckHandling'), GV.puckHandling) * down(r('agility'), GV.agility) * down(r('balance'), GV.balance) *
    down(r('fortitude'), GV.fortitude) * down(r('poise'), GV.poise) * bonus(p, 'Stickhandler', B.stickhandlerGiveaways) * bonus(p, 'Elusive', B.elusiveGiveaways);
  const takeF = up(r('stickChecking'), TK.stickChecking) * up(r('compete'), TK.compete) * up(r('acceleration'), TK.acceleration) *
    up(r('iq'), TK.iq) * bonus(p, 'Stick Checker', B.stickChecker) * bonus(p, 'Board Battler', B.boardBattler);

  const out: SkaterRates = {
    def: p, isD,
    attack: composite(r, T.attack) + (has(p, 'Breakout Passer') ? B.breakoutPasser : 0),
    defence: composite(r, T.defence) + (has(p, 'Shutdown') ? B.shutdown : 0),
    shootW, passW, netW, kindW, missF, goalF, blockedF, blockF, blockW, passDanger,
    hitF, hitW: hitF * (HB.hit + tend.hit),
    giveF, giveW: giveF * (HB.carry + tend.carry),
    takeF, takeW: takeF * (HB.forecheck + tend.forecheck),
    faceoff: r('faceoffs') + T.faceoff.strengthWeight * (r('strength') - T.neutral),
    faceoffBonus: has(p, 'Faceoff Specialist') ? B.faceoffSpecialist : 0,
    toiF: up(r('stamina'), isD ? T.staminaShare.defence : T.staminaShare.forwards) * bonus(p, 'Tireless', B.tirelessShare),
    penF: down(r('discipline'), T.penalties.discipline) * up(r('aggression'), T.penalties.aggression),
    roughF: up(r('aggression'), T.penalties.rough.aggression) * down(r('discipline'), T.penalties.rough.discipline),
    fightF: Math.exp(T.fights.slope * T.ratingScale * (Math.min(r('fighting'), T.fights.cap) - 50)),
    clear: composite(r, T.clear),
    rush: composite(r, T.rush),
    so: composite(r, T.shootout.rating),
    ppPassW: 0, ppShootW: 0, ppGoalF: [], ppPassDanger: 1,
  };
  const PP = T.strength.ppPoint;
  out.ppPassW = out.passW * (isD ? PP.pass : 1);
  out.ppShootW = out.shootW * (isD ? PP.shoot : 1);
  const point = up(r('slapAccuracy'), PP.slap) * up(r('slapPower'), PP.slap);
  out.ppGoalF = KINDS.map((_, k) => (isD ? PP.goal * (k === SLAP || k === ONE_TIMER ? point : 1) : 1));
  out.ppPassDanger = out.passDanger * (isD ? up(r('passing'), PP.passing) : 1);
  return out;
}

export function goalieRates(p: PlayerDef): GoalieRates {
  const GL = T.goalie;
  const g = (p.goalie ?? {}) as Record<string, number>;
  const r = (k: string): number => (g[k] === undefined ? GL.standIn : tuned(g[k]!));
  const all = down(r('reflexes'), GL.reflexes) * down(r('positioning'), GL.positioning) * down(r('poise'), GL.poise);
  const lateral = down(r('lateral'), GL.lateral);
  return {
    def: p,
    kindF: [all, all, all, all * lateral, all * lateral, all * lateral],
    gloveF: down(r('glove'), GL.glove) * bonus(p, 'Glove Hand', T.badges.gloveHand),
    blockerF: down(r('blocker'), GL.blocker),
    rebound: GL.rebound * down(r('reboundControl'), GL.reboundControl) * bonus(p, 'Rebound Control', T.badges.reboundControl),
    share: GL.puckHandlingShare * T.ratingScale * (r('puckHandling') - T.neutral),
  };
}

/** A five-man unit's attack composite: forwards count 1, defencemen TUNING.unitWeight.defenceInAttack. */
export function unitAttack(rates: SkaterRates[], on: number[], n: number): number {
  let s = 0, t = 0;
  for (let i = 0; i < n; i++) {
    const p = rates[on[i]!]!;
    const w = p.isD ? T.unitWeight.defenceInAttack : 1;
    s += p.attack * w; t += w;
  }
  return t > 0 ? s / t : T.neutral;
}

/** A five-man unit's defence composite: defencemen count 1, forwards TUNING.unitWeight.forwardInDefence. */
export function unitDefence(rates: SkaterRates[], on: number[], n: number): number {
  let s = 0, t = 0;
  for (let i = 0; i < n; i++) {
    const p = rates[on[i]!]!;
    const w = p.isD ? 1 : T.unitWeight.forwardInDefence;
    s += p.defence * w; t += w;
  }
  return t > 0 ? s / t : T.neutral;
}
