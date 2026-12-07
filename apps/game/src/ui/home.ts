/**
 * Home, the night edition: a strip of the next seven days, then three columns (the next game as a headline, the last
 * result and the news; the division; the club's scoring and the league leaders) and last night's finals as a ticker.
 */
import { dayHead, initialName, monthDay, record } from '../format';
import type { HomeView, Leader, ScorerRow } from '../protocol';
import type { App } from './app';
import { clubHref, clubName, h, playerLink, shortName } from './dom';
import { presetStats } from './stats';
import { boxHref, outcomeOf, resultCell, resultLetter, suffix } from './games';

const KIND: Record<string, string> = {
  champion: 'Champion', series: 'Series', playoffs: 'Playoffs', clinch: 'Clinched', eliminated: 'Out', stars: 'Stars', hatTrick: 'Hat trick',
  streak: 'Streak', shutout: 'Shutout', milestone: 'Milestone', result: 'Result', lineup: 'Line-up',
};

/** A news line: the player's name links to him, the rest of the sentence to the box score. */
function newsText(n: HomeView['news'][number]): (HTMLElement | string)[] {
  const rest = (t: string) => (t === '' ? '' : n.game ? h('a', { href: boxHref(n.game) }, t) : t);
  if (n.href !== undefined) return [h('a', { href: n.href }, n.text)];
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

/**
 * The next seven days. A day after today (up to the last scheduled game) is a button: it is selected in place and a
 * "Sim to <date>" button appears under the strip; pressing it again, or Escape, clears it.
 */
function weekStrip(app: App, v: HomeView, me: string): HTMLElement {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${v.from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  // A save that ends at 'done' (growth off) and the summer both offer no sim.
  const open = v.summary.phase !== 'done' && v.summary.phase !== 'offseason';
  let picked: string | null = null;
  const act = h('div', { class: 'week-act' });
  const cells = days.map((date, i) => {
    const g = v.week.find((x) => x.date === date);
    const today = i === 0;
    const home = g !== undefined && g.home === me;
    const under = g === undefined ? '' : g.label ?? (home ? 'home' : '');
    const inside = [
      h('span', { class: 'dn' }, today ? `${dayHead(date)} · today` : dayHead(date)),
      h('b', null, g === undefined ? 'No game' : `${home ? '' : 'at '}${shortName(home ? g.away : g.home)}`),
      h('span', { class: 'de' }, g !== undefined && g.score !== undefined ? resultCell(g, me) : under)];
    const cls = `wd${today ? ' today' : ''}${g === undefined ? ' idle' : ''}`;
    if (today || !open || date > v.lastDate) return { date, el: h('div', { class: cls }, ...inside) };
    return { date, el: h('button', { type: 'button', class: cls, 'aria-pressed': 'false', 'data-date': date, onclick: () => select(picked === date ? null : date) }, ...inside) };
  });
  const select = (date: string | null) => {
    picked = date;
    for (const c of cells) if (c.el.tagName === 'BUTTON') c.el.setAttribute('aria-pressed', String(c.date === date));
    act.replaceChildren(...(date === null ? [] : [h('button', { type: 'button', class: 'primary', onclick: () => { void app.sim({ date }); } }, `Sim to ${monthDay(date)}`)]));
  };
  return h('div', { class: 'week-wrap', onkeydown: ((e: KeyboardEvent) => { if (e.key === 'Escape' && picked !== null) select(null); }) as EventListener },
    h('nav', { class: 'week', 'aria-label': 'The next seven days' }, ...cells.map((c) => c.el)), act);
}

function headline(v: HomeView): HTMLElement {
  const m = v.matchup;
  // The summer: the headline is the champion, and it opens the off-season page.
  if (v.summary.phase === 'offseason' && v.summary.champion !== null) {
    return h('section', { class: 'panel next-game' },
      h('h2', null, 'Off-season'),
      h('a', { class: 'headline', href: '#/offseason' }, shortName(v.summary.champion)),
      h('div', { class: 'records' }, h('span', { class: 'k' }, 'Champion'), h('span', null, v.summary.season)));
  }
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
  const o = outcomeOf(v.last, v.summary.userClub);
  return h('section', { class: 'panel next-game' },
    h('h2', null, `Last game · ${monthDay(v.last.date)}`),
    h('div', { class: 'result-line' }, o === null ? null : resultLetter(o, true), h('a', { class: 'headline', href: boxHref(v.last.id) }, finalText(v.last))),
    h('div', { class: 'records' }, h('span', { class: 'k' }, 'Final'), h('span', null, suffix(v.last).trim() || 'Regulation')));
}

function lastGame(v: HomeView): HTMLElement | null {
  // The headline already is the last game when no game is left.
  if (v.last === null || v.matchup === null) return null;
  const g = v.last;
  const o = outcomeOf(g, v.summary.userClub);
  return h('section', { class: 'panel last-game' },
    h('h2', null, `Last game · ${monthDay(g.date)}`),
    h('div', { class: 'result-line' }, o === null ? null : resultLetter(o, true),
      h('a', { class: 'lastline', href: boxHref(g.id) }, finalText(g), suffix(g))));
}

function news(v: HomeView): HTMLElement {
  return h('section', { class: 'panel' }, h('h2', null, 'News'),
    v.news.length === 0 ? h('p', { class: 'empty' }, 'Nothing yet') : h('ul', { class: 'news' }, ...v.news.map((n) => h('li', { class: `news-${n.kind}` },
      h('span', { class: 'when' }, monthDay(n.date)),
      h('span', { class: 'news-text' }, ...newsText(n)),
      h('span', { class: 'kind' }, KIND[n.kind] ?? n.kind)))));
}

/** A heading that is a link: the Stats page set up for what the heading says (the href is the real route, so middle-click works). */
function statsHead(text: string, q: { who: 'skaters' | 'goalies'; club?: string; sort: string; rookies?: boolean }): HTMLElement {
  return h('h2', null, h('a', { class: 'h-link', href: `#/stats/${q.who}`, onclick: () => presetStats(q) }, text));
}

function division(v: HomeView, me: string): HTMLElement {
  return h('section', { class: 'panel' }, h('h2', null, h('a', { class: 'h-link', href: '#/standings' }, v.divisionName)),
    h('div', { class: 'rows' }, ...v.division.map((r) => h('a', { class: `r r-div${r.club === me ? ' mine' : ''}`, href: clubHref(r.club), title: clubName(r.club) },
      h('span', { class: 'nm' }, shortName(r.club)), h('span', { class: 'm' }, record(r.w, r.l, r.otl)), h('span', { class: 'b' }, r.pts)))));
}

/** Which numbers the club's scoring panel shows; kept while the page is open. */
let scoringMode: 'season' | 'last5' = 'season';

function scoring(v: HomeView, me: string): HTMLElement {
  const body = h('div', null);
  const pick = (mode: typeof scoringMode, label: string) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { scoringMode = mode; draw(); } }, label);
  const buttons: [typeof scoringMode, HTMLElement][] = [['season', pick('season', 'Season')], ['last5', pick('last5', 'Last 5')]];
  const rows = (list: ScorerRow[]) => (list.length === 0 ? h('p', { class: 'empty' }, 'No games yet') : h('div', { class: 'rows' }, ...list.slice(0, 5).map((p) => h('div', { class: 'r r-pl' },
    h('span', { class: 'nm' }, playerLink(p.id, initialName(p.name))), h('span', { class: 'm' }, `${p.gp} GP · ${p.g} G ${p.a} A`), h('span', { class: 'b' }, p.p)))));
  const draw = () => {
    for (const [mode, b] of buttons) b.setAttribute('aria-pressed', String(mode === scoringMode));
    const strip = scoringMode === 'last5' && v.last5.games.length > 0
      ? h('div', { class: 'l5' }, ...v.last5.games.map((g) => {
          const o = outcomeOf(g, me), home = g.home === me, sc = g.score!;
          return h('a', { class: 'l5-g', href: boxHref(g.id), title: monthDay(g.date) },
            o === null ? null : resultLetter(o), h('span', { class: 'l5-sc' }, `${home ? sc.home : sc.away}-${home ? sc.away : sc.home}${suffix(g)}`),
            h('span', { class: 'l5-opp' }, `${home ? 'vs' : '@'} ${home ? g.away : g.home}`));
        }))
      : null;
    body.replaceChildren(...(strip === null ? [] : [strip]), rows(scoringMode === 'last5' ? v.last5.scorers : v.topScorers));
  };
  draw();
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, statsHead(`${shortName(me, true)} scoring`, { who: 'skaters', club: me, sort: 'p' }), h('div', { class: 'seg', role: 'group', 'aria-label': 'Games counted' }, ...buttons.map(([, b]) => b))),
    body);
}

