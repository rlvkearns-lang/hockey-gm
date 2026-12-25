// Offline, display-only. Run node scripts/profile-archive.mjs [--check] from the repo root.
// Both CapWages snapshots must agree. The data starts at 2025-26, so a first
// visible season is not evidence of a signing date or the length of a deal.
import { readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const league = read('packages/data/league.json');
const root = 'data/nhl/2026-12-05';
assert.equal(league.snapshot, '2026-12-05');
const normalize = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
const career = read('packages/data/careers.json').players;
const current = new Map(['skater', 'goalie'].flatMap(group =>
  read(root + '/' + group + '-summary.json').map(r => [r.playerId, r.teamAbbrevs])));
const teams = new Map(league.clubs.map(t => [normalize(t.name), t.id]));
const sources = new Map(teams);
for (const { id } of league.clubs) {
  sources.set(normalize(id), id);
  const city = normalize(read(root + '/cap/' + id + '.json').team.city);
  if (city !== 'new york') sources.set(city, id);
}

// Some roster notes still describe an earlier team's acquisition. Require
// the destination in the season of the trade and exclude intervening teams.
// Roster changes alone can never create a trade.
function corroborated(id, {date, from, to}) {
  const year = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 6 ? 1 : 0);
  const seasons = [...(career[id]?.r ?? []), [2026, current.get(id)]].filter(([y]) => y >= year);
  const [first, ...later] = seasons;
  return first[0] === year && [to, from + ',' + to].includes(first[1])
    && later.every(([, team]) => team === to);
}

function trade(p, to) {
  if (p.acquired !== 'Trade') return;
  const text = normalize(p.acquisitionDetails ?? '');
  const dates = [...text.matchAll(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?) (\d{1,2}) (20\d\d)\b/g)];
  if (dates.length !== 1) return;
  const [, month, day, year] = dates[0];
  const m = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(month.slice(0, 3)) + 1;
  const date = new Date(Date.UTC(+year, m - 1, +day)).toISOString().slice(0, 10);
  if (Number(date.slice(-2)) !== +day || date > league.snapshot) return;
  const parts = text.split(/\bfrom (?:the )?/);
  if (parts.length !== 2) return;
  // Accept an explicit "From X ..." roster entry, or a named team acquiring
  // this player from X. Reject multi-hop descriptions and picks alone.
  const [before, after] = parts;
  if (!/^(?:(?:acquired|traded|via trade) )?$/.test(before)) {
    const target = normalize(league.clubs.find(c => c.id === to).name);
    const name = normalize(p.name.split(', ').reverse().join(' '));
    if (!before.replace(/^the /, '').startsWith(target + ' acquire') || !before.includes(name + ' ')) return;
  }
  const from = [...sources].find(([key]) => after === key || after.startsWith(key + ' '))?.[1];
  if (from && from !== to) return { date, from, to };
}

function contract(p) {
  const years = p.contracts.flatMap(c => c.details.filter(y => y.season === '2025-26')
    .map(y => ({ signedBy: teams.get(normalize(c.signingTeam ?? '')), capHit: Number(String(y.capHit).replace(/[$,]/g, '')) })));
  if (years.length === 1 && years[0].signedBy && Number.isSafeInteger(years[0].capHit) && years[0].capHit > 0) return years[0];
}

function records(path, team, roster) {
  const rows = Object.values(read(path).data.roster).flat();
  const result = new Map();
  for (const p of rows) {
    if (p.currentTeamTricode !== team || !p.born || !p.name.includes(', ')) continue;
    const birth = new Date(p.born + ' UTC');
    if (!Number.isFinite(+birth)) continue;
    const matches = roster.filter(r => r.birthDate === birth.toISOString().slice(0, 10)
      && normalize(r.lastName.default + ', ' + r.firstName.default) === normalize(p.name));
    if (matches.length !== 1) continue;
    const id = matches[0].id;
    assert(!result.has(id));
    result.set(id, { trade: trade(p, team), contract: contract(p) });
  }
  return result;
}

const archive = {};
for (const {id, players} of league.clubs) {
  const roster = Object.values(read(root + '/roster-' + id + '.json')).flat();
  const first = records(root + '/cap/' + id + '.json', id, roster);
  const second = records('data/contracts/2026-12-06/' + id + '.json', id, roster);
  for (const {nhlId} of players) {
    if (!first.has(nhlId) || !second.has(nhlId)) continue;
    const entry = {};
    for (const field of ['trade', 'contract']) {
      const value = first.get(nhlId)[field];
      if (field === 'trade' && value && !corroborated(nhlId, value)) continue;
      if (value && JSON.stringify(value) === JSON.stringify(second.get(nhlId)[field])) entry[field] = value;
    }
    if (!Object.keys(entry).length) continue;
    assert(!archive[nhlId]);
    archive[nhlId] = entry;
  }
}
const path = 'apps/game/src/profile-archive.json';
const json = '{\n' + Object.entries(archive).map(([id, data]) => '  "' + id + '": ' + JSON.stringify(data)).join(',\n') + '\n}\n';
if (process.argv.includes('--check')) assert.equal(readFileSync(path, 'utf8'), json);
else writeFileSync(path, json);
console.log(Object.keys(archive).length, 'profiles,', Object.values(archive).filter(x => x.trade).length, 'trades,',
  Object.values(archive).filter(x => x.contract).length, 'contract seasons');
