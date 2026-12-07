// Every club's contracts from capwages.com team pages (robots.txt allows /teams/), one request every 2 seconds.
//
//   node scripts/fetch-contracts.mjs [out-root=data/contracts] [teams-file=data/nhl/2026-12-05/teams.json] [date=today]
//
// Writes <out-root>/<date>/<TRICODE>.json: { team, data: { roster, inactive, "non-roster", "dead cap" }, teamSummary,
// seasons, draftPicks, reserves, ahlClub } from the page's __NEXT_DATA__ pageProps, with every money string
// ("$11,600,000") turned into whole dollars. The build (packages/data) reads only these files, never the network.
// A generic client name, no personal details; a failed request is retried (3 tries); a page whose shape differs is an error.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';

const outRoot = process.argv[2] ?? 'data/contracts';
const teamsFile = process.argv[3] ?? 'data/nhl/2026-12-05/teams.json';
const date = process.argv[4] ?? new Date().toISOString().slice(0, 10);
const UA = 'hockey-sim-reference';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => new Promise((resolve) => {
  execFile('curl', ['-sL', '-m', '60', '-A', UA, '-w', '\n%{http_code}', url], { maxBuffer: 1 << 28 }, (err, out) => {
    if (err) { resolve({ status: 0, body: '' }); return; }
    const i = out.lastIndexOf('\n');
    resolve({ status: Number(out.slice(i + 1)), body: out.slice(0, i) });
  });
});

/** "$11,600,000" -> 11600000, recursively; every other value as it is. */
export function wholeDollars(x) {
  if (typeof x === 'string') {
    const m = /^-?\$[\d,]+(\.\d+)?$/.exec(x.trim());
    return m ? Math.round(Number(x.replace(/[$,]/g, ''))) : x;
  }
  if (Array.isArray(x)) return x.map(wholeDollars);
  if (x !== null && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, wholeDollars(v)]));
  return x;
}

const slugOf = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.']/g, '').replace(/\s+/g, '_');

async function page(slug) {
  let last = '';
  for (let tries = 0; tries < 3; tries++) {
    const r = await get(`https://capwages.com/teams/${slug}`);
    if (r.status === 200) {
      const m = r.body.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
      if (m) return JSON.parse(m[1]).props.pageProps;
      last = 'no __NEXT_DATA__';
    } else last = `HTTP ${r.status}`;
    await sleep(4000);
  }
  throw new Error(`${slug}: ${last}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const teams = JSON.parse(readFileSync(teamsFile, 'utf8')).teams;
  const dir = `${outRoot}/${date}`;
  mkdirSync(dir, { recursive: true });
  let bad = 0;
  for (const t of teams) {
    try {
      const p = await page(slugOf(t.name));
      const d = p.data ?? {};
      if (!d.roster || !d['dead cap'] || !p.teamSummary?.capHit || !p.seasons) throw new Error('page shape differs: missing roster, dead cap, teamSummary or seasons');
      const { logo: _logo, ...team } = p.teamMetadata ?? {};
      const out = wholeDollars({ team, data: { roster: d.roster, inactive: d.inactive ?? [], 'non-roster': d['non-roster'] ?? [], 'dead cap': d['dead cap'] }, teamSummary: p.teamSummary, seasons: p.seasons, draftPicks: p.draftPicks ?? [], reserves: p.reserves ?? [], ahlClub: p.ahlClub ?? null });
      writeFileSync(`${dir}/${t.abbrev}.json`, JSON.stringify(out));
      console.log(`${t.abbrev}: cap hit ${out.teamSummary.capHit.total}, space ${out.teamSummary.capSpace}`);
    } catch (e) { bad++; console.log(`${t.abbrev} FAILED ${String(e).slice(0, 150)}`); }
    await sleep(2000);
  }
  if (bad > 0) process.exit(1);
}
