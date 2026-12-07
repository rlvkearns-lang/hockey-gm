// One-off snapshot of the real league: NHL stats service + CapWages team pages.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const out = process.argv[2];
const UA = 'Mozilla/5.0 (X11; Linux x86_64) hockey-sim-personal';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => execFileSync('curl', ['-sL', '-m', '60', '-A', UA, url], { maxBuffer: 1 << 28 }).toString('utf8');
const save = (name, obj) => writeFileSync(`${out}/${name}`, JSON.stringify(obj));
const log = [];
const standings = JSON.parse(get('https://api-web.nhle.com/v1/standings/now'));
save('standings.json', standings);
const season = standings.standings[0].seasonId;
const teams = standings.standings.map((t) => ({ abbrev: t.teamAbbrev.default, name: t.teamName.default, conference: t.conferenceName, division: t.divisionName }));
save('teams.json', { season, fetched: new Date().toISOString(), teams });
log.push(`season ${season}, ${teams.length} teams`);
async function report(kind, name) {
  const rows = [];
  for (let start = 0; ; start += 100) {
    const u = `https://api.nhle.com/stats/rest/en/${kind}/${name}?isAggregate=false&isGame=false&start=${start}&limit=100&cayenneExp=seasonId=${season}%20and%20gameTypeId=2`;
    const d = JSON.parse(get(u));
    rows.push(...d.data);
    if (rows.length >= d.total || d.data.length === 0) break;
    await sleep(400);
  }
  save(`${kind}-${name}.json`, rows); log.push(`${kind}/${name}: ${rows.length}`);
}
for (const n of ['summary', 'realtime', 'bios', 'faceoffpercentages', 'timeonice', 'penalties', 'puckPossessions']) { try { await report('skater', n); } catch (e) { log.push(`skater/${n} FAILED ${String(e).slice(0, 120)}`); } }
for (const n of ['summary', 'bios', 'advanced']) { try { await report('goalie', n); } catch (e) { log.push(`goalie/${n} FAILED ${String(e).slice(0, 120)}`); } }
for (const t of teams) {
  try { save(`roster-${t.abbrev}.json`, JSON.parse(get(`https://api-web.nhle.com/v1/roster/${t.abbrev}/current`))); } catch (e) { log.push(`roster ${t.abbrev} FAILED`); }
  await sleep(300);
}
mkdirSync(`${out}/cap`, { recursive: true });
for (const t of teams) {
  const slug = t.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.']/g, '').replace(/\s+/g, '_');
  try {
    const html = get(`https://capwages.com/teams/${slug}`);
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
    const p = JSON.parse(m[1]).props.pageProps;
    save(`cap/${t.abbrev}.json`, { team: p.teamMetadata, data: p.data, teamSummary: p.teamSummary, draftPicks: p.draftPicks, reserves: p.reserves, seasons: p.seasons, ahlClub: p.ahlClub });
    log.push(`cap ${t.abbrev}: ${p.draftPicks?.length} picks`);
  } catch (e) { log.push(`cap ${t.abbrev} (${slug}) FAILED ${String(e).slice(0, 100)}`); }
  await sleep(2500);
}
writeFileSync(`${out}/fetch-log.txt`, log.join('\n') + '\n');
console.log(log.join('\n'));
