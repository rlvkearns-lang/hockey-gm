/**
 * Finds games worth a screenshot: plays a season for a team and a seed, and lists the user's games that have a fight, a
 * misconduct, an ejection, a penalty shot, with each call's wording. Usage: tsx apps/game/scripts/find-games.ts [CLUB] [seed...]
 */
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import { createHandler } from '../src/worker';

const [club = 'COL', ...seeds] = process.argv.slice(2);
for (const seed of (seeds.length > 0 ? seeds : ['1', '2', '3']).map(Number)) {
  const hd = createHandler(undefined, leagueJson as unknown as LeagueFile);
  const post = () => {};
  hd.handle({ id: 1, type: 'new', club, seed } as never, post);
  hd.handle({ id: 2, type: 'sim', stop: 'seasonEnd' } as never, post);
  const st = hd.state()!;
  const calls = new Map<string, number>();
  for (const s of st.schedule) {
    const rec = st.results[s.id];
    if (rec === undefined || rec.trimmed === true) continue;
    const pens = rec.result.penalties;
    for (const p of pens) calls.set(`${p.kind ?? '-'}|${p.call}|${p.minutes}`, (calls.get(`${p.kind ?? '-'}|${p.call}|${p.minutes}`) ?? 0) + 1);
    const fights = pens.filter((p) => p.kind === 'fight').length;
    const kinds = new Set(pens.map((p) => p.kind));
    if (fights > 0 && (kinds.has('misconduct') || kinds.has('game')) && pens.some((p) => p.ejected || p.servedBy !== undefined)) console.log(`${club} seed ${seed} ${s.id} fights ${fights} kinds ${[...kinds].join(',')} ps ${rec.result.goals.some((g) => g.penaltyShot)}`);
  }
  if (seeds.length > 0 && process.env.CALLS) console.log([...calls].sort().map(([k, n]) => `${n}\t${k}`).join('\n'));
}
