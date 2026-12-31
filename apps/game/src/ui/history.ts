/**
 * History (#/history/<seasons|drafts|trades|champions|awards|records>[/<year>]): the save's finished seasons one at a time, every draft and what became of
 * the men, the GM's own trades, and the Cup, trophy and record lists (records.ts). The year is in the address, so Back walks through the years looked at.
 */
import type { HistoryView, PastPick, PastSeason, PastTrade } from '../protocol';
import { money, monthDay, ord, record } from '../format';
import type { App } from './app';
import { chip, clubLink, clubName, h, playerLink, teamHeading } from './dom';
import { logoMark } from './logos';
import { RECORD_TABS, recordsBody } from './records';
import { sortableTable, type Column } from './table';

const TABS: readonly (readonly [string, string])[] = [['seasons', 'Seasons'], ['drafts', 'Drafts'], ['trades', 'Trades'], ...RECORD_TABS];
type Part = 'playoffs' | 'awards' | 'standings' | 'moves';
/** What the page remembers between visits: the part of a season shown, and whether a draft shows only his picks. */
const last: { part: Part; mine: boolean } = { part: 'playoffs', mine: false };

const man = (id: string | null, name: string): HTMLElement => (id === null ? h('span', null, name) : playerLink(id, name));

/** ‹ 2027-28 ›: older on the left. `all` runs newest first. */
function yearPicker(all: string[], at: string, href: (y: string) => string, what: string): HTMLElement {
  const i = all.indexOf(at);
  const go = (y: string | undefined, sign: string, label: string): HTMLElement =>
    (y === undefined ? h('span', { class: 'hs-step off', 'aria-hidden': 'true' }, sign) : h('a', { class: 'hs-step', href: href(y), 'aria-label': `${label} ${what}, ${y}` }, sign));
  const pick = h('select', { 'aria-label': `Pick a ${what}` }, ...all.map((y) => h('option', { value: y }, y)));
  pick.value = at;
  pick.addEventListener('change', () => { location.hash = href(pick.value); });
  return h('div', { class: 'hs-years' }, go(all[i + 1], '\u2039', 'Previous'), pick, go(i > 0 ? all[i - 1] : undefined, '\u203a', 'Next'));
}

function tradeCard(t: PastTrade): HTMLElement {
  const side = (team: string, got: PastTrade['gives']) => h('div', { class: 'hs-side' }, h('div', { class: 'hs-got' }, clubLink(team)),
    h('ul', null, ...(got.length === 0 ? [h('li', { class: 'muted' }, 'Nothing')] : got.map((a) => h('li', null, man(a.id, a.text))))));
  return h('article', { class: 'hs-trade' }, h('span', { class: 'hs-date muted' }, monthDay(t.date)), side(t.from, t.gets), side(t.to, t.gives));
}

function seasonBody(s: PastSeason, user: string, redraw: () => void): HTMLElement {
  const cup = h('div', { class: 'hs-cup' },
    h('div', { class: 'hs-champ' }, logoMark(s.champion, 'l'), h('div', null, h('span', { class: 'hs-lab' }, 'Stanley Cup champions'), h('strong', null, clubName(s.champion)),
      h('span', { class: 'muted' }, 'over ', clubName(s.finalist)))),
    s.mine === null ? null : h('div', { class: 'hs-mine' }, h('span', { class: 'hs-lab' }, 'Your season'), h('strong', { class: 'num' }, record(s.mine.w, s.mine.l, s.mine.otl)),
      h('span', { class: 'muted' }, `${ord(s.mine.place)} overall${s.mine.finish === '' ? '' : ` \u00B7 ${s.mine.finish}`}`)));
  const parts: [Part, string, boolean][] = [['playoffs', 'Playoffs', s.rounds.length > 0], ['awards', 'Awards', s.awards.length > 0], ['standings', 'Standings', true], ['moves', 'Trades and signings', s.trades.length + s.signings.length > 0]];
  const open = parts.filter((p) => p[2]);
  const at = open.some((p) => p[0] === last.part) ? last.part : open[0]![0];
  const seg = h('div', { class: 'seg st-sets', role: 'group', 'aria-label': 'Part of the season' }, ...open.map(([k, label]) =>
    h('button', { type: 'button', 'data-part': k, 'aria-pressed': String(k === at), onclick: () => { last.part = k; redraw(); } }, label)));
  return h('div', null, cup, seg, at === 'playoffs' ? rounds(s, user) : at === 'awards' ? honours(s) : at === 'standings' ? table(s, user) : moves(s, user));
}

