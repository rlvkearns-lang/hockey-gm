/**
 * Home, the night edition: a strip of the next seven days, then three columns (the next game as a headline, the last
 * result and the news; the division; the club's scoring and the league leaders) and last night's finals as a ticker.
 */
import { dateLong, dayHead, ord, initialName, monthDay, record } from '../format';
import type { HomeView, Leader, ScorerRow } from '../protocol';
import type { App } from './app';
import { clubHref, clubName, h, isPlainClick, playerLink, shortName, teamDate } from './dom';
import { logoMark } from './logos';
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

function roundLabel(label: string): string | HTMLElement {
  const round = /^Round (\d+), game (\d+)$/.exec(label);
  if (!round) return label;
  return h('span', { class: 'week-round', title: label },
    h('span', { class: 'week-round-full' }, label),
    h('span', { class: 'week-round-short', 'aria-hidden': 'true' }, `R${round[1]} G${round[2]}`));
}

/**
 * The next seven days. A day after today (up to the last scheduled game) is a button: it is selected in place and a
 * "Sim to <date>" button appears by today's date. Press the day again or Escape to clear it.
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
    const under = g === undefined ? '' : g.label ?? '';
    const opponent = g && (home ? g.away : g.home);
    const label = opponent ? (home ? 'Home vs ' : 'At ') + shortName(opponent) : 'No game';
    const inside = [
      h('time', { class: 'dn', datetime: date }, dayHead(date).replace(' ', '\n'), today ? h('span', { class: 'sr-only' }, ' · today') : null),
      h('b', { title: label, 'aria-label': label }, opponent ? [logoMark(opponent), (home ? '' : '@ ') + opponent] : '—'),
      h('span', { class: 'de' }, g !== undefined && g.score !== undefined ? resultCell(g, me) : roundLabel(under))];
    const cls = `wd${today ? ' today' : ''}${g === undefined ? ' idle' : ''}`;
    if (today || !open || date > v.lastDate) return { date, el: h('div', { class: cls }, ...inside) };
    return { date, el: h('button', { type: 'button', class: cls, 'aria-pressed': 'false', 'data-date': date, onclick: () => select(picked === date ? null : date) }, ...inside) };
  });
  const select = (date: string | null) => {
    picked = date;
    for (const c of cells) if (c.el.tagName === 'BUTTON') c.el.setAttribute('aria-pressed', String(c.date === date));
    act.replaceChildren(...(date === null ? [] : [h('button', { type: 'button', class: 'primary', onclick: () => { void app.sim({ date }); } }, `Sim to ${monthDay(date)}`)]));
    if (date !== null) act.scrollIntoView?.({ block: 'nearest' });
  };
  const cancel = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || picked === null) return;
    if (act.contains(e.target as Node)) cells.find(c => c.date === picked)?.el.focus();
    select(null);
  };
  const r = v.summary.record;
  return h('div', { class: 'week-wrap', onkeydown: cancel as EventListener },
    h('div', { class: 'club-title' }, h('h1', null, shortName(me)),
      h('span', { class: 'club-record' }, v.matchup && !v.matchup.game.label ? null : [seasonTag(v), ' · '],
        record(r.w,r.l,r.otl), r.gp ? [h('span', { class: 'rank-divider' }, ' / '), h('span', null, ord(v.summary.divisionRank) + ' ' + v.divisionName)] : null)),
    teamDate(v.from, v.summary.season),
    h('div', { class: 'week-days' }, h('nav', { class: 'week', 'aria-label': 'The next seven days' }, ...cells.map((c) => c.el))), act);
}

function topRow(title: string, aside?: HTMLElement): HTMLElement {
  return h('div', { class: 'ng-top' }, h('h2', null, title), aside);
}

function seasonTag(v: HomeView): HTMLElement {
  return h('span', { class: 'season-tag' }, v.summary.season);
}

function recentGames(v: HomeView, compact = false): HTMLElement[] {
  const me = v.summary.userClub;
  return v.last5.games.map(g => {
    const o = outcomeOf(g, me), home = g.home === me, sc = g.score!;
    const score = `${home ? sc.home : sc.away}-${home ? sc.away : sc.home}${suffix(g)}`;
    const opponent = `${home ? 'vs' : '@'} ${home ? g.away : g.home}`;
    const label = `${monthDay(g.date)} · ${score} ${opponent}`;
    return h('a', { class: compact ? null : 'l5-g', href: boxHref(g.id), title: label, 'aria-label': label },
      o ? resultLetter(o) : '–', h('span', { class: 'l5-sc' }, score), h('span', { class: 'l5-opp' }, opponent));
  });
}

function formFive(v: HomeView): HTMLElement {
  const games = recentGames(v, true);
  const blanks = Array.from({ length: 5 - games.length }, () =>
    h('span', { class: 'form-empty', 'aria-hidden': 'true' }, h('span', { class: 'rl' }, '–')));
  return h('div', { class: 'form-five' }, h('span', null, 'Last five'), ...blanks, ...games);
}

function headline(v: HomeView): HTMLElement {
  const m = v.matchup;
  // The summer: the headline is the champion, and it opens the off-season page.
  if (v.summary.phase === 'offseason' && v.summary.champion !== null) {
    return h('section', { class: 'panel next-game' },
      topRow('Off-season'),
      h('a', { class: 'headline champion', href: '#/offseason' }, h('span', { class: 'fin' }, logoMark(v.summary.champion, 'l'), shortName(v.summary.champion))),
      h('div', { class: 'records' }, h('span', { class: 'k' }, 'Champion'), h('span', null, v.summary.season)));
  }
  if (m !== null) {
    const when = m.game.date === v.summary.date ? 'Today' : `Next game · ${dayHead(m.game.date)}`;
    return h('section', { class: 'panel next-game' },
      topRow(when, m.game.label ? h('span', { class: 'round-tag' }, roundLabel(m.game.label)) : seasonTag(v)),
      h('div', { class: 'matchup-marks' }, ...[m.game.away, m.game.home].map((club, i) => {
        const standing = i ? m.homeRecord : m.awayRecord;
        const opponent = i ? `home vs ${m.game.away}` : `away at ${m.game.home}`;
        return h('a', { class: 'fixture', href: `#/schedule/${m.game.date}`, title: clubName(club),
          'aria-label': `${club} ${standing}, ${opponent}, ${dateLong(m.game.date)}` },
          logoMark(club, 'l'), h('strong', null, club), h('span', null, standing));
      })),
      formFive(v),
      lastGame(v), h('a', { class: 'lineup-link', href: '#/lines' }, 'Lineup  ›'));
  }
  if (v.last === null) return h('section', { class: 'panel next-game' }, h('h2', null, 'Next game'), h('div', { class: 'headline small' }, 'No game left'));
  const g = v.last;
  const o = outcomeOf(g, v.summary.userClub);
  const score = g.score!;
  const sides = [{ team: g.home, goals: score.home }, { team: g.away, goals: score.away }].sort((a, b) => b.goals - a.goals);
  const result = sides.map(s => `${clubName(s.team)} ${s.goals}`).join(', ') + suffix(g);
  return h('section', { class: 'panel next-game' },
    topRow(`Last game · ${monthDay(g.date)}`, o ? resultLetter(o) : undefined),
    h('a', { class: 'matchup-marks final-matchup', href: boxHref(g.id), title: result, 'aria-label': result },
      ...sides.map(({ team, goals }) => h('span', { class: 'fixture' },
        logoMark(team, 'l'), h('strong', null, team), h('strong', null, goals)))),
    formFive(v),
    h('section', { class: 'panel last-game' },
      h('h2', null, g.label ?? v.summary.season),
      h('a', { class: 'result-line lastline', href: boxHref(g.id) }, 'Final · ' + (suffix(g).trim() || 'Regulation') + '  ›')),
    h('a', { class: 'lineup-link', href: '#/lines' }, 'Lineup  ›'));
}

function lastGame(v: HomeView): HTMLElement {
  if (v.last === null) return h('section', { class: 'panel last-game' },
    h('h2', null, 'Last game'), h('span', { class: 'no-result' }, '—'));
  const g = v.last;
  const o = outcomeOf(g, v.summary.userClub);
  const home = g.home === v.summary.userClub;
  const [us, them] = home ? [g.home, g.away] : [g.away, g.home];
  const score = g.score!;
  const [gf, ga] = home ? [score.home, score.away] : [score.away, score.home];
  const decision = suffix(g);
  const label = `${monthDay(g.date)} · ${clubName(us)} ${gf} ${home ? 'vs' : 'at'} ${clubName(them)} ${ga}${decision}`;
  const side = (id: string, goals: number) => {
    const crest = logoMark(id);
    return h('span', { class: 'fin' },
      h('span', { class: 'last-team' }, crest, h('span', { class: id === us && crest ? 'sr-only' : null }, id)),
      ' ', h('span', { class: 'last-goals' }, goals));
  };
  return h('section', { class: 'panel last-game' },
    h('a', { class: 'result-line lastline', href: boxHref(g.id), title: label, 'aria-label': 'Last game · ' + label },
      h('h2', null, 'Last', h('span', null, ' game'), h('time', { class: 'last-date', datetime: g.date }, monthDay(g.date))),
      h('span', { class: 'last-score' }, o === null ? null : resultLetter(o),
        side(us, gf), h('span', { class: 'venue' }, home ? 'vs' : '@'), side(them, ga),
        decision ? h('span', { class: 'decision' }, decision.trim()) : null)));
}

function news(v: HomeView): HTMLElement {
  return h('section', { class: 'panel home-news' }, h('h2', { tabindex: -1 }, 'News'),
    v.news.length === 0 ? h('p', { class: 'empty' }, 'Nothing yet') : h('ul', { class: 'news' }, ...v.news.map((n) => h('li', { class: `news-${n.kind}` },
      h('span', { class: 'when' }, monthDay(n.date)),
      h('span', { class: 'news-text' }, ...newsText(n)),
      h('span', { class: 'kind' }, KIND[n.kind] ?? n.kind)))));
}

/** A heading that is a link: the Stats page set up for what the heading says (the href is the real route, so middle-click works). */
function statsHead(text: string | HTMLElement, q: { who: 'skaters' | 'goalies'; club?: string; sort: string; rookies?: boolean }, playoffs = false): HTMLElement {
  const link = h('a', { class: 'h-link', href: `#/stats/${q.who}` }, text);
  link.addEventListener('click', e => { if (isPlainClick(e)) presetStats(q, playoffs); });
  return h('h2', null, link);
}

