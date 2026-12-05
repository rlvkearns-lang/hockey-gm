import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const out = process.argv[2], season = process.argv[3];
mkdirSync(out, { recursive: true });
const get = (url) => execFileSync('curl', ['-sL', '-m', '60', '-A', 'Mozilla/5.0 hockey-sim-personal', url], { maxBuffer: 1 << 28 }).toString('utf8');
for (const [kind, name] of [['skater','summary'],['skater','realtime'],['skater','timeonice'],['skater','faceoffpercentages'],['skater','penalties'],['goalie','summary']]) {
  const rows = [];
  for (let start = 0; ; start += 100) {
    const d = JSON.parse(get(`https://api.nhle.com/stats/rest/en/${kind}/${name}?isAggregate=false&isGame=false&start=${start}&limit=100&cayenneExp=seasonId=${season}%20and%20gameTypeId=2`));
    rows.push(...d.data); if (rows.length >= d.total || d.data.length === 0) break;
  }
  writeFileSync(`${out}/${kind}-${name}.json`, JSON.stringify(rows)); console.log(kind, name, rows.length);
}