function rounds(s: PastSeason, user: string): HTMLElement {
  const names = ['First round', 'Second round', 'Conference finals', 'Stanley Cup Final'].slice(-s.rounds.length);
  return h('div', { class: 'hs-rounds' }, ...s.rounds.map((r, i) => h('section', null, h('h2', null, names[i] ?? `Round ${i + 1}`), ...r.map((x) => {
    const won = x.winsHigh > x.winsLow;
    const line = (team: string, wins: number, up: boolean) => h('div', { class: up ? 'won' : '' }, clubLink(team), h('b', { class: 'num' }, String(wins)));
    return h('div', { class: `hs-series${x.high === user || x.low === user ? ' mine' : ''}` }, line(x.high, x.winsHigh, won), line(x.low, x.winsLow, !won));
  }))));
}

function honours(s: PastSeason): HTMLElement {
  const team = (label: string, men: { id: string | null; name: string; club: string; position: string }[]) => h('section', null, h('h2', null, label),
    ...men.map((m) => h('div', { class: 'hs-star' }, h('span', { class: 'muted' }, m.position), man(m.id, m.name), chip(m.club))));
  return h('div', null,
    h('div', { class: 'hs-awards' }, ...s.awards.map((a) => h('div', { class: 'hs-award' }, h('span', { class: 'hs-lab' }, a.label),
      ...a.winners.map((w) => h('div', { class: 'hs-win' }, logoMark(w.club, 'm'), h('div', null, man(w.id, w.name), h('span', { class: 'muted' }, w.line))))))),
    s.allStars === null ? null : h('div', { class: 'hs-stars' }, team('First All-Star team', s.allStars.first), team('Second All-Star team', s.allStars.second)));
}

function table(s: PastSeason, user: string): HTMLElement {
  type C = PastSeason['clubs'][number] & { place: number };
  type P = PastSeason['scorers'][number];
  const clubs: Column<C>[] = [
    { key: 'place', label: '#', value: (r) => r.place, class: 'muted rank', sortable: false },
    { key: 'team', label: 'Team', value: (r) => clubName(r.club), align: 'left', sortable: false, render: (r) => clubLink(r.club, true) },
    ...([['w', 'W'], ['l', 'L'], ['otl', 'OT'], ['pts', 'PTS']] as const).map(([k, label]): Column<C> => ({ key: k, label, value: (r) => r[k], sortable: false, class: k === 'pts' ? 'strong' : undefined })),
  ];
  const scorers: Column<P>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', sortable: false, render: (r) => [playerLink(r.id, r.name), ' ', chip(r.club)] },
    ...([['gp', 'GP'], ['g', 'G'], ['a', 'A'], ['p', 'P']] as const).map(([k, label]): Column<P> => ({ key: k, label, value: (r) => r[k], sortable: false, class: k === 'p' ? 'strong' : undefined })),
  ];
  return h('div', { class: 'hs-two' },
    h('section', null, h('h2', null, 'Standings'), sortableTable(clubs, s.clubs.map((c, i) => ({ ...c, place: i + 1 })), { class: 'compact', rowClass: (r) => (r.club === user ? 'mine' : '') })),
    h('section', null, h('h2', null, 'Scoring'), sortableTable(scorers, s.scorers, { class: 'compact', rowClass: (r) => (r.club === user ? 'mine' : '') })));
}

function moves(s: PastSeason, user: string): HTMLElement {
  const ours = (t: PastTrade) => t.from === user || t.to === user;
  return h('div', { class: 'hs-two' },
    s.trades.length === 0 ? null : h('section', null, h('h2', null, 'Trades'), ...[...s.trades].sort((a, b) => Number(ours(b)) - Number(ours(a))).map(tradeCard)),
    s.signings.length === 0 ? null : h('section', null, h('h2', null, 'Signings'), ...s.signings.map((x) => h('div', { class: 'hs-sign' },
      clubLink(x.to), h('div', null, man(x.id, x.name), h('span', { class: 'muted' }, ` ${x.position}`)), h('span', { class: 'num' }, `${x.years} \u00D7 ${money(x.capHit)}`), h('span', { class: 'muted' }, x.kind === 'resign' ? 'Stayed' : x.from === null ? '' : `from ${x.from}`)))));
}

/** Where a drafted man is now, as marks: his team, or in the system of one, or out of the game. */
function whereNow(p: PastPick): HTMLElement {
  if (p.at === 'nhl') return p.now === null ? h('span', { class: 'muted' }, 'Free agent') : clubLink(p.now);
  if (p.at === 'prospect') return h('span', { class: 'hs-kid' }, p.now === null ? null : chip(p.now), h('span', { class: 'muted' }, 'Prospect'));
  return h('span', { class: 'muted' }, p.at === 'retired' ? 'Retired' : p.gp > 0 ? 'Left the league' : 'Never played');
}

function draftList(v: HistoryView): HTMLElement {
  return h('div', { class: 'hs-drafts' }, ...v.drafts.map((d) => h('article', { class: 'hs-draft' },
    h('a', { class: 'hs-draft-head', href: `#/history/drafts/${d.year}`, 'aria-label': `${d.year} draft` }, h('h2', { class: 'num' }, String(d.year)), h('span', { 'aria-hidden': 'true' }, '\u203a')),
    h('ol', null, ...d.picks.slice(0, 5).map((p) => h('li', { class: p.mine ? 'mine' : null }, h('span', { class: 'num muted' }, String(p.overall)), chip(p.club), man(p.id, p.name), h('span', { class: 'muted' }, p.position)))))));
}