function division(v: HomeView, me: string): HTMLElement {
  // Keep the team's nearest rivals in view, even at the bottom of the division.
  const size = 5;
  const first = Math.max(0, Math.min(v.division.findIndex(r => r.club === me) - 2, v.division.length - size));
  const rows = v.division.map((r, i) => h('a', {
    class: `r r-div${r.club === me ? ' mine' : ''}`, href: clubHref(r.club), title: clubName(r.club),
    'aria-label': `${i + 1}. ${clubName(r.club)}, ${r.gp} GP, ${r.w} W, ${r.l} L, ${r.otl} OT, ${r.pts} PTS`,
  },
    h('span', { class: 'nm' }, h('span', { class: 'rank' }, i + 1), logoMark(r.club),
      h('span', { class: 'division-city' }, shortName(r.club)), h('span', { class: 'division-code' }, r.club)),
    ...[r.gp,r.w,r.l,r.otl].map(n => h('span', { class: 'm' }, n)),
    h('span', { class: 'division-record' }, `${r.gp} GP · ${record(r.w, r.l, r.otl)}`),
    h('span', { class: 'b' }, r.pts)));
  const toggle = h('button', { type: 'button', class: 'division-toggle' });
  const labels = h('div', { class: 'r-div labels' });
  const panel = h('section', { class: 'panel home-division' },
    h('div', { class: 'panel-head' }, h('h2', null, h('a', { class: 'h-link', href: '#/standings' }, v.divisionName)),
      rows.length > size ? toggle : null),
    labels, h('div', { class: 'rows' }, ...rows));
  function expand(all: boolean) {
    rows.forEach((row, i) => { row.hidden = !all && (i < first || i >= first + size); });
    panel.classList.toggle('division-all', all);
    const headings = all ? ['Team','PTS','Team','PTS'] : ['Team','GP','W','L','OT','PTS'];
    labels.replaceChildren(...headings.map(x => h('span', null, x)));
    toggle.setAttribute('aria-expanded', String(all));
    toggle.textContent = all ? 'Less' : `All ${rows.length}`;
  }
  toggle.onclick = () => expand(toggle.getAttribute('aria-expanded') !== 'true');
  panel.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !panel.classList.contains('division-all')) return;
    expand(false);
    toggle.focus();
  });
  expand(false);
  return panel;
}

