/** How something the GM said he would do stands today: read from the season as it is, so the page can show it before it is settled. */
import { mayExtend } from './market';
import { gamesPlayed, manOf, situationOf } from './people-read';
import type { ManPromise } from './people-state';
import { placeOf } from './people-wants';
import { talkOf } from './resign-talk';
import { deadlineDay } from './trade';
import { TUNING } from './tuning';
import type { LeagueState } from './types';

const ICE = TUNING.people.ice, ROLE = TUNING.people.role;
export type Stands = {
  /** On the way to being kept, on the way to being broken, or nothing to say yet. */
  going: 'good' | 'bad' | 'even';
  /** `ice`: games of the ten, and minutes a night then, now and as promised. */
  games?: { done: number; of: number }; ice?: { was: number; now: number | null; need: number };
  /** `pp`, `pk`, `line`: whether he has it tonight; `games` are then the ones he had it in, of those it takes. */
  on?: boolean;
  /** The season day it must be done by. */
  by?: number;
  /** `deal`: where the talks are. */
  deal?: 'none' | 'thinking' | 'no' | 'closed';
};

/** Null for one that is settled, or whose man is gone. */
export function promiseStands(st: LeagueState, p: ManPromise): Stands | null {
  const man = manOf(st, p.id);
  if (p.outcome !== undefined || man === undefined) return null;
  if (p.kind === 'ice') {
    const nights = situationOf(st, p.id)!.nights, since = nights.slice(nights.length - Math.max(0, gamesPlayed(st) - p.at)).filter((n) => !n.hurt).slice(0, ICE.games);
    const was = p.from ?? 0, need = was + ICE.more, now = since.length === 0 ? null : since.reduce((a, n) => a + n.toi / 60, 0) / since.length;
    return { going: now === null ? 'even' : now >= need ? 'good' : 'bad', games: { done: since.length, of: ICE.games }, ice: { was, now, need } };
  }
  if (p.kind === 'lineup') return { going: situationOf(st, p.id)!.unit !== null || man.position === 'G' ? 'good' : 'bad' };
  if (p.kind === 'pp' || p.kind === 'pk' || p.kind === 'line') {
    const on = placeOf(st, man), now = p.kind === 'line' ? on.unit !== null && on.unit < (p.from ?? 5) : on[p.kind] !== null;
    return { going: now ? 'good' : 'bad', games: { done: Math.min(ROLE.need, p.had ?? 0), of: ROLE.need }, on: now };
  }
  if (p.kind === 'net') {
    const since = situationOf(st, p.id)!.nights.slice(-Math.max(0, gamesPlayed(st) - p.at) || Infinity), need = Math.max(ROLE.starts, (p.from ?? 0) + 1), done = gamesPlayed(st) === p.at ? 0 : since.filter((n) => n.started).length;
    return { going: done > 0 ? 'good' : 'even', games: { done: Math.min(need, done), of: need } };
  }
  if (p.kind === 'stay') return { going: st.trade?.block.includes(p.id) === true ? 'bad' : 'good' };
  if (p.kind === 'deal') {
    const t = talkOf(st, p.id);
    if (!mayExtend(st, man) && man.expiring !== true) return { going: 'even', deal: 'none' };
    return t?.broke === true ? { going: 'bad', deal: 'closed' } : t?.thinking !== undefined ? { going: 'good', deal: 'thinking' } : (t?.refused ?? 0) > 0 ? { going: 'bad', deal: 'no' } : { going: 'even', deal: 'none' };
  }
  const by = deadlineDay(st);
  return { going: st.offseason === null && by - st.day <= 14 ? 'bad' : 'even', by };
}
