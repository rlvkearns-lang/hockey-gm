/**
 * Home: the club's last result and next seven days, its recent form, the news, the division standings strip, the
 * league leaders (points, goals, assists, save %) and the club's top scorers.
 */
import { dateShort, signed } from '../format';
import type { HomeView, Leader } from '../protocol';
import type { App } from './app';
import { chip, clubHref, clubLink, clubName, h, playerLink, section } from './dom';
import { boxHref, opponent, resultCell, scoreboard } from './games';
import { sortableTable } from './table';

/** A news line: the player's name links to him, the rest of the sentence to the box score. */
function newsText(n: HomeView['news'][number]): (HTMLElement | string)[] {
  const rest = (t: string) => (t === '' ? '' : n.game ? h('a', { href: boxHref(n.game) }, t) : t);
  const at = n.playerName !== undefined && n.player !== undefined ? n.text.indexOf(n.playerName) : -1;
  if (at < 0) return [rest(n.text)];
  return [rest(n.text.slice(0, at)), playerLink(n.player!, n.playerName!), rest(n.text.slice(at + n.playerName!.length))];
}

export async function homePage(app: App, root: HTMLElement): Promise<void> {
  const v: HomeView = await app.client.get({ kind: 'home' });
  const me = v.summary.userClub;

  const last = section('Last game', v.last === null ? h('p', { class: 'muted' }, 'No game played yet.') : scoreboard(v.last, me));
  const next = section(`Next seven days`,
    h('p', { class: 'muted small' }, `${dateShort(v.from)} to ${dateShort(v.to)}`),
    v.next.length === 0
      ? h('p', { class: 'muted' }, v.summary.phase === 'done' ? 'The season is over.' : 'No games in the next seven days.')
      : h('ul', { class: 'list' }, ...v.next.map((g) => h('li', null, h('span', { class: 'when' }, dateShort(g.date)), opponent(g, me), g.label ? h('span', { class: 'muted small' }, g.label) : null))));
  const form = section('Recent',
    v.recent.length === 0 ? h('p', { class: 'muted' }, 'No games yet.')
      : h('ul', { class: 'list' }, ...v.recent.map((g) => h('li', null, h('span', { class: 'when' }, dateShort(g.date)), opponent(g, me, true), h('a', { href: boxHref(g.id), class: 'res-link' }, resultCell(g, me))))));

  const night = v.lastNight === null ? null : section(`Last night · ${dateShort(v.lastNight.date)}`,
    h('ul', { class: 'night' }, ...v.lastNight.games.map((g) => h('li', { class: g.home === me || g.away === me ? 'mine' : null },
      h('a', { href: boxHref(g.id) },
        chip(g.away), h('span', { class: 'num nscore' }, `${g.score?.away ?? ''}`), h('span', { class: 'at' }, '@'),
        chip(g.home), h('span', { class: 'num nscore' }, `${g.score?.home ?? ''}`),
        h('span', { class: 'muted small' }, g.decidedIn === 'overtime' ? 'OT' : g.decidedIn === 'shootout' ? 'SO' : ''))))),
    h('p', { class: 'more' }, h('a', { href: `#/schedule/${v.lastNight.date}` }, 'All scores')));
  const news = section('News', v.news.length === 0 ? h('p', { class: 'muted' }, 'Nothing yet: play a game.')
    : h('ul', { class: 'news' }, ...v.news.map((n) => h('li', { class: `news-${n.kind}` },
      h('span', { class: 'when' }, dateShort(n.date)),
      n.club ? clubLink(n.club) : null,
      h('span', { class: 'news-text' }, ...newsText(n))))));

  const division = section(`${v.divisionName} Division`, sortableTable([
    { key: 'rank', label: '#', value: (r) => r.divisionRank, ascFirst: true },
    { key: 'club', label: 'Club', value: (r) => r.name, render: (r) => h('a', { href: clubHref(r.club), class: 'club clink' }, chip(r.club), h('span', { class: 'club-name' }, r.name)), align: 'left' },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp },
    { key: 'w', label: 'W', title: 'Wins', value: (r) => r.w },
    { key: 'l', label: 'L', title: 'Losses', value: (r) => r.l },
    { key: 'otl', label: 'OT', title: 'Overtime and shootout losses', value: (r) => r.otl },
    { key: 'pts', label: 'PTS', title: 'Points', value: (r) => r.pts },
    { key: 'diff', label: 'DIFF', title: 'Goal difference', value: (r) => r.diff, render: (r) => signed(r.diff) },
    { key: 'strk', label: 'STRK', title: 'Streak', value: (r) => r.streak, align: 'right', sortable: false },
  ], v.division, { rowClass: (r) => (r.club === me ? 'mine' : ''), class: 'compact chip-only' }), h('p', { class: 'more' }, h('a', { href: '#/standings' }, 'Full standings')));

  const board = (title: string, list: Leader[]) => h('div', { class: 'leader-board' },
    h('h3', null, title),
    list.length === 0 ? h('p', { class: 'muted small' }, '—')
      : h('ol', null, ...list.map((l) => h('li', { class: l.club === me ? 'mine' : null }, clubLink(l.club), h('span', { class: 'lname' }, playerLink(l.id, l.name)), h('span', { class: 'num lval' }, l.value)))));
  const leaders = section('League leaders', h('div', { class: 'leaders' },
    board('Points', v.leaders.points), board('Goals', v.leaders.goals), board('Assists', v.leaders.assists), board('Save %', v.leaders.savePct)));

  const top = section(`${clubName(me)} scoring`, sortableTable([
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left' },
    { key: 'gp', label: 'GP', value: (r) => r.gp },
    { key: 'g', label: 'G', value: (r) => r.g },
    { key: 'a', label: 'A', value: (r) => r.a },
    { key: 'p', label: 'P', value: (r) => r.p },
    { key: 'pm', label: '+/−', value: (r) => r.plusMinus, render: (r) => signed(r.plusMinus) },
  ], v.topScorers, { empty: 'No games yet.', class: 'compact tight' }));

  root.append(h('h1', { class: 'sr-only' }, 'Home'), h('div', { class: 'home-grid' },
    h('div', { class: 'col' }, last, next, form, news),
    h('div', { class: 'col' }, division, night ?? '', leaders, top)));
}
