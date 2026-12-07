/**
 * The off-season (#/offseason): the season just ended (champion over finalist, the team's year), who retired, who rose and
 * fell, the team's new players and re-signings, and the button that begins the next season. Labels and numbers only.
 */
import { money, splitClub } from '../format';
import type { OffseasonView } from '../protocol';
import type { App } from './app';
import { chip, clubLink, h, kv, playerLink, potStars, section } from './dom';
import { sortableTable, type Column } from './table';

type Retired = OffseasonView['retired'][number];
type Rookie = OffseasonView['rookies'][number];
type Mover = OffseasonView['risers'][number];

const none = () => h('p', { class: 'empty' }, '—');

/** Risers or fallers: name, from → to, and the mark in green or red. */
function movers(list: Mover[], dir: 'up' | 'down'): HTMLElement {
  if (list.length === 0) return none();
  return h('ul', { class: `os-movers os-${dir === 'up' ? 'risers' : 'fallers'}` }, ...list.map((m) => h('li', null,
    h('span', { class: `mark ${dir}`, 'aria-hidden': 'true' }, dir === 'up' ? '▲' : '▼'),
    h('span', { class: 'nm' }, playerLink(m.id, m.name)),
    h('span', { class: `mv num ${dir}` }, `${m.from} → ${m.to}`))));
}

function retiredTable(list: Retired[], label?: string): HTMLElement {
  const stat = (key: string, text: string, title: string, f: (l: NonNullable<Retired['last']>) => number, extra?: string): Column<Retired> => ({
    key, label: text, title, value: (r) => (r.last === undefined ? 0 : f(r.last)), last: (r) => r.last === undefined,
    render: (r) => (r.last === undefined ? '' : f(r.last)), ...(extra === undefined ? {} : { class: extra }),
  });
  const cols: Column<Retired>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
    { key: 'team', label: 'Team', value: (r) => r.club, align: 'left', render: (r) => clubLink(r.club) },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left' },
    { key: 'age', label: 'Age', value: (r) => r.age },
    { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, class: 'strong' },
    stat('gp', 'GP', 'Games played', (l) => l.gp),
    stat('g', 'G', 'Goals', (l) => l.g),
    stat('a', 'A', 'Assists', (l) => l.a),
    stat('p', 'P', 'Points', (l) => l.p, 'strong'),
  ];
  // Points first, then goals, then name (the table keeps this order for ties); a man with no recorded season goes last.
  const ordered = list.slice().sort((x, y) => (x.last === undefined ? 1 : 0) - (y.last === undefined ? 1 : 0)
    || (y.last?.p ?? 0) - (x.last?.p ?? 0) || (y.last?.g ?? 0) - (x.last?.g ?? 0) || x.name.localeCompare(y.name));
  return sortableTable<Retired>(cols, ordered, { class: 'compact os-retired', sort: { key: 'p', desc: true }, rowClass: (r) => (r.mine ? 'mine' : ''), ...(label === undefined ? {} : { group: () => label, groupLabel: (k: string, n: number) => `${k} \u00B7 ${n}` }) });
}

/** The user's men first and open; the league's behind a heading that opens (there are about a hundred). */
function retiredBlock(list: Retired[]): HTMLElement | HTMLElement[] {
  if (list.length === 0) return none();
  const mine = list.filter((r) => r.mine), rest = list.filter((r) => !r.mine);
  return [
    mine.length === 0 ? null : retiredTable(mine, 'YOUR TEAM') as HTMLElement,
    rest.length === 0 ? null : h('details', { class: 'os-league' }, h('summary', null, `LEAGUE \u00B7 ${rest.length}`), retiredTable(rest)),
  ].filter((x): x is HTMLElement => x !== null);
}

function rookieTable(list: Rookie[]): HTMLElement {
  if (list.length === 0) return none();
  const cols: Column<Rookie>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
    { key: 'age', label: 'Age', value: (r) => r.age },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left' },
    { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, class: 'strong' },
    { key: 'pot', label: 'POT', title: 'Potential', value: (r) => r.potential.stars, render: (r) => potStars(r.potential.stars, r.potential) },
  ];
  return sortableTable<Rookie>(cols, list, { class: 'compact os-rookies' });
}

function resignedTable(list: OffseasonView['resigned']): HTMLElement {
  if (list.length === 0) return none();
  type R = OffseasonView['resigned'][number];
  const cols: Column<R>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
    { key: 'years', label: 'Years', value: (r) => r.years },
    { key: 'cap', label: 'Cap hit', value: (r) => r.capHit, render: (r) => money(r.capHit) },
  ];
  return sortableTable<R>(cols, list, { class: 'compact os-resigned' });
}

export async function offseasonPage(app: App, root: HTMLElement): Promise<void> {
  const v: OffseasonView = await app.client.get({ kind: 'offseason' });
  const start = () => h('button', { type: 'button', class: 'primary big os-start', onclick: () => { void app.startSeason(); } }, `Start ${v.next}`);
  const nick = (c: { id: string; name: string }) => splitClub(c.name).nick;

  const head = h('header', { class: 'os-head' },
    h('div', { class: 'mono-line' }, `${v.season} · Champion`),
    h('h1', { class: 'os-title' },
      h('span', { class: 'os-champ' }, chip(v.champion.id), ' ', nick(v.champion)),
      h('span', { class: 'pre' }, 'over'),
      h('span', { class: 'os-finalist' }, chip(v.finalist.id), ' ', nick(v.finalist))));

  const mine = section('Your team',
    h('div', { class: 'kvs' }, kv('Record', v.club.record), kv('Place', v.club.rank), kv('Playoffs', v.club.playoffs)));

  const retired = section('Retired', retiredBlock(v.retired),
    v.holes.length === 0 ? null : h('div', { class: 'os-holes' },
      h('h3', null, 'Lineup'),
      h('ul', { class: 'plain' }, ...v.holes.map((x) => h('li', null, x))),
      h('p', { class: 'more' }, h('a', { href: '#/lines' }, 'Lineup'))));

  root.append(head, mine, retired,
    h('div', { class: 'os-two' }, section('Risers', movers(v.risers, 'up')), section('Fallers', movers(v.fallers, 'down'))),
    section('New players', rookieTable(v.rookies)),
    section('Re-signed', resignedTable(v.resigned)),
    h('div', { class: 'os-foot' }, start()));
}
