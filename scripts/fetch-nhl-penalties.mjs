// Every penalty of an NHL regular season, tallied from the league's public play-by-play (one request a game).
//
//   node scripts/fetch-nhl-penalties.mjs [season=2025] [games=1312] [out=data/nhl-penalties-2025-26.json]
//   node scripts/fetch-nhl-penalties.mjs 2025 playoffs data/nhl-penalties-2025-26-playoffs.json
//
// `games`: how many regular-season games (ids 1..games), or `playoffs` for every playoff game of that season
// (rounds 1 to 4, each series' games 1 to 7; a game not played is skipped and not counted as failed).
//
// Writes counts only (no player or team is named): each call by type (`descKey|typeCode|minutes`), by the offender's
// position group, by period; the calls made at the same moment of a game as a group (a scrum, a fight, a minor with a
// misconduct), split by period; fights by period, score and game; third-period calls against the score gap (with the
// seconds played at each gap); and how fights and penalty minutes spread over players (sorted counts).
// Requests send a generic client name only. Takes about 25 minutes.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const season = process.argv[2] ?? '2025';
const playoffs = process.argv[3] === 'playoffs';
const games = playoffs ? 0 : Number(process.argv[3] ?? 1312);
const out = process.argv[4] ?? 'data/nhl-penalties-2025-26.json';
const UA = 'hockey-sim-reference';
const get = (url) => JSON.parse(execFileSync('curl', ['-sfL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8'));
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const bump = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const bump2 = (o, k, j, n = 1) => { o[k] ??= {}; bump(o[k], j, n); };

const t = {
  season: Number(season), fetched: new Date().toISOString().slice(0, 10), games: 0, failed: [],
  penalties: 0, pim: 0,
  byType: {}, byTypePos: {}, byTypePeriod: {}, byKind: {}, byPeriod: {}, byPos: {}, byZone: {},
  /** Minors by the offender's side's score state when called, and every call by the situation code (away goalie, away skaters, home skaters, home goalie). */
  minorsByState: {}, bySituation: {},
  /** Calls at the same moment of a game: each side's calls joined with +, the two sides joined with " vs "; `n` in all, `p` by period 1, 2, 3 and overtime. */
  groups: {},
  /** The third period by the score gap then (0, 1, 2, 3 or more): seconds played, and calls by family (minor, roughing, fight, misconduct, other). */
  third: { seconds: {}, calls: {} },
  fights: { total: 0, games: 0, byPeriod: {}, byScoreDiff: {}, perGame: {} },
  /** Per player over the season, sorted high to low: fighting majors (players with at least one) and penalty minutes (the top 60). */
  players: { fights: [], pimTop: [], withPim: 0 },
  goals: 0,
};
const fightsBy = new Map(), pimBy = new Map();
const group = (p) => (p === 'D' ? 'D' : p === 'G' ? 'G' : p === 'C' || p === 'L' || p === 'R' ? 'F' : 'bench');

const ids = [];
if (playoffs) { for (let r = 1; r <= 4; r++) for (let s = 1; s <= 8 >> (r - 1); s++) for (let g = 1; g <= 7; g++) ids.push(`${season}030${r}${s}${g}`); }
else for (let i = 1; i <= games; i++) ids.push(`${season}02${String(i).padStart(4, '0')}`);
t.kind = playoffs ? 'playoffs' : 'regular';
for (let i = 1; i <= ids.length; i++) {
  const id = ids[i - 1];
  const url = `https://api-web.nhle.com/v1/gamecenter/${id}/play-by-play`;
  let d;
  try { d = get(url); } catch { try { sleep(1500); d = get(url); } catch { if (!playoffs) t.failed.push(id); continue; } }
  if (!d.plays || d.plays.length === 0 || d.gameState === 'FUT') { if (!playoffs) t.failed.push(id); continue; }
  t.games++;
  const pos = new Map((d.rosterSpots ?? []).map((r) => [r.playerId, r.positionCode]));
  const home = d.homeTeam?.id;
  const score = { H: 0, A: 0 };
  const moments = new Map();
  let fights = 0, p3 = 0;
  const gap = () => String(Math.min(3, Math.abs(score.H - score.A)));
  for (const p of d.plays) {
    const x = p.details ?? {};
    if (p.periodDescriptor?.number === 3 && p.timeInPeriod) {
      const [mm, ss] = p.timeInPeriod.split(':').map(Number);
      const at = mm * 60 + ss;
      if (at > p3) { bump(t.third.seconds, gap(), at - p3); p3 = at; }
    }
    if (p.typeDescKey === 'goal') {
      if ((p.periodDescriptor?.periodType ?? 'REG') !== 'SO') { t.goals++; score[x.eventOwnerTeamId === home ? 'H' : 'A']++; }
      continue;
    }
    if (p.typeDescKey !== 'penalty') continue;
    const period = String(p.periodDescriptor?.number);
    const side = x.eventOwnerTeamId === home ? 'H' : 'A';
    const key = `${x.descKey}|${x.typeCode}|${x.duration}`;
    const g = x.committedByPlayerId ? group(pos.get(x.committedByPlayerId)) : 'bench';
    bump(t.byType, key); bump2(t.byTypePos, key, g); bump2(t.byTypePeriod, key, period);
    bump(t.byKind, x.typeCode); bump(t.byPeriod, period); bump(t.byPos, g); bump(t.byZone, x.zoneCode ?? '?');
    bump(t.bySituation, p.situationCode ?? '?');
    t.penalties++; t.pim += x.duration ?? 0;
    const diff = score[side] - score[side === 'H' ? 'A' : 'H'];
    if (x.typeCode === 'MIN' || x.typeCode === 'BEN') bump(t.minorsByState, diff > 0 ? 'lead' : diff < 0 ? 'trail' : 'tied');
    if (x.committedByPlayerId) pimBy.set(x.committedByPlayerId, (pimBy.get(x.committedByPlayerId) ?? 0) + (x.duration ?? 0));
    if (x.descKey === 'fighting') {
      fights++;
      bump(t.fights.byPeriod, period, 0.5);
      bump(t.fights.byScoreDiff, String(Math.min(4, Math.abs(diff))), 0.5);
      if (x.committedByPlayerId) fightsBy.set(x.committedByPlayerId, (fightsBy.get(x.committedByPlayerId) ?? 0) + 1);
    }
    if (period === '3') {
      const fam = x.descKey === 'fighting' ? 'fight' : x.typeCode === 'MIS' ? 'misconduct' : String(x.descKey).startsWith('roughing') ? 'roughing' : x.typeCode === 'MIN' || x.typeCode === 'BEN' ? 'minor' : 'other';
      bump2(t.third.calls, fam, gap());
    }
    const m = `${period}|${p.timeInPeriod}`;
    if (!moments.has(m)) moments.set(m, { H: [], A: [] });
    moments.get(m)[side].push(`${x.descKey}:${x.typeCode}${x.duration}`);
  }
  for (const [k, m] of moments) {
    const sides = [m.H, m.A].map((a) => a.sort().join('+')).filter((s) => s !== '').sort();
    const sig = sides.join(' vs ');
    t.groups[sig] ??= { n: 0, p: [0, 0, 0, 0] };
    t.groups[sig].n++;
    t.groups[sig].p[Math.min(4, Number(k.split('|')[0])) - 1]++;
  }
  t.fights.total += fights / 2;
  if (fights > 0) { t.fights.games++; bump(t.fights.perGame, String(Math.round(fights / 2))); }
  if (i % 100 === 0) console.log(i, t.games, t.penalties);
  sleep(60);
}
t.players.fights = [...fightsBy.values()].sort((a, b) => b - a);
const pims = [...pimBy.values()].sort((a, b) => b - a);
t.players.pimTop = pims.slice(0, 60);
t.players.withPim = pims.length;
const sorted = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => (b[1].n ?? b[1]) - (a[1].n ?? a[1])));
t.byType = sorted(t.byType); t.groups = sorted(t.groups); t.bySituation = sorted(t.bySituation);
writeFileSync(out, JSON.stringify(t, null, 1) + '\n');
console.log('done', t.games, t.penalties, t.failed.length);