/** Keep the compact row and its preview card, but distinguish namesakes when read aloud. */
function scorerLink(p: Leader | ScorerRow): HTMLElement {
  const short = initialName(p.name);
  const link = playerLink(p.id, short);
  const name = short === p.name ? short : `${short}, ${p.name}`;
  link.setAttribute('aria-label', `${name}, ${p.position}, ${p.club}`);
  return link;
}

/** Which numbers the club's scoring panel shows; kept while the page is open. */
let scoringMode: 'season' | 'last5' = 'season';

function scoring(v: HomeView, me: string): HTMLElement {
  const pick = (mode: typeof scoringMode, label: string) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { scoringMode = mode; draw(); } }, label);
  const po = v.teamScoring === 'playoffs';
  const buttons: [typeof scoringMode, HTMLElement][] = [['season', pick('season', po ? 'Playoffs' : 'Season')], ['last5', pick('last5', 'Last 5')]];
  // Keep the same five rows as the division, even on opening day.
  const rows = (list: ScorerRow[]) => h('div', { class: 'rows' },
    h('div', { class: 'r-pl labels' }, ...['Player','GP','G','A','PTS'].map(x => h('span', null, x))),
    ...Array.from({ length: 5 }, (_, i) => {
      const p = list[i];
      if (!p) return h('div', { class: 'r-pl scoring-empty', 'aria-hidden': i ? 'true' : null },
        i ? null : h('span', null, 'No games yet'));
      return h('div', { class: 'r r-pl' },
        h('span', { class: 'nm' }, scorerLink(p)),
        ...[p.gp,p.g,p.a].map(n => h('span', { class: 'm' }, n)), h('span', { class: 'b' }, p.p));
    }));
  const games = recentGames(v);
  const blanks = Array.from({ length: 5 - games.length }, () =>
    h('span', { class: 'l5-empty', 'aria-hidden': 'true' }, '–'));
  const season = rows(v.topScorers), recent = rows(v.last5.scorers);
  const draw = () => {
    for (const [mode, b] of buttons) b.setAttribute('aria-pressed', String(mode === scoringMode));
    season.setAttribute('aria-hidden', String(scoringMode !== 'season'));
    recent.setAttribute('aria-hidden', String(scoringMode !== 'last5'));
  };
  draw();
  const title = po ? `${shortName(me, true)} playoff scoring`
    : h('span', null, shortName(me), h('span', { class: 'sr-only' }, ' scoring'));
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, statsHead(title, { who: 'skaters', club: me, sort: 'p' }, po), h('div', { class: 'seg', role: 'group', 'aria-label': 'Games counted' }, ...buttons.map(([, b]) => b))),
    h('div', { class: 'scoring-views' }, season, recent),
    h('div', { class: 'l5' }, ...blanks, ...games));
}

