/** The stats sim: one game from two clubs, their lines and tactics, and a seed (design section 3). */
export * from './types';
export { simulateQuick } from './game';
export { createRng, type Rng } from './rng';
export { TUNING, RATING_MAP, mapLevel, unmapLevel, mapDiff } from './tuning';
export { perPoint } from './ratings';
export { buildLineup, type Lineup } from './deploy';
export { coachUnits } from './units';
export { evenValue, ppValue } from './roles';
