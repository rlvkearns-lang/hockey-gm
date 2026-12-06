/**
 * Playoffs (#/playoffs): the bracket by conference, round by round, with series scores; each series links to its games
 * (#/playoffs/<series id>). Before the playoffs: who would be in if the season ended today, the first-round matchups
 * that would make, and the closest clubs out.
 */
import { signed } from '../format';
import type { PlayoffsView, SeriesView } from '../protocol';
import type { App } from './app';
import { chip, clubLink, clubName, h, section } from './dom';
import { scoreboard } from './games';
import { sortableTable } from './table';

const roundName = (r: number, rounds: number, nhl: boolean) =>
  r === rounds ? 'Final' : nhl && r === rounds - 1 ? 'Conference final' : nhl && r === rounds - 2 ? 'Second round' : r === 1 ? 'First round' : `Round ${r}`;

function seriesCard(s: SeriesView, me: string | undefined, link: boolean): HTMLElement {
  const team = (id: string, seed: string, wins: number) => h('div', { class: `ser-team${s.winner === id ? ' won' : s.winner !== null ? ' lost' : ''}${id === me ? ' mine' : ''}` },
    h('span', { class: 'seed muted' }, seed), chip(id), h('span', { class: 'club-name' }, clubName(id)), h('span', { class: 'wins num' }, link ? wins : ''));
  const body = [team(s.high, s.highSeed, s.winsHigh), team(s.low, s.lowSeed, s.winsLow), link ? h('div', { class: 'ser-status muted small' }, s.status) : null];
  return link
    ? h('a', { class: 'series', href: `#/playoffs/${s.id}`, 'aria-label': `${clubName(s.high)} against ${clubName(s.low)}: ${s.status}` }, ...body)
    : h('div', { class: 'series' }, ...body);
}

export async function playoffsPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const v: PlayoffsView = await app.client.get({ kind: 'playoffs' });
  const me = app.summary?.userClub;
  const nhl = v.format === 'nhl';

  if (args[0] !== undefined && v.started) {
    const s = v.series.find((x) => x.id === args[0]);
    if (s !== undefined) {
      root.append(h('p', { class: 'back' }, h('a', { href: '#/playoffs' }, '‹ The bracket')),
        h('h1', null, `${roundName(s.round, v.rounds, nhl)}: ${clubName(s.high)} v ${clubName(s.low)}`),
        h('p', { class: 'rec-line' }, h('b', null, s.status), s.conference ? ` · ${s.conference} Conference` : ''),
        s.games.length === 0 ? h('p', { class: 'muted' }, 'No games yet.') : h('div', { class: 'scores' }, ...s.games.map((g) => scoreboard(g, me))));
      return;
    }
  }

  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Playoffs')));
  if (!v.started) {
    root.append(h('p', { class: 'lede' }, 'The playoffs start after the regular season. If it ended today:'));
    for (const c of v.picture ?? []) {
      const series = v.series.filter((s) => s.conference === c.conference || c.conference === 'League');
      const cols = [
        { key: 'rank', label: '#', value: (r: (typeof c.in)[number]) => (nhl ? r.conferenceRank : r.leagueRank) },
        { key: 'club', label: 'Club', value: (r: (typeof c.in)[number]) => r.name, align: 'left' as const, render: (r: (typeof c.in)[number]) => clubLink(r.club, true) },
        { key: 'place', label: 'Place', value: (r: (typeof c.in)[number]) => (r.place === 'division' ? `${r.division} ${r.divisionRank}` : r.place === 'wildcard' ? `Wild card ${r.wildcardRank}` : r.place === 'top16' ? 'In' : 'Out'), align: 'left' as const },
        { key: 'gp', label: 'GP', value: (r: (typeof c.in)[number]) => r.gp },
        { key: 'pts', label: 'PTS', value: (r: (typeof c.in)[number]) => r.pts, class: 'strong' },
        { key: 'diff', label: 'DIFF', value: (r: (typeof c.in)[number]) => r.diff, render: (r: (typeof c.in)[number]) => signed(r.diff) },
      ];
      root.append(h('h2', { class: 'conf' }, nhl ? `${c.conference} Conference` : 'League'),
        h('div', { class: 'box-grid' },
          section('First round if it ended today', h('div', { class: 'round-list' }, ...series.map((s) => seriesCard(s, me, false)))),
          section('In, and the closest out',
            sortableTable(cols, c.in, { class: 'compact', rowClass: (r) => (r.club === me ? 'mine' : '') }),
            c.out.length > 0 ? h('h3', null, 'Out') : null,
            c.out.length > 0 ? sortableTable(cols, c.out, { class: 'compact', rowClass: (r) => (r.club === me ? 'mine' : 'upcoming') }) : null)));
    }
    return;
  }

  if (v.champion !== null) root.append(h('p', { class: 'champion' }, chip(v.champion), ` ${clubName(v.champion)} win the championship`));
  const groups = nhl ? [...new Set(v.series.filter((s) => s.conference !== null).map((s) => s.conference!))].sort() : [null];
  const bracket = h('div', { class: 'bracket' });
  for (const conf of groups) {
    const rounds = h('div', { class: 'rounds' });
    for (let r = 1; r < (nhl ? v.rounds : v.rounds + 1); r++) {
      const list = v.series.filter((s) => s.round === r && (conf === null || s.conference === conf));
      rounds.append(h('div', { class: 'round' }, h('h3', null, roundName(r, v.rounds, nhl)),
        list.length === 0 ? h('p', { class: 'muted small tbd' }, 'To come') : h('div', { class: 'round-list' }, ...list.map((s) => seriesCard(s, me, true)))));
    }
    bracket.append(section(conf === null ? 'Bracket' : `${conf} Conference`, rounds));
  }
  if (nhl) {
    const final = v.series.filter((s) => s.round === v.rounds);
    bracket.append(section('Final', final.length === 0 ? h('p', { class: 'muted small' }, 'The two conference winners meet in the final.') : h('div', { class: 'round-list' }, ...final.map((s) => seriesCard(s, me, true)))));
  }
  root.append(bracket);
}