/** Which of a board's two pages a sideways scroll position shows. */
export function boardPage(scrollLeft: number, width: number, pages: number): number {
  if (!(width > 0)) return 0;
  return Math.max(0, Math.min(pages - 1, Math.round(scrollLeft / width)));
}

const BOARDS_KEY = 'hockey-gm.homeBoards';
/** The pages the boards were left on, kept for the visit even when storage is blocked. */
let boardMemo: Record<string, number> = {};
function readBoards(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BOARDS_KEY);
    const o = raw === null ? {} : JSON.parse(raw) as unknown;
    return typeof o === 'object' && o !== null ? o as Record<string, number> : {};
  } catch { return boardMemo; }
}
function writeBoard(key: string, page: number): void {
  boardMemo = { ...readBoards(), [key]: page };
  try { localStorage.setItem(BOARDS_KEY, JSON.stringify(boardMemo)); } catch { /* storage blocked: the page lasts for this visit */ }
}
const reducedMotion = (): boolean => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

function leaders(v: HomeView, me: string, summary: App['summary']): HTMLElement {
  const saved = readBoards();
  const team = shortName(me, true);
  const board = (key: keyof HomeView['leaders'], names: { league: [string, string]; team: [string, string] }, q: { who: 'skaters' | 'goalies'; sort: string; rookies?: boolean }) => {
    const lg = v.scoring === 'playoffs', tm = v.teamScoring === 'playoffs';
    const titles = [names.league[lg ? 1 : 0], `${team} ${names.team[tm ? 1 : 0]}`], lists = [v.leaders[key], v.teamLeaders[key]];
    const queries = [q, { ...q, club: me }];
    const plays = [lg, tm];
    let page = saved[key] === 1 ? 1 : 0;
    let target: number | null = null, settle = 0;
    const rows = (list: Leader[]) => (list.length === 0 ? h('p', { class: 'empty' }, '—')
      : h('div', { class: 'rows' }, ...list.map((l) => h('div', { class: `r r-lead${l.club === me ? ' mine' : ''}` },
        h('span', { class: 'nm' }, scorerLink(l)), h('span', { class: 'm' }, h('a', { href: clubHref(l.club) }, l.club), ` · ${l.gp} GP`), h('span', { class: 'b' }, l.value)))));
    const pages = lists.map(l => h('div', { class: 'page' }, rows(l)));
    const scroller = h('div', { class: 'pages' }, ...pages);
    const heading = h('a', { class: 'h-link', href: `#/stats/${q.who}` });
    heading.addEventListener('click', e => {
      if (!isPlainClick(e)) return;
      const minGp = key === 'savePct' ? v.goalieMinGp?.[page === 0 ? 'league' : 'team'] : undefined;
      presetStats(queries[page]!, plays[page]!, minGp === undefined ? undefined : { minGp, summary });
    });
    const prev = h('button', { type: 'button', class: 'mini', 'aria-label': titles[0], onclick: () => go(0) }, '‹');
    const next = h('button', { type: 'button', class: 'mini', 'aria-label': titles[1], onclick: () => go(1) }, '›');
    const head = h('div', { class: 'board-head' }, h('h2', null, heading), h('div', { class: 'pg-nav' }, prev, next));
    const dotButtons = titles.map((t, i) => h('button', { type: 'button', class: 'dot', 'aria-label': t, onclick: () => go(i) }));
    const el = h('div', { class: 'board', role: 'group', 'aria-roledescription': 'carousel' }, head, h('div', { class: 'dots' }, ...dotButtons), scroller);
    const draw = () => {
      const active = document.activeElement;
      heading.textContent = titles[page]!;
      prev.disabled = page === 0; next.disabled = page === 1;
      dotButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === page)));
      // Keep focus on this board when an arrow becomes disabled or a row scrolls away.
      if (active === prev || active === next) (page === 0 ? next : prev).focus({ preventScroll: true });
      else if (dotButtons.some(b => b === active)) dotButtons[page]!.focus({ preventScroll: true });
      else if (pages.some((p, i) => i !== page && p.contains(active))) heading.focus({ preventScroll: true });
      pages.forEach((p, i) => p.toggleAttribute('inert', i !== page));
    };
    const put = (i: number, instant: boolean) => {
      const left = i * scroller.clientWidth;
      if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ left, behavior: instant || reducedMotion() ? 'auto' : 'smooth' });
      else scroller.scrollLeft = left;
    };
    function go(i: number): void {
      if (i === page) return;
      page = i;
      writeBoard(key, page);
      draw();
      target = i; clearTimeout(settle); settle = setTimeout(() => { target = null; }, 700) as unknown as number;
      put(i, false);
    }
    scroller.addEventListener('scroll', () => {
      const w = scroller.clientWidth;
      if (target !== null) { if (Math.abs(scroller.scrollLeft - target * w) < 2) { target = null; clearTimeout(settle); } return; }
      const i = boardPage(scroller.scrollLeft, w, 2);
      if (i === page) return;
      page = i; writeBoard(key, page); draw();
    });
    // A resized or turned screen changes the page's width: stay on the page the dots show.
    if (typeof ResizeObserver === 'function') {
      let width = 0;
      new ResizeObserver(() => {
        const w = scroller.clientWidth;
        if (w === width) return;
        const first = width === 0; width = w;
        if (first && page === 0) return;
        target = page; clearTimeout(settle); settle = setTimeout(() => { target = null; }, 300) as unknown as number;
        put(page, true);
      }).observe(scroller);
    }
    el.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      go(e.key === 'ArrowLeft' ? 0 : 1);
    });
    draw();
    // A board remembered on its team page opens there, once it has a width.
    if (page === 1) { put(1, true); requestAnimationFrame(() => put(page, true)); }
    return el;
  };
  return h('section', { class: 'panel leaders' },
    board('points', { league: ['League scoring', 'Playoff scoring'], team: ['scoring', 'playoff scoring'] }, { who: 'skaters', sort: 'p' }),
    board('goals', { league: ['Goals', 'Playoff goals'], team: ['goals', 'playoff goals'] }, { who: 'skaters', sort: 'g' }),
    board('assists', { league: ['Assists', 'Playoff assists'], team: ['assists', 'playoff assists'] }, { who: 'skaters', sort: 'a' }),
    board('savePct', { league: ['Save %', 'Playoff save %'], team: ['save %', 'playoff save %'] }, { who: 'goalies', sort: 'savePct' }),
    board('rookies', { league: ['Rookie scoring', 'Playoff rookie scoring'], team: ['rookie scoring', 'playoff rookie scoring'] }, { who: 'skaters', sort: 'p', rookies: true }));
}

