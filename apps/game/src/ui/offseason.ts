/**
 * The off-season (#/offseason): the season just ended (champion over finalist, the team's year), who retired, who rose and
 * fell, the team's new players and re-signings, and the button that begins the next season. Labels and numbers only.
 */
import { money, splitClub } from '../format';
import type { AwardPickView, OffseasonView } from '../protocol';
import type { App } from './app';
import { chip, clubLink, h, kv, playerLink, potStars, section } from './dom';
import { lotteryList, revealButtons } from './lottery';
import { prospectHref } from './prospects';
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

/** A retired man's numbers: his career when the summer recorded it, else the season he last played. */
const numbersOf = (r: Retired) => r.career ?? r.last;

function retiredTable(list: Retired[], label?: string, cls = 'os-retired'): HTMLElement {
  const titled = list.some((r) => r.career !== undefined);
  const stat = (key: string, text: string, title: string, f: (l: NonNullable<Retired['last']>) => number | undefined, extra?: string): Column<Retired> => ({
    key, label: text, title: titled ? `Career ${title.toLowerCase()}` : title, value: (r) => { const n = numbersOf(r); return n === undefined ? 0 : f(n) ?? 0; }, last: (r) => numbersOf(r) === undefined || f(numbersOf(r)!) === undefined,
    render: (r) => { const n = numbersOf(r); return n === undefined || f(n) === undefined ? '' : f(n)!; }, ...(extra === undefined ? {} : { class: extra }),
  });
  const goalie = (r: Retired) => r.position === 'G';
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
    { ...stat('w', 'W', 'Wins', (l) => l.w), value: (r) => (goalie(r) ? numbersOf(r)?.w ?? 0 : 0), render: (r) => (goalie(r) ? numbersOf(r)?.w ?? '' : ''), last: (r) => !goalie(r) || numbersOf(r)?.w === undefined },
  ];
  // Career points first, then goals, then a goalie's wins, then name (the table keeps this order for ties); a man with no recorded season goes last.
  const ordered = list.slice().sort((x, y) => (numbersOf(x) === undefined ? 1 : 0) - (numbersOf(y) === undefined ? 1 : 0)
    || (numbersOf(y)?.p ?? 0) - (numbersOf(x)?.p ?? 0) || (numbersOf(y)?.g ?? 0) - (numbersOf(x)?.g ?? 0) || (numbersOf(y)?.w ?? 0) - (numbersOf(x)?.w ?? 0) || x.name.localeCompare(y.name));
  return sortableTable<Retired>(cols, ordered, { class: `compact ${cls}`, sort: { key: 'p', desc: true }, rowClass: (r) => (r.mine ? 'mine' : ''), ...(label === undefined ? {} : { group: () => label, groupLabel: (k: string, n: number) => `${k} \u00B7 ${n}` }) });
}

