/** The stats sim: one game from two clubs, their lines and tactics, and a seed (design section 3). */
export * from './types';
export { simulateQuick } from './game';
export { createRng, type Rng } from './rng';
export { TUNING, RATING_MAP, mapLevel, mapDiff, tuned } from './tuning';
export { buildLineup, type Lineup } from './deploy';
export { coachUnits, pkValue } from './units';
export { evenValue, ppValue } from './roles';
export { MOMENTS, CALL_SPLIT, PENALTY_FACTS, PLAYOFF_FACTS, callLabel, type CallItem, type CallType, type Moment } from './penalty-data';
