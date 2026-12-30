/**
 * Home, the front page: the day's story with its picture, the next game under it, the Inbox and the whole division beside it, the week, three more stories, then the
 * scoring, the league leaders and last night's finals.
 */
import { mayAsk, sampleOf, setRefused } from '../ai-voice';
import { addDays, dateLong, dateShort, dayHead, ord, initialName, isDraftNews, monthDay } from '../format';
import { writeHeadline } from '../headline';
import type { HomeView, Leader, ScorerRow, Story } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { clubHref, clubName, h, isPlainClick, playerLink, shortName } from './dom';
import { inboxRow } from './inbox';
import { logoMark } from './logos';
import { picture } from './picture';
import { presetStats } from './stats';
import { boxHref, outcomeOf, resultCell, resultLetter, suffix } from './games';
import { waitMark } from './voice-wait';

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
 * The week: two days back with their results, today, five days on. A day to come (up to the last scheduled game) is a button: it is selected in place and a
 * "Sim to <date>" button appears. Press the day again or Escape to clear it.
 */
function weekStrip(app: App, v: HomeView, me: string): HTMLElement {
  const games = v.strip ?? v.week;
  const days = Array.from({ length: 8 }, (_, i) => addDays(v.from, i - 2));
  // A save that ends at 'done' (growth off) and the summer both offer no sim.
  const open = v.summary.phase !== 'done' && v.summary.phase !== 'offseason';
  let picked: string | null = null;
  const act = h('div', { class: 'week-act' });
  const cells = days.map((date) => {
    const g = games.find((x) => x.date === date);
    const today = date === v.from;
    const home = g !== undefined && g.home === me;
    const opponent = g && (home ? g.away : g.home);
    const label = opponent ? (home ? 'Home vs ' : 'At ') + shortName(opponent) : 'No game';
    const inside = [
      h('time', { class: 'dn', datetime: date }, dayHead(date), today ? h('span', { class: 'sr-only' }, ' · today') : null),
      h('b', { title: label, 'aria-label': label }, opponent ? [logoMark(opponent, 'm') ?? '', h('span', null, `${home ? 'vs' : 'at'} ${opponent}`)] : ''),
      h('span', { class: 'de' }, g !== undefined && g.score !== undefined ? resultCell(g, me) : roundLabel(g?.label ?? ''))];
    const cls = `wd${today ? ' today' : ''}${g === undefined ? ' idle' : ''}`;
    if (g?.score !== undefined) return { date, el: h('a', { class: cls, href: boxHref(g.id) }, ...inside) };
    if (date <= v.from || !open || date > v.lastDate) return { date, el: h('div', { class: cls }, ...inside) };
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
  return h('div', { class: 'week-wrap', onkeydown: cancel as EventListener },
    h('nav', { class: 'week', 'aria-label': 'This week' }, ...cells.map((c) => c.el)), act);
}

/** The summer in place of the week: its steps in order, the one he is on marked. */
function summerStrip(v: HomeView): HTMLElement {
  const steps: [string, string, string][] = [['lottery', 'Lottery', '#/lottery'], ['combine', 'Combine', '#/draft/interviews'], ['draft', 'Draft', '#/draft'], ...(v.summary.market ? [['resign', 'Re-signing', '#/contracts'], ['fa', 'Free agency', '#/free-agents']] as [string, string, string][] : []), ['ready', v.summary.nextSeason ?? 'Season', '#/home']];
  const at = steps.findIndex(([k]) => k === (v.summary.combine ? 'combine' : v.summary.summer));
  // The year just played, with its awards and who came and went, is where the summer starts.
  return h('ol', { class: 'summer-strip' }, h('li', { class: 'review' }, h('a', { href: '#/offseason' }, v.summary.season)), ...steps.map(([k, label, href], i) => h('li', { class: i < at ? 'done' : i === at ? 'now' : null },
    i === at && k !== 'ready' ? h('a', { href, 'aria-current': 'step' }, label) : h('span', null, label))));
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

/** What was asked for on this page already: a story is not asked for twice, whatever came of it. */
const askedFor = new Set<string>();

/** Whether the AI may still write this story's headline, so the page holds the place a moment. */
const mayWrite = (s: Story): boolean => s.ask !== undefined && !askedFor.has(s.key) && mayAsk('front');

/** One story: its headline, picture and line. Where the AI may write the words, their place is held for a few seconds, then the plain ones stand. */
function storyCard(s: Story, lead: boolean): { el: HTMLElement; say(head: string, deck: string): void } {
  const head = h(lead ? 'h1' : 'h3', { class: 'story-head' }), deck = h('p', { class: 'story-deck' });
  const say = (a: string, b: string): void => { head.textContent = a; deck.textContent = b; deck.hidden = b === ''; };
  const el = h('a', { class: lead ? 'story lead' : 'story', href: s.href, 'data-story': s.key }, ...(lead ? [head, picture(s.who, s.team), deck] : [picture(s.who, s.team), head, deck]));
  if (mayWrite(s)) { head.append(waitMark()); deck.textContent = s.deck; deck.hidden = s.deck === ''; } else say(s.head, s.deck);
  return { el, say };
}
const HOLD_MS = 5000;

/** Asks for the words the page does not have yet, the lead first; what comes back is kept with the save. */
async function writeStories(app: App, stories: Story[], cards: ReturnType<typeof storyCard>[]): Promise<void> {
  const want = stories.map((s, i) => ({ s, i })).filter(({ s }) => mayWrite(s));
  if (want.length === 0) return;
  const shown = new Set<number>();
  const plain = (i: number): void => { if (!shown.has(i)) { shown.add(i); cards[i]!.say(stories[i]!.head, stories[i]!.deck); } };
  for (const { s, i } of want) { askedFor.add(s.key); setTimeout(() => plain(i), HOLD_MS); }
  const sample = await sampleOf();
  if (sample === null) { for (const { i } of want) plain(i); return; }
  await Promise.all(want.map(async ({ s, i }) => {
    try {
      const got = await writeHeadline(sample, s.ask!, i === 0);
      if (got === null) { plain(i); return; }
      const deck = got.deck || s.deck;
      // Too late for this visit: the plain words stay up, the better ones are there the next time.
      if (!shown.has(i)) { shown.add(i); cards[i]!.say(got.head, deck); }
      const { kept } = await app.client.front(s.key, got.head, got.deck);
      if (kept && app.summary !== null) void autosave(app.summary);
    } catch (e) {
      if ((e as { code?: string } | null)?.code === 'not_granted') setRefused();
      plain(i);
    }
  }));
}

/** The next game: both teams with their records, when it is, and the last five. */
function nextGame(v: HomeView): HTMLElement | null {
  const m = v.matchup, me = v.summary.userClub;
  if (m === null) return null;
  const side = (id: string, rec: string) => h('span', { class: `ng-side${id === me ? ' mine' : ''}` }, logoMark(id, 'l'), h('span', null, h('strong', null, shortName(id)), h('span', { class: 'ng-rec' }, rec)));
  const form = v.last5.games.map((g) => { const o = outcomeOf(g, me); return h('a', { href: boxHref(g.id), title: `${monthDay(g.date)} · ${shortName(g.home === me ? g.away : g.home)}` }, o ? resultLetter(o) : '–'); });
  return h('section', { class: 'box next-game', 'aria-label': 'Next game' },
    h('a', { class: 'ng-teams', href: `#/schedule/${m.game.date}`, 'aria-label': `${clubName(m.game.away)} ${m.awayRecord} at ${clubName(m.game.home)} ${m.homeRecord}, ${dateLong(m.game.date)}` },
      side(m.game.away, m.awayRecord),
      h('span', { class: 'ng-when' }, h('strong', null, m.game.date === v.summary.date ? 'Tonight' : dateShort(m.game.date)), h('span', null, m.game.label ?? `at ${shortName(m.game.home)}`)),
      side(m.game.home, m.homeRecord)),
    h('div', { class: 'ng-foot' },
      form.length ? h('span', { class: 'ng-form' }, h('span', null, 'Last five'), ...form) : null,
      h('span', { class: 'ng-links' }, v.out ? h('a', { class: 'home-medical', href: '#/lines/injuries' }, `${v.out} injured`) : null, h('a', { class: 'lineup-link btn', href: '#/lines' }, 'Lineup'))));
}

function inboxBox(v: HomeView): HTMLElement {
  const items = (v.inbox ?? []).slice(0, 5), n = v.summary.inbox ?? 0;
  return h('section', { class: 'box home-inbox' },
    h('div', { class: 'fp-head' }, h('h2', null, h('a', { class: 'h-link', href: '#/inbox' }, 'Inbox')), n > 0 ? h('span', { class: 'unread-badge' }, n > 99 ? '99+' : String(n)) : null),
    items.length === 0 ? h('p', { class: 'empty' }, 'Nothing yet') : h('ul', { class: 'in-list' }, ...items.map((i) => h('li', null, inboxRow(i)))));
}

function news(v: HomeView): HTMLElement {
  return h('section', { class: 'panel home-news' }, h('h2', { tabindex: -1 }, 'News'),
    v.news.length === 0 ? h('p', { class: 'empty' }, 'Nothing yet') : h('ul', { class: 'news' }, ...v.news.map((n) => h('li', { class: `news-${n.kind}` },
      h('span', { class: 'when' }, monthDay(n.date)),
      h('span', { class: 'news-text' }, ...newsText(n)),
      h('span', { class: 'kind' }, isDraftNews(n.kind, n.text) ? 'Draft' : KIND[n.kind] ?? n.kind[0]!.toUpperCase() + n.kind.slice(1))))));
}

/** A heading that is a link: the Stats page set up for what the heading says (the href is the real route, so middle-click works). */
function statsHead(text: string | HTMLElement, q: { who: 'skaters' | 'goalies'; club?: string; sort: string; rookies?: boolean }, playoffs = false): HTMLElement {
  const link = h('a', { class: 'h-link', href: `#/stats/${q.who}` }, text);
  link.addEventListener('click', e => { if (isPlainClick(e)) presetStats(q, playoffs); });
  return h('h2', null, link);
}

function division(v: HomeView, me: string): HTMLElement {
  return h('section', { class: 'box home-division' },
    h('div', { class: 'fp-head' }, h('h2', null, h('a', { class: 'h-link', href: '#/standings' }, v.divisionName))),
    h('table', { class: 'tidy' },
      h('thead', null, h('tr', null, h('th', { colspan: 2 }, 'Team'), ...['GP', 'W', 'L', 'OT', 'PTS'].map((x) => h('th', { class: 'n' }, x)))),
      h('tbody', null, ...v.division.map((r, i) => h('tr', { class: r.club === me ? 'mine' : null },
        h('td', { class: 'rank' }, i + 1),
        h('td', { class: 'nm' }, h('a', { href: clubHref(r.club), title: clubName(r.club) }, logoMark(r.club), h('span', null, shortName(r.club)))),
        ...[r.gp, r.w, r.l, r.otl].map((n) => h('td', { class: 'n' }, n)), h('td', { class: 'n b' }, r.pts))))));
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
  const title = `${shortName(me, true)} ${po ? 'playoff ' : ''}scoring`;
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

/** The team's numbers in one row: goals for and against, the power play and the penalty kill with their league rank. */
function teamNumbers(v: HomeView, me: string): HTMLElement {
  const team = v.division.find((row) => row.club === me), pp = v.specialTeams;
  const percent = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : '—');
  const per = (n: number | undefined) => (team !== undefined && team.gp > 0 && n !== undefined ? (n / team.gp).toFixed(2) : '—');
  const rows: [string, string, number?][] = [
    ['Goals for', per(team?.gf)], ['Goals against', per(team?.ga)],
    ['Power play', pp ? percent(pp.goals, pp.chances) : '—', pp?.ppRank], ['Penalty kill', pp ? percent(pp.penalties - pp.allowed, pp.penalties) : '—', pp?.pkRank],
  ];
  return h('dl', { class: 'club-rates' }, ...rows.map(([k, n, rank]) => h('div', null, h('dt', null, k),
    h('dd', null, n, rank ? h('small', { class: 'league-rank', title: 'League rank', 'aria-label': `${ord(rank)} in the league` }, ord(rank)) : null))));
}

export async function homePage(app: App, root: HTMLElement): Promise<void> {
  const v: HomeView = await app.client.get({ kind: 'home' });
  const me = v.summary.userClub;
  const stories = v.stories ?? [];
  const cards = stories.map((s, i) => storyCard(s, i === 0));
  const [lead, ...more] = cards;
  const game = nextGame(v), row = more.length ? h('div', { class: 'story-row' }, ...more.map((c) => c.el)) : null;
  // With no game to come (the summer) the other stories take its place under the first.
  root.append(
    h('div', { class: 'front' },
      h('div', { class: 'front-main' }, lead?.el ?? h('h1', null, shortName(me)), game ?? row),
      h('div', { class: 'front-side' }, inboxBox(v), division(v, me))),
    v.summary.phase === 'offseason' ? summerStrip(v) : weekStrip(app, v, me),
    (game === null ? null : row) ?? '',
    teamNumbers(v, me),
    h('div', { class: 'front-lower' }, scoring(v, me), leaders(v, me, app.summary)),
    ticker(v, me) ?? '', h('div', { class: 'home-jumps' }), news(v));
  void writeStories(app, stories, cards);
}
