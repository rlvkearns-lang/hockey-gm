/** Standings: by division, the wild card races, or the whole league. Every table sorts; the user's club is marked. */
import type { StandingRow } from '@hockey/league';
import { pct3, signed } from '../format';
import type { StandingsView } from '../protocol';
import type { App } from './app';
import { chip, clubHref, h } from './dom';
import { sortableTable, type Column } from './table';

const MODES = [['division', 'Division'], ['wildcard', 'Wild card'], ['league', 'League']] as const;

function columns(rank: (r: StandingRow) => number, rankTitle: string): Column<StandingRow>[] {
  return [
    { key: 'rank', label: '#', title: rankTitle, value: rank, ascFirst: true },
    { key: 'club', label: 'Club', value: (r) => r.name, align: 'left', class: 'club-col', render: (r) => h('span', { class: 'club' }, h('a', { href: clubHref(r.club), class: 'club clink' }, chip(r.club), h('span', { class: 'club-name' }, r.name)), r.place !== null ? h('span', { class: 'clinch', title: r.place === 'wildcard' ? 'In a wild-card place' : 'In a playoff place' }, r.place === 'wildcard' ? 'wc' : '') : null) },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp },
    { key: 'w', label: 'W', title: 'Wins', value: (r) => r.w },
    { key: 'l', label: 'L', title: 'Regulation losses', value: (r) => r.l },
    { key: 'otl', label: 'OT', title: 'Overtime and shootout losses', value: (r) => r.otl },
    { key: 'pts', label: 'PTS', title: 'Points', value: (r) => r.pts, class: 'strong' },
    { key: 'pct', label: 'P%', title: 'Points percentage', value: (r) => r.pointsPct, render: (r) => pct3(r.pointsPct) },
    { key: 'rw', label: 'RW', title: 'Regulation wins', value: (r) => r.rw },
    { key: 'row', label: 'ROW', title: 'Regulation and overtime wins', value: (r) => r.row },
    { key: 'gf', label: 'GF', title: 'Goals for', value: (r) => r.gf },
    { key: 'ga', label: 'GA', title: 'Goals against', value: (r) => r.ga },
    { key: 'diff', label: 'DIFF', title: 'Goal difference', value: (r) => r.diff, render: (r) => signed(r.diff) },
    { key: 'home', label: 'Home', title: 'Home record', value: (r) => r.home, align: 'right', sortable: false },
    { key: 'away', label: 'Away', title: 'Away record', value: (r) => r.away, align: 'right', sortable: false },
    { key: 'l10', label: 'L10', title: 'Last ten games', value: (r) => r.last10, align: 'right', sortable: false },
    { key: 'strk', label: 'STRK', title: 'Streak', value: (r) => r.streak, align: 'right', sortable: false },
  ];
}

export async function standingsPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const v: StandingsView = await app.client.get({ kind: 'standings' });
  const me = app.summary?.userClub;
  const nhl = v.format === 'nhl';
  const mode = MODES.some(([m]) => m === args[0]) && (nhl || args[0] === 'league') ? args[0]! : nhl ? 'division' : 'league';
  const rowClass = (cut: (r: StandingRow) => boolean) => (r: StandingRow) => [r.club === me ? 'mine' : '', cut(r) ? 'cut' : ''].join(' ').trim();
  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Standings views' }, ...MODES.filter(([m]) => nhl || m === 'league').map(([m, label]) =>
    h('a', { href: `#/standings/${m}`, 'aria-current': m === mode ? 'page' : null }, label)));
  const body = h('div', { class: 'standings' });

  if (mode === 'league') {
    body.append(sortableTable(columns((r) => r.leagueRank, 'League rank'), v.rows, { rowClass: rowClass((r) => !nhl && r.place !== null && v.rows[r.leagueRank]?.place === null) }));
  } else {
    for (const conf of v.conferences) {
      const cards: HTMLElement[] = [];
      if (mode === 'division') {
        for (const div of conf.divisions) {
          const rows = v.rows.filter((r) => r.division === div);
          cards.push(h('section', { class: 'panel flush' }, h('h3', null, `${div} Division`), sortableTable(columns((r) => r.divisionRank, 'Division rank'), rows, { rowClass: rowClass((r) => r.divisionRank === 3) })));
        }
      } else {
        for (const div of conf.divisions) {
          const rows = v.rows.filter((r) => r.division === div && r.place === 'division');
          cards.push(h('section', { class: 'panel flush' }, h('h3', null, `${div} Division`), sortableTable(columns((r) => r.divisionRank, 'Division rank'), rows, { rowClass: rowClass(() => false) })));
        }
        const wc = v.rows.filter((r) => r.conference === conf.name && r.wildcardRank !== null).sort((a, b) => a.wildcardRank! - b.wildcardRank!);
        cards.push(h('section', { class: 'panel flush' }, h('h3', null, 'Wild card'), sortableTable(columns((r) => r.wildcardRank ?? 0, 'Wild-card rank'), wc, { rowClass: rowClass((r) => r.wildcardRank === 2) })));
      }
      body.append(h('h2', { class: 'conf' }, `${conf.name} Conference`), ...cards);
    }
  }
  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Standings'), tabs),
    body,
    h('p', { class: 'muted small legend' }, '2026-27: 84 games a club. 2 points a win, 1 for an overtime or shootout loss. Ties: points %, regulation wins, ROW, wins, head-to-head, goal difference, goals for. A line marks the playoff cut', nhl ? '; wc: in a wild-card place.' : '.'),
  );
}
