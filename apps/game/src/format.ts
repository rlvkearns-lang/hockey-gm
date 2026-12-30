/** Formatting for the page: records, rates, times, periods and dates (dates as YYYY-MM-DD, worked in UTC). */
import { TWO_WORD_NICKS } from '@hockey/league';

export const record = (w: number, l: number, otl: number): string => `${w}-${l}-${otl}`;

/** +3, −2 (a true minus sign), 0. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** A rate the hockey way: .912, 1.000. */
export function pct3(x: number): string {
  const s = x.toFixed(3);
  return s.startsWith('0') ? s.slice(1) : s;
}

export const decimal = (x: number, places: number): string => x.toFixed(places);

/** Seconds as m:ss (ice time, rounded to the second). */
export function toi(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Seconds into a period as m:ss. */
export const clock = (seconds: number): string => toi(Math.floor(seconds));

/** 1st, 2nd, 3rd; OT; 2OT, 3OT… for playoff overtimes. */
export function periodLabel(period: number, playoff: boolean): string {
  if (period <= 3) return ['1st', '2nd', '3rd'][period - 1]!;
  const n = period - 3;
  return !playoff || n === 1 ? 'OT' : `${n}OT`;
}

const DAY = 86_400_000;
const utc = (date: string): Date => new Date(`${date}T00:00:00Z`);

export function addDays(date: string, days: number): string {
  return new Date(utc(date).getTime() + days * DAY).toISOString().slice(0, 10);
}

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Tue Oct 6". */
export function dateShort(date: string): string {
  const d = utc(date);
  return `${WEEKDAY[d.getUTCDay()]!.slice(0, 3)} ${MONTH[d.getUTCMonth()]!.slice(0, 3)} ${d.getUTCDate()}`;
}

/** "Tuesday, October 6, 2026". */
export function dateLong(date: string): string {
  const d = utc(date);
  return `${WEEKDAY[d.getUTCDay()]}, ${MONTH[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** Ink (text colour) that reads on a chip of colour `hex`: near-black on light colours, white on dark. */
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (m === null) return '#fff';
  const n = parseInt(m[1]!, 16);
  const lin = (c: number) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contrast against white v against #111 (L ≈ 0.0056): pick the larger.
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.0556) ? '#fff' : '#111';
}

/** "Tue 17": the weekday and day of the month (the strip and the month list). */
export function dayHead(date: string): string {
  const d = utc(date);
  return `${WEEKDAY[d.getUTCDay()]!.slice(0, 3)} ${d.getUTCDate()}`;
}

/** "Nov 7". */
export function monthDay(date: string): string {
  const d = utc(date);
  return `${MONTH[d.getUTCMonth()]!.slice(0, 3)} ${d.getUTCDate()}`;
}

/** "Vancouver Canucks" into its city and nickname. */
export function splitClub(name: string): { city: string; nick: string } {
  for (const n of TWO_WORD_NICKS) if (name.endsWith(` ${n}`)) return { city: name.slice(0, name.length - n.length - 1), nick: n };
  const at = name.lastIndexOf(' ');
  return at < 0 ? { city: name, nick: name } : { city: name.slice(0, at), nick: name.slice(at + 1) };
}

/** "E. Pettersson": the first name as an initial (a first name already given as initials stays). */
export function initialName(name: string): string {
  const at = name.indexOf(' ');
  if (at < 0) return name;
  const first = name.slice(0, at);
  return first.includes('.') ? name : `${first[0]}. ${name.slice(at + 1)}`;
}

/** Money in whole dollars as the page shows it: $11.6M from a million up (one decimal), $925K below; a minus for a debt; "—" for none. */
export function money(dollars: number | null | undefined): string {
  if (dollars === null || dollars === undefined || !Number.isFinite(dollars)) return '—';
  if (dollars === 0) return '$0';
  const sign = dollars < 0 ? '−' : '';
  const a = Math.abs(dollars);
  const k = Math.round(a / 1000);
  return k >= 1000 || a >= 999_500 ? `${sign}$${(Math.round(a / 1e5) / 10).toFixed(1)}M` : `${sign}$${k}K`;
}

/** "1 yr", "3 yrs". */
export const yrs = (n: number): string => `${n} ${n === 1 ? 'yr' : 'yrs'}`;

/** The year a contract's last season ends in: "2031-32" -> 2032 ("2099-00" -> 2100). */
export function untilYear(through: string): number {
  const start = Number(through.slice(0, 4));
  return start + 1;
}

/** The game's one star scale: 0.5 at 66 or less, 5 at 96 or more, a straight line between, to the nearest half. */
export function starsOf(value: number): number {
  const s = 0.5 + ((value - 66) * 4.5) / 30;
  return Math.min(5, Math.max(0.5, Math.round(s * 2) / 2));
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export const ord = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** A cap hit as the contract screens write it: "$6.5M", "$0.95M" under a million, up to `places` decimals (3: a deal's own figure, "$6.525M"; 1: a team's totals, "$57.8M"). */
export function capM(dollars: number, places = 3): string {
  const sign = dollars < 0 ? '\u2212' : '';
  const m = Math.abs(dollars) / 1e6;
  const t = m.toFixed(places).replace(/0+$/, '');
  return `${sign}$${t.endsWith('.') ? `${t}0` : t}M`;
}

/** A deal as "4 yrs \u00B7 $6.5M". */
export const termsText = (t: { years: number; capHit: number }): string => `${t.years} ${t.years === 1 ? 'yr' : 'yrs'} \u00B7 ${capM(t.capHit)}`;

/** News of the draft is kept with the milestones: whether a line is about the draft. */
export const isDraftNews = (kind: string, text: string): boolean => kind === 'milestone' && /win the draft lottery$| select .+ (first overall|round \d)/.test(text);
