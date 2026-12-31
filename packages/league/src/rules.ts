/**
 * The league rules the GM can set for his own game (Settings): how often men are hurt, how often one is hurt for good, how strong the draft classes are, how young men come on, how
 * hard age is on the old, how much the teams trade and how fast the cap goes up. A game without a word on one plays it as normal. A change counts from that moment on: nothing that
 * has already happened (this year's draft class, a man already hurt) is changed.
 */
import { newHealth } from './injuries';
import { prepareReserves } from './medical-roster';
import type { LeagueRules, LeagueState } from './types';

/** Every rule's choices, in the order they are shown, with what each does (a factor; for the draft the points on the best ceilings of the class, null for a different one each year). */
export const RULES = {
  injuries: { off: 0, rare: 0.5, normal: 1, often: 1.8 },
  ending: { off: 0, rare: 0.4, normal: 1, often: 3 },
  draft: { weak: -2.5, normal: 0, strong: 2.5, mixed: null },
  growth: { slow: 0.7, normal: 1, fast: 1.4 },
  aging: { gentle: 0.65, normal: 1, harsh: 1.4 },
  trades: { quiet: 0.45, normal: 1, busy: 1.9 },
  cap: { flat: 0, normal: 1, fast: 2 },
} as const;
export type RuleKey = keyof typeof RULES;

/** What a rule stands at in this game. Injuries read as off in a game that was started without them. */
export function ruleOf<K extends RuleKey>(st: Pick<LeagueState, 'rules' | 'health'>, key: K): keyof (typeof RULES)[K] {
  if (key === 'injuries' && st.health === undefined) return 'off' as keyof (typeof RULES)[K];
  return ((st.rules as Record<string, string> | undefined)?.[key] ?? 'normal') as keyof (typeof RULES)[K];
}
/** The factor a rule stands at. */
export const factorOf = (st: Pick<LeagueState, 'rules' | 'health'>, key: Exclude<RuleKey, 'draft'>): number =>
  (RULES[key] as Record<string, number>)[(st.rules as Record<string, string> | undefined)?.[key] ?? 'normal'] ?? 1;

/** The game with some rules changed; a word a rule does not have is refused. */
export function setRules(st: LeagueState, change: LeagueRules): LeagueState {
  for (const [k, v] of Object.entries(change)) if (!(k in RULES) || !(v in RULES[k as RuleKey])) throw new Error(`No such rule: ${k} ${v}`);
  let next: LeagueState = { ...st, rules: { ...st.rules, ...change } };
  if (change.injuries !== undefined && change.injuries !== 'off' && st.health === undefined) {
    next = { ...next, health: newHealth() };
    for (const club of next.clubs) prepareReserves(next, club);
  }
  return next;
}

/** How fast the young come on and the old slow down in this league. */
export const speedOf = (st: Pick<LeagueState, 'rules' | 'health'>): { up: number; down: number } => ({ up: factorOf(st, 'growth'), down: factorOf(st, 'aging') });
