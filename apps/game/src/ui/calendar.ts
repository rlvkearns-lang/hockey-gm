/** The calendar's month arithmetic, kept apart from the DOM: months with games, a month's grid of days, the month so far. */
import { addDays } from '../format';
import type { GameLine } from '../protocol';
import { resultFor } from './games';

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11" for a date. */
export const monthOf = (date: string): string => date.slice(0, 7);

export function shiftMonth(ym: string, by: number): string {
  const n = Number(ym.slice(0, 4)) * 12 + (Number(ym.slice(5, 7)) - 1) + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

export const monthName = (ym: string): { name: string; year: string } => ({ name: MONTH[Number(ym.slice(5, 7)) - 1]!, year: ym.slice(0, 4) });

/** Every month from the first with a game to the last with one. */
export function monthsFrom(games: GameLine[]): string[] {
  if (games.length === 0) return [];
  const all = games.map((g) => monthOf(g.date)).sort();
  const out: string[] = [];
  for (let m = all[0]!; m <= all[all.length - 1]!; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

/** The dates of a month's grid: whole weeks, starting on or before the 1st. */
export function monthCells(ym: string, weekStart: 'Sun' | 'Mon' = 'Sun'): string[] {
  const first = `${ym}-01`;
  const lastDay = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
  const last = `${ym}-${String(lastDay).padStart(2, '0')}`;
  const weekday = new Date(`${first}T00:00:00Z`).getUTCDay();
  const start = addDays(first, -(weekStart === 'Mon' ? (weekday + 6) % 7 : weekday));
  const out: string[] = [];
  for (let d = start; d <= last || out.length % 7 !== 0; d = addDays(d, 1)) out.push(d);
  return out;
}

export type MonthStats = { w: number; l: number; otl: number; playoffs: boolean; left: number; road: number };

/** The club's month: its record so far, the games still to play and how many of those are away. */
export function monthStats(games: GameLine[], me: string, ym: string): MonthStats {
  const s: MonthStats = { w: 0, l: 0, otl: 0, playoffs: false, left: 0, road: 0 };
  for (const g of games) {
    if (monthOf(g.date) !== ym) continue;
    if (g.label !== undefined) s.playoffs = true;
    const r = resultFor(g, me);
    if (r === null) { s.left++; if (g.away === me) s.road++; } else if (r === 'W') s.w++; else if (r === 'L') s.l++; else s.otl++;
  }
  return s;
}

/** Whole days from one date to a later one (negative when it is earlier). */
export function daysUntil(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