function draftBody(d: HistoryView['drafts'][number], redraw: () => void): HTMLElement {
  const own = d.picks.some((p) => p.mine), only = last.mine && own;
  const count = (key: 'gp' | 'g' | 'a' | 'p', label: string): Column<PastPick> => ({ key, label, value: (r) => r[key], class: key === 'p' ? 'strong' : undefined,
    render: (r) => (r.gp === 0 || (r.w !== null && key !== 'gp') ? '\u2013' : String(r[key])) });
  const cols: Column<PastPick>[] = [
    { key: 'n', label: '#', value: (r) => r.overall, ascFirst: true, class: 'muted' },
    { key: 'team', label: 'Team', value: (r) => r.club, align: 'left', render: (r) => [chip(r.club), r.from === null ? null : h('span', { class: 'hs-from muted' }, `from ${r.from}`)] },
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => man(r.id, r.name) },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left' },
    { key: 'now', label: 'Now', value: (r) => (r.at === 'nhl' ? `1${r.now ?? 'z'}` : r.at === 'prospect' ? '2' : '3'), align: 'left', render: whereNow },
    { key: 'ovr', label: 'OVR', title: 'Overall', value: (r) => r.overallNow ?? 0, last: (r) => r.overallNow === null, render: (r) => (r.overallNow === null ? '\u2013' : String(r.overallNow)) },
    count('gp', 'GP'), count('g', 'G'), count('a', 'A'), count('p', 'P'),
    { key: 'w', label: 'W', title: 'Wins', value: (r) => r.w ?? -1, last: (r) => r.w === null, render: (r) => (r.w === null || r.gp === 0 ? '\u2013' : String(r.w)) },
  ];
  return h('div', null,
    own ? h('div', { class: 'seg st-sets', role: 'group', 'aria-label': 'Picks shown' }, ...([['All picks', false], ['Your picks', true]] as const).map(([label, on]) =>
      h('button', { type: 'button', 'aria-pressed': String(only === on), onclick: () => { last.mine = on; redraw(); } }, label))) : null,
    d.whole ? null : h('p', { class: 'muted hs-gap' }, 'Only the men still known'),
    sortableTable(cols, only ? d.picks.filter((p) => p.mine) : d.picks, { class: 'compact hs-picks', scroll: true, rowClass: (r) => (r.mine ? 'mine' : ''), group: (r) => String(r.round), groupLabel: (k) => `Round ${k}` }));
}

export async function historyPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const asked = TABS.some(([k]) => k === args[0]) ? args[0]! : null;
  const head = (tab: string) => [teamHeading('History', app.summary), h('nav', { class: 'tabs season-tabs hs-tabs', 'aria-label': 'History views' },
    ...TABS.map(([k, label]) => h('a', { href: `#/history/${k}`, 'aria-current': k === tab ? 'page' : null }, label)))];
  if (asked !== null && RECORD_TABS.some(([k]) => k === asked)) { root.append(...head(asked), await recordsBody(app, asked)); return; }
  const v = await app.client.get({ kind: 'history' });
  const tab = asked ?? (v.seasons.length > 0 ? 'seasons' : 'drafts');
  const box = h('div', { class: 'hs-body' });
  const draw = (): void => {
    if (tab === 'seasons') {
      const s = v.seasons.find((x) => x.season === args[1]) ?? v.seasons[0];
      box.replaceChildren(...(s === undefined ? [h('p', { class: 'empty' }, 'No season finished yet')]
        : [yearPicker(v.seasons.map((x) => x.season), s.season, (y) => `#/history/seasons/${y}`, 'season'), seasonBody(s, v.user, draw)]));
    } else if (tab === 'drafts') {
      const d = args[1] === undefined ? undefined : v.drafts.find((x) => String(x.year) === args[1]);
      box.replaceChildren(...(d === undefined ? [draftList(v)]
        : [h('p', { class: 'back' }, h('a', { href: '#/history/drafts' }, '\u2039 All drafts')), yearPicker(v.drafts.map((x) => String(x.year)), String(d.year), (y) => `#/history/drafts/${y}`, 'draft'), draftBody(d, draw)]));
    } else {
      box.replaceChildren(...(v.trades.length === 0 ? [h('p', { class: 'empty' }, 'No trades yet')]
        : v.trades.map((y) => h('section', { class: 'hs-year' }, h('h2', null, y.season), h('div', { class: 'hs-cards' }, ...y.trades.map(tradeCard))))));
    }
  };
  draw();
  root.append(...head(tab), box);
}