function ticker(v: HomeView, me: string): HTMLElement | null {
  const n = v.lastNight;
  if (n === null) return null;
  const final = 'Final · ' + monthDay(n.date);
  const side = (team: string, goals: number) => h('span', { class: 'tk-side' },
    logoMark(team), team, h('b', null, goals));
  const games = n.games.flatMap(g => {
    if (!g.score) return [];
    const { home, away } = g.score;
    const homeSide = side(g.home, home), awaySide = side(g.away, away);
    const extra = suffix(g);
    return h('a', {
      class: 'tk-game' + (g.home === me || g.away === me ? ' mine' : ''),
      href: boxHref(g.id),
      'aria-label': `${clubName(g.away)} ${away} at ${clubName(g.home)} ${home}${extra}`,
    }, home > away ? [homeSide, awaySide] : [awaySide, homeSide], extra ? h('small', null, extra.trim()) : null);
  });
  return h('div', { class: 'ticker' },
    h('time', { class: 'tk-label', datetime: n.date }, final),
    h('div', { class: 'tk-games', role: 'region', 'aria-label': final + ' scores', tabindex: 0 }, games),
    h('a', { class: 'tk-all', href: `#/schedule/${n.date}` }, 'All scores'));
}

// Keep the selected table through Advance and player detours.
const homeTables = new WeakMap<App, 'standings' | 'scoring'>();
export async function homePage(app: App, root: HTMLElement): Promise<void> {
  const v: HomeView = await app.client.get({ kind: 'home' });
  const me = v.summary.userClub;
  const r = v.summary.record;
  const team = v.division.find(row => row.club === me);
  const pp = v.specialTeams;
  const percent = (n: number, d: number) => d ? (100 * n / d).toFixed(1) + '%' : '—';
  const rates = [['Points', r.pts, undefined], ['Goals / GP', team?.gp ? (team.gf / team.gp).toFixed(2) : '—', undefined],
    ['Power play', pp ? percent(pp.goals, pp.chances) : '—', pp?.ppRank],
    ['Penalty kill', pp ? percent(pp.penalties - pp.allowed, pp.penalties) : '—', pp?.pkRank]] as const;
  const extra = [
    ['Goal diff', 'Goal differential', team?.diff ?? '—'],
    ['GA / GP', 'Goals against per game', team?.gp ? (team.ga / team.gp).toFixed(2) : '—'],
    ['Scored', 'Power play goals per opportunity', pp?.chances ? pp.goals + '/' + pp.chances : '—'],
    ['Allowed', 'Goals allowed per opposing power play', pp?.penalties ? pp.allowed + '/' + pp.penalties : '—'],
  ] as const;
  const newsPanel = news(v);
  const leadersLink = h('a', { href: '#/stats' }, 'League leaders  ›');
  leadersLink.addEventListener('click', e => {
    if (isPlainClick(e)) presetStats({ who: 'skaters', sort: 'p' }, v.scoring === 'playoffs');
  });
  const newsLink = h('a', { href: '#/home' }, 'News  ›');
  newsLink.addEventListener('click', e => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    newsPanel.scrollIntoView?.();
    newsPanel.querySelector('h2')?.focus({ preventScroll: true });
  });
  const next = headline(v);
  if (v.out) {
    const line = next.querySelector('.lineup-link');
    const medical = h('a', { class: 'home-medical', href: '#/lines/injuries' }, v.out + ' injured  ›');
    if (line) {
      const links = h('div', { class: 'home-team-links' });
      line.replaceWith(links);
      links.append(line, medical);
    }
    else next.append(medical);
  }
  const standings = division(v, me), scores = scoring(v, me);
  function select(table: 'standings' | 'scoring') {
    homeTables.set(app, table);
    standings.hidden = table !== 'standings';
    scores.hidden = table !== 'scoring';
    standingButton.setAttribute('aria-pressed', String(!standings.hidden));
    scoringButton.setAttribute('aria-pressed', String(!scores.hidden));
  }
  const standingButton = h('button', { type: 'button', onclick: () => select('standings') }, 'Standings');
  const scoringButton = h('button', { type: 'button', onclick: () => select('scoring') }, 'Team scoring');
  select(homeTables.get(app) ?? 'standings');
  root.append(weekStrip(app, v, me),
    h('div', { class: 'home-grid home-overview' },
      h('div', { class: 'col' }, next),
      h('div', { class: 'col home-tables' },
        h('div', { class: 'home-table-switch', role: 'group', 'aria-label': 'Team overview' }, standingButton, scoringButton),
        standings, scores),
      h('details', { class: 'club-rates' },
        h('summary', { title: 'Regular season totals' }, ...rates.map(([k,n,rank]) =>
          h('span', null, k, rank ? h('small', { class: 'league-rank', title: 'League rank', 'aria-label': ord(rank) + ' in the league' }, ord(rank)) : null,
            h('strong', null, n)))),
        h('div', { class: 'rate-detail' }, ...extra.map(([label, description, value]) =>
          h('span', null, h('span', { 'aria-hidden': 'true' }, label),
            h('span', { class: 'sr-only' }, description + ' '), h('strong', null, value))))),
      h('div', { class: 'home-jumps' },
        v.summary.phase === 'playoffs' || v.summary.summer === 'lottery'
          ? h('a', { href: '#/draft/interviews' }, 'Draft interviews  ›') : null,
        leadersLink, newsLink)),
    ticker(v, me) ?? '', h('div', { class: 'home-grid more-home' }, newsPanel, leaders(v, me, app.summary)));
}