function leaders(v: HomeView, me: string): HTMLElement {
  const board = (title: string, q: { who: 'skaters' | 'goalies'; sort: string; rookies?: boolean }, list: Leader[]) => h('div', { class: 'board' },
    statsHead(title, q),
    list.length === 0 ? h('p', { class: 'empty' }, '—')
      : h('div', { class: 'rows' }, ...list.map((l) => h('div', { class: `r r-lead${l.club === me ? ' mine' : ''}` },
        h('span', { class: 'nm' }, playerLink(l.id, initialName(l.name))), h('span', { class: 'm' }, h('a', { href: clubHref(l.club) }, l.club), ` · ${l.gp} GP`), h('span', { class: 'b' }, l.value)))));
  return h('section', { class: 'panel leaders' }, board('League scoring', { who: 'skaters', sort: 'p' }, v.leaders.points), board('Goals', { who: 'skaters', sort: 'g' }, v.leaders.goals), board('Assists', { who: 'skaters', sort: 'a' }, v.leaders.assists), board('Save %', { who: 'goalies', sort: 'savePct' }, v.leaders.savePct), board('Rookie scoring', { who: 'skaters', sort: 'p', rookies: true }, v.leaders.rookies));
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
    h('div', { class: 'mono-line season-tag' }, v.summary.season),
    weekStrip(app, v, me),
    h('div', { class: 'home-grid' },
      h('div', { class: 'col' }, headline(v), lastGame(v), news(v)),
      h('div', { class: 'col' }, division(v, me)),
      h('div', { class: 'col' }, scoring(v, me), leaders(v, me))),
    ticker(v, me) ?? '');
}