/** The user's men first and open; the league's behind a heading that opens (there are about a hundred). */
function retiredBlock(list: Retired[], cls = 'os-retired'): HTMLElement | HTMLElement[] {
  if (list.length === 0) return none();
  const mine = list.filter((r) => r.mine), rest = list.filter((r) => !r.mine);
  return [
    mine.length === 0 ? null : retiredTable(mine, 'YOUR TEAM', cls) as HTMLElement,
    rest.length === 0 ? null : h('details', { class: 'os-league' }, h('summary', null, `LEAGUE \u00B7 ${rest.length}`), retiredTable(rest, undefined, cls)),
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

/** One man of an award list: name, team, line; the user's own men marked as in every league-wide table. */
const who = (p: AwardPickView, pos = false): HTMLElement => h('span', { class: `aw-man${p.mine ? ' mine' : ''}` },
  pos ? h('span', { class: 'pos' }, p.position) : null, playerLink(p.id, p.name), clubLink(p.team), h('span', { class: 'aw-line num' }, p.line));

function awardsBlock(v: OffseasonView): HTMLElement | null {
  if (v.awards === undefined) return null;
  const rows = v.awards.filter((a) => a.picks.length > 0).map((a) => {
    const won = a.picks.slice(0, a.winners), fin = a.picks.slice(a.winners);
    return h('li', { class: `aw-row${won.some((p) => p.mine) ? ' mine' : ''}` }, h('span', { class: 'aw-name' }, a.label),
      h('div', { class: 'aw-body' },
        ...won.map((p) => h('div', { class: 'aw-won' }, who(p))),
        fin.length === 0 ? null : h('div', { class: 'aw-fin' }, ...fin.map((p) => who(p)))));
  });
  const team = (title: string, list: AwardPickView[]) => h('div', { class: 'aw-team' }, h('h3', null, title), h('ul', { class: 'plain' }, ...list.map((p) => h('li', { class: p.mine ? 'mine' : '' }, who(p, true)))));
  return section('Awards',
    h('ul', { class: 'aw-list plain' }, ...rows,
      v.presidents === undefined ? null : h('li', { class: `aw-row${v.presidents.mine ? ' mine' : ''}` }, h('span', { class: 'aw-name' }, "Presidents' Trophy"), h('div', { class: 'aw-body' }, h('div', { class: 'aw-won' }, clubLink(v.presidents.id, true))))),
    h('div', { class: 'aw-teams' },
      v.allStar === undefined ? null : team('All-Star Team \u00B7 First', v.allStar.first),
      v.allStar === undefined ? null : team('All-Star Team \u00B7 Second', v.allStar.second),
      v.allRookie === undefined ? null : team('All-Rookie Team', v.allRookie)));
}

type Drafted = NonNullable<OffseasonView['drafted']>[number];

/** The user's picks of the draft: round, overall, name (a link), position. */
function draftedTable(list: Drafted[]): HTMLElement {
  if (list.length === 0) return none();
  const cols: Column<Drafted>[] = [
    { key: 'round', label: 'Round', value: (r) => r.round, ascFirst: true },
    { key: 'overall', label: 'Pick', title: 'Overall pick', value: (r) => r.overall, ascFirst: true, class: 'strong' },
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => (r.player ? playerLink(r.id, r.name) : h('a', { href: prospectHref(r.id), class: 'plink' }, r.name)) },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left' },
  ];
  return sortableTable<Drafted>(cols, list, { class: 'compact os-drafted', sort: { key: 'overall', desc: false } });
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

  const awards = awardsBlock(v);
  const mine = section('Your team',
    h('div', { class: 'kvs' }, kv('Record', v.club.record), kv('Place', v.club.rank), kv('Playoffs', v.club.playoffs)));

  const retired = section('Retired', retiredBlock(v.retired),
    v.holes.length === 0 ? null : h('div', { class: 'os-holes' },
      h('h3', null, 'Lineup'),
      h('ul', { class: 'plain' }, ...v.holes.map((x) => h('li', null, x))),
      h('p', { class: 'more' }, h('a', { href: '#/lines' }, 'Lineup'))));

  const released = (v.released ?? []).length === 0 ? null : section('Released', retiredBlock(v.released ?? [], 'os-released'));
  // The lottery: turned over a place at a time (kept in the save); the Draft page is one button away.
  let lottery: HTMLElement | null = null;
  const drawLottery = (): HTMLElement => {
    const d = v.draft!;
    const next = h('section', { class: 'panel os-lottery' }, h('h2', null, 'Lottery'), lotteryList(d),
      h('div', { class: 'draft-actions' }, ...revealButtons(app, d, (b) => { v.draft = b.day!; const n = drawLottery(); lottery!.replaceWith(n); lottery = n; }),
        h('a', { class: 'btn', href: '#/draft', 'data-act': 'draft' }, 'Draft')));
    return next;
  };
  if (v.draft !== undefined) lottery = drawLottery();
  const over = v.draft === undefined || v.draft.done;
  root.append(head, ...(lottery === null ? [] : [lottery]), ...(awards === null ? [] : [awards]), mine,
    ...(v.drafted === undefined ? [] : [section('Draft class', draftedTable(v.drafted))]),
    retired, ...(released === null ? [] : [released]),
    ...(over ? [h('div', { class: 'os-two' }, section('Risers', movers(v.risers, 'up')), section('Fallers', movers(v.fallers, 'down'))), section('New players', rookieTable(v.rookies))] : []),
    section('Re-signed', resignedTable(v.resigned)),
    h('div', { class: 'os-foot' }, start()));
}
