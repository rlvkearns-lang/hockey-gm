/**
 * Home, the night edition: a strip of the next seven days, then three columns (the next game as a headline, the last
 * result and the news; the division; the club's scoring and the league leaders) and last night's finals as a ticker.
 */
import { dayHead, initialName, monthDay, record } from '../format';
import type { HomeView, Leader } from '../protocol';
import type { App } from './app';
import { clubHref, clubName, h, playerLink, shortName } from './dom';
import { boxHref, resultFor, suffix } from './games';

const KIND: Record<string, string> = {
  champion: 'Champion', series: 'Series', playoffs: 'Playoffs', clinch: 'Clinched', eliminated: 'Out', stars: 'Stars', hatTrick: 'Hat trick',
  streak: 'Streak', shutout: 'Shutout', milestone: 'Milestone', result: 'Result', lineup: 'Line-up',
};

/** A news line: the player's name links to him, the rest of the sentence to the box score. */
function newsText(n: HomeView['news'][number]): (HTMLElement | string)[] {
  const rest = (t: string) => (t === '' ? '' : n.game ? h('a', { href: boxHref(n.game) }, t) : t);
  const at = n.playerName !== undefined && n.player !== undefined ? n.text.indexOf(n.playerName) : -1;
  if (at < 0) return [rest(n.text)];
  return [rest(n.text.slice(0, at)), playerLink(n.player!, n.playerName!), rest(n.text.slice(at + n.playerName!.length))];
}

/** "Vancouver 4, Edmonton 3": the winner first. */
function finalText(g: NonNullable<HomeView['last']>): string {
  const s = g.score!;
  const [a, b] = s.home > s.away ? [[g.home, s.home], [g.away, s.away]] as const : [[g.away, s.away], [g.home, s.home]] as const;
  return `${shortName(a[0] as string)} ${a[1]}, ${shortName(b[0] as string)} ${b[1]}`;
}

