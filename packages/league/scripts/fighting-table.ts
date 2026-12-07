/** Rewrites src/fighting-table.json from the league file: the sorted fighting ratings of its forwards and defencemen. */
import { writeFileSync, readFileSync } from 'node:fs';
import { groupOf } from '@hockey/engine/src/styles';

const file = JSON.parse(readFileSync(new URL('../../data/league.json', import.meta.url), 'utf8')) as { clubs: { players: { position: string; attrs: { fighting: number } }[] }[] };
const skaters = file.clubs.flatMap((c) => c.players).filter((p) => p.position !== 'G');
const of = (g: 'F' | 'D') => skaters.filter((p) => groupOf(p.position as never) === g).map((p) => p.attrs.fighting).sort((a, b) => a - b);
const out = { F: of('F'), D: of('D') };
writeFileSync(new URL('../src/fighting-table.json', import.meta.url), JSON.stringify(out));
console.log(`forwards ${out.F.length}, defencemen ${out.D.length}`);
