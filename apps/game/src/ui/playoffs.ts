/**
 * Playoffs (#/playoffs): the bracket by conference, round by round, with series scores; each series links to its games
 * (#/playoffs/<series id>). Before the playoffs: who would be in if the season ended today, the first-round matchups
 * that would make, and the closest clubs out.
 */
import { signed } from '../format';
import type { PlayoffsView, SeriesView } from '../protocol';
import type { App } from './app';
import { chip, clubHref, clubLink, clubName, clubTag, h, section, shortName, teamHeading } from './dom';
import { scoreboard } from './games';
import { logoMark } from './logos';
import { sortableTable } from './table';

const roundName = (r: number, rounds: number, nhl: boolean) =>
  r === rounds ? 'Final' : nhl && r === rounds - 1 ? 'Conference final' : nhl && r === rounds - 2 ? 'Second round' : r === 1 ? 'First round' : `Round ${r}`;

function seriesCard(s: SeriesView, me: string | undefined, link: boolean): HTMLElement {
  const team = (id: string, seed: string, wins: number) => h('div', { class: `ser-team${s.winner === id ? ' won' : s.winner !== null ? ' lost' : ''}${id === me ? ' mine' : ''}` },
    h('span', { class: 'seed muted' }, seed), chip(id), h('span', { class: 'club-name', title: clubName(id) }, shortName(id)), link ? h('span', { class: 'wins num' }, wins) : null);
  const body = [team(s.high, s.highSeed, s.winsHigh), team(s.low, s.lowSeed, s.winsLow), link ? h('div', { class: 'ser-status muted small' }, s.status) : null];
  return link
    ? h('a', { class: 'series', href: `#/playoffs/${s.id}`, 'aria-label': `${clubName(s.high)} against ${clubName(s.low)}: ${s.status}` }, ...body)
    : h('div', { class: 'series' }, ...body);
}

export async function playoffsPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const v: PlayoffsView = await app.client.get({ kind: 'playoffs' });
  const me = app.summary?.userClub;
  const nhl = v.format === 'nhl';

  const conferenceHref = (name: string) => '#/playoffs/conference/' + encodeURIComponent(name);
  if (args[0] !== undefined && v.started) {
    const s = v.series.find((x) => x.id === args[0]);
    if (s !== undefined) {
      root.append(h('p', { class: 'back' }, h('a', { href: s.conference ? conferenceHref(s.conference) : '#/playoffs' }, '‹ The bracket')),
        h('div', { class: 'series-head' },
          h('div', { class: 'mono-line' }, roundName(s.round, v.rounds, nhl), s.conference ? ` · ${s.conference} Conference` : ''),
          h('h1', null, h('span', { class: 'fin' }, logoMark(s.high, 'l'), h('span', null, clubName(s.high))),
            h('span', { class: 'series-count num', 'aria-label': s.status }, `${s.winsHigh} – ${s.winsLow}`),
            h('span', { class: 'fin' }, logoMark(s.low, 'l'), h('span', null, clubName(s.low)))),
          h('b', null, s.status)),
        s.games.length === 0 ? h('p', { class: 'muted' }, 'No games yet.') : h('div', { class: 'scores' }, ...s.games.map((g) => scoreboard(g, me))));
      return;
    }
  }

  const groups = v.started
    ? [...new Set(v.series.flatMap(s => s.conference === null ? [] : [s.conference]))].sort()
    : (v.picture ?? []).map(c => c.conference);
  const own = me ? clubTag(me)?.conference : undefined;
  const selected = nhl ? groups.find(name => args[0] === 'conference' && encodeURIComponent(name) === args[1])
    ?? groups.find(name => name === own) ?? groups[0] : undefined;
  root.append(teamHeading('Playoffs', app.summary));
  if (nhl && groups.length > 1) {
    root.append(h('nav', { class: 'tabs season-tabs', 'aria-label': 'Conference' },
      ...groups.map(name => h('a', { href: conferenceHref(name), 'aria-current': name === selected ? 'page' : null }, name))));
  }
  if (!v.started) {
    for (const c of v.picture ?? []) {
      if (selected && selected !== c.conference) continue;
      const series = v.series.filter((s) => s.conference === c.conference || c.conference === 'League');
      const cols = [
        { key: 'rank', label: '#', title: nhl ? 'Conference rank' : 'League rank', value: (r: (typeof c.in)[number]) => (nhl ? r.conferenceRank : r.leagueRank) },
        { key: 'club', label: 'Team', class: 'po-team', value: (r: (typeof c.in)[number]) => r.name, align: 'left' as const,
          render: (r: (typeof c.in)[number]) => h('a', { class: 'club clink', href: clubHref(r.club), title: r.name, 'aria-label': r.name },
            chip(r.club), h('span', { class: 'club-name' }, shortName(r.club))) },
        { key: 'place', label: 'Place', class: 'po-place', align: 'left' as const,
          value: (r: (typeof c.in)[number]) => r.place === 'division' ? `${r.division === 'Metropolitan' ? 'Metro' : r.division} ${r.divisionRank}`
            : r.place === 'wildcard' ? `Wild card ${r.wildcardRank}` : r.place === 'top16' ? 'In' : 'Out' },
        { key: 'gp', label: 'GP', title: 'Games played', value: (r: (typeof c.in)[number]) => r.gp },
        { key: 'pts', label: 'PTS', title: 'Points', value: (r: (typeof c.in)[number]) => r.pts, class: 'strong' },
        { key: 'diff', label: 'DIFF', title: 'Goal difference', value: (r: (typeof c.in)[number]) => r.diff, render: (r: (typeof c.in)[number]) => signed(r.diff) },
      ];
      root.append(h('div', { class: 'po-picture' },
          section('Projected first round', h('div', { class: 'round-list' }, ...series.map((s) => seriesCard(s, me, false)))),
          section('Playoff race',
            sortableTable(cols, c.in, { class: 'compact', rowClass: (r) => (r.club === me ? 'mine' : '') }),
            c.out.length > 0 ? h('h3', null, 'Out') : null,
            c.out.length > 0 ? sortableTable(cols, c.out, { class: 'compact', rowClass: (r) => (r.club === me ? 'mine' : 'upcoming') }) : null)));
    }
    return;
  }

  const final = nhl ? v.series.find(s => s.round === v.rounds) : undefined;
  if (final || v.champion) {
    root.append(h('div', { class: 'po-final' },
      h('div', null, h('div', { class: 'mono-line' }, v.champion ? 'Champion' : 'Final'),
        v.champion ? h('div', { class: 'champion' }, clubLink(v.champion, true, 'l')) : null),
      final ? seriesCard(final, me, true) : null));
  }
  const rounds = h('div', { class: nhl ? 'rounds conference-rounds' : 'rounds' });
  for (let r = 1; r <= (nhl ? v.rounds - 1 : v.rounds); r++) {
    const list = v.series.filter(s => s.round === r && (!selected || s.conference === selected));
    rounds.append(h('div', { class: 'round' }, h('h2', null, roundName(r, v.rounds, nhl)),
      list.length === 0 ? h('p', { class: 'muted small tbd' }, 'To come') : h('div', { class: 'round-list' }, ...list.map((s) => seriesCard(s, me, true)))));
  }
  root.append(h('div', { class: 'bracket' }, rounds));
  if (nhl && !final) root.append(h('div', { class: 'mono-line final-pending' }, 'Final · To come'));
}