function weekStrip(v: HomeView, me: string): HTMLElement {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${v.from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  return h('nav', { class: 'week', 'aria-label': 'The next seven days' }, ...days.map((date, i) => {
    const g = v.week.find((x) => x.date === date);
    const today = i === 0;
    const home = g !== undefined && g.home === me;
    const r = g === undefined ? null : resultFor(g, me);
    let under = '';
    if (g !== undefined) {
      if (g.score !== undefined) {
        const mine = home ? g.score.home : g.score.away, theirs = home ? g.score.away : g.score.home;
        under = `${r === 'W' ? 'W' : 'L'} ${mine}-${theirs}${suffix(g)}`;
      } else under = g.label ?? (home ? 'home' : '');
    }
    return h('a', { class: `wd${today ? ' today' : ''}${g === undefined ? ' idle' : ''}`, href: g?.score !== undefined ? boxHref(g.id) : '#/schedule' },
      h('span', { class: 'dn' }, today ? `${dayHead(date)} · today` : dayHead(date)),
      h('b', null, g === undefined ? 'No game' : `${home ? '' : 'at '}${shortName(home ? g.away : g.home)}`),
      h('span', { class: `de${r === 'W' ? ' won' : ''}` }, under));
  }));
}

function headline(v: HomeView): HTMLElement {
  const m = v.matchup;
  if (m !== null) {
    const when = m.game.date === v.summary.date ? 'Today' : `Next game · ${dayHead(m.game.date)}`;
    return h('section', { class: 'panel next-game' },
      h('h2', null, m.game.label ? `${when} · ${m.game.label}` : when),
      h('a', { class: 'headline', href: '#/schedule' }, shortName(m.game.away), h('br'), h('span', { class: 'pre' }, 'at'), ' ', shortName(m.game.home)),
      h('div', { class: 'records' },
        h('span', { class: 'k' }, m.game.away), h('span', null, m.awayRecord),
        h('span', { class: 'k' }, m.game.home), h('span', null, m.homeRecord)));
  }
  if (v.last === null) return h('section', { class: 'panel next-game' }, h('h2', null, 'Next game'), h('div', { class: 'headline small' }, 'No game left'));
  return h('section', { class: 'panel next-game' },
    h('h2', null, `Last game · ${monthDay(v.last.date)}`),
    h('a', { class: 'headline', href: boxHref(v.last.id) }, finalText(v.last)),
    h('div', { class: 'records' }, h('span', { class: 'k' }, 'Final'), h('span', null, suffix(v.last).trim() || 'Regulation')));
}

function lastGame(v: HomeView): HTMLElement | null {
  // The headline already is the last game when no game is left.
  if (v.last === null || v.matchup === null) return null;
  const g = v.last;
  const r = resultFor(g, v.summary.userClub);
  return h('section', { class: 'panel last-game' },
    h('h2', null, `Last game · ${monthDay(g.date)}`),
    h('a', { class: `lastline${r === 'W' ? '' : ' lost'}`, href: boxHref(g.id) }, finalText(g), suffix(g)));
}

function news(v: HomeView): HTMLElement {
  return h('section', { class: 'panel' }, h('h2', null, 'News'),
    v.news.length === 0 ? h('p', { class: 'empty' }, 'Nothing yet') : h('ul', { class: 'news' }, ...v.news.map((n) => h('li', { class: `news-${n.kind}` },
      h('span', { class: 'when' }, monthDay(n.date)),
      h('span', { class: 'news-text' }, ...newsText(n)),
      h('span', { class: 'kind' }, KIND[n.kind] ?? n.kind)))));
}

function division(v: HomeView, me: string): HTMLElement {
  return h('section', { class: 'panel' }, h('h2', null, v.divisionName),
    h('div', { class: 'rows' }, ...v.division.map((r) => h('a', { class: `r r-div${r.club === me ? ' mine' : ''}`, href: clubHref(r.club), title: clubName(r.club) },
      h('span', { class: 'nm' }, shortName(r.club)), h('span', { class: 'm' }, record(r.w, r.l, r.otl)), h('span', { class: 'b' }, r.pts)))),
    h('p', { class: 'more' }, h('a', { href: '#/standings' }, 'Standings')));
}

function scoring(v: HomeView, me: string): HTMLElement {
  return h('section', { class: 'panel' }, h('h2', null, `${shortName(me, true)} scoring`),
    v.topScorers.length === 0 ? h('p', { class: 'empty' }, 'No games yet') : h('div', { class: 'rows' }, ...v.topScorers.slice(0, 5).map((p) => h('div', { class: 'r r-pl' },
      h('span', { class: 'nm' }, playerLink(p.id, initialName(p.name))), h('span', { class: 'm' }, `${p.g} G ${p.a} A`), h('span', { class: 'b' }, p.p)))));
}

function leaders(v: HomeView, me: string): HTMLElement {
  const board = (title: string, list: Leader[]) => h('div', { class: 'board' },
    h('h2', null, title),
    list.length === 0 ? h('p', { class: 'empty' }, '—')
      : h('div', { class: 'rows' }, ...list.map((l) => h('div', { class: `r r-lead${l.club === me ? ' mine' : ''}` },
        h('span', { class: 'nm' }, playerLink(l.id, initialName(l.name))), h('a', { class: 'm', href: clubHref(l.club) }, l.club), h('span', { class: 'b' }, l.value)))));
  return h('section', { class: 'panel leaders' }, board('League scoring', v.leaders.points), board('Goals', v.leaders.goals), board('Assists', v.leaders.assists), board('Save %', v.leaders.savePct));
}

function ticker(v: HomeView, me: string): HTMLElement | null {
  const n = v.lastNight;
  if (n === null) return null;
  return h('div', { class: 'ticker', role: 'region', 'aria-label': 'Last night\'s scores', tabindex: 0 },
    h('span', { class: 'tk-label' }, `Final · ${monthDay(n.date)}`),
    ...n.games.filter((g) => g.score !== undefined).map((g) => {
      const s = g.score!;
      const homeWon = s.home > s.away;
      const [w, l] = homeWon ? [[g.home, s.home], [g.away, s.away]] as const : [[g.away, s.away], [g.home, s.home]] as const;
      return h('a', { class: `tk-game${g.home === me || g.away === me ? ' mine' : ''}`, href: boxHref(g.id) },
        `${w[0]} ${w[1]} `, h('span', { class: 'l' }, `${l[0]} ${l[1]}${suffix(g)}`));
    }),
    h('a', { class: 'tk-all', href: `#/schedule/${n.date}` }, 'All scores'));
}

export async function homePage(app: App, root: HTMLElement): Promise<void> {
  const v: HomeView = await app.client.get({ kind: 'home' });
  const me = v.summary.userClub;
  root.append(h('h1', { class: 'sr-only' }, 'Home'),
    weekStrip(v, me),
    h('div', { class: 'home-grid' },
      h('div', { class: 'col' }, headline(v), lastGame(v), news(v)),
      h('div', { class: 'col' }, division(v, me)),
      h('div', { class: 'col' }, scoring(v, me), leaders(v, me))),
    ticker(v, me) ?? '');
}
