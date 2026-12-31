/**
 * The off-season (#/offseason): the season just ended (champion over finalist, the team's year), who retired, who rose and
 * fell, the team's new players and re-signings, and the button that begins the next season. Labels and numbers only.
 */
import { capM, money, splitClub, termsText } from '../format';
import type { AwardPickView, OffseasonView } from '../protocol';
import type { App } from './app';
import { bannerColour, chip, clubLink, h, kv, playerLink, potStars, section } from './dom';
import { logoMark } from './logos';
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
  // A goalie's line is his games and his wins, not goals and assists.
  const goalie = (r: Retired) => r.position === 'G';
  const titled = list.some((r) => r.career !== undefined);
  const stat = (key: string, text: string, title: string, f: (l: NonNullable<Retired['last']>) => number | undefined, extra?: string): Column<Retired> => { const own = (r: Retired) => { const n = numbersOf(r); return n === undefined || (goalie(r) && key !== 'gp') ? undefined : f(n); }; return {
    key, label: text, title: titled ? `Career ${title.toLowerCase()}` : title, value: (r) => own(r) ?? 0, last: (r) => own(r) === undefined,
    render: (r) => own(r) ?? '', ...(extra === undefined ? {} : { class: extra }),
  }; };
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

type Moves = NonNullable<OffseasonView['moves']>;

/** What one team got in a trade: its mark, then the names (a man who can still be opened is a link; a pick or a prospect is its text). */
function gotSide(team: string, list: { text: string; id?: string }[]): HTMLElement {
  const names = list.length === 0 ? [h('span', { class: 'faint' }, '\u2014')]
    : list.flatMap((x, i) => [i === 0 ? null : ', ', x.id === undefined ? h('span', { class: 'mv-text' }, x.text) : playerLink(x.id, x.text)]);
  return h('div', { class: 'mv-side' }, h('span', { class: 'mv-mark' }, clubLink(team)), h('span', { class: 'mv-got' }, ...names));
}

/** The year's biggest trades and signings (five at most of each; a heading only when it has rows). A row with the team's own men has the accent bar. */
function movesBlock(m: Moves | undefined): HTMLElement[] {
  if (m === undefined) return [];
  const out: HTMLElement[] = [];
  if (m.trades.length > 0) {
    const e = section('Biggest trades', h('ul', { class: 'mv-list plain' }, ...m.trades.map((t) => h('li', { class: `mv-row mv-trade${t.mine ? ' mine' : ''}` },
      h('span', { class: 'mv-date num' }, t.date), gotSide(t.a.id, t.aGets), gotSide(t.b.id, t.bGets)))));
    e.classList.add('os-trades');
    out.push(e);
  }
  if (m.signings.length > 0) {
    const e = section('Biggest signings', h('ul', { class: 'mv-list plain' }, ...m.signings.map((s) => h('li', { class: `mv-row mv-sign${s.mine ? ' mine' : ''}` },
      h('span', { class: 'mv-name' }, s.id === null ? h('span', { class: 'mv-text' }, s.name) : playerLink(s.id, s.name)),
      h('span', { class: 'mv-pos num' }, s.position),
      h('span', { class: 'mv-mark' }, clubLink(s.team.id)),
      h('span', { class: 'mv-terms num' }, `${s.years} YR \u00B7 ${capM(s.capHit)}`),
      h('span', { class: 'badge mv-kind' }, s.kind === 'fa' ? 'UFA' : 'RE-SIGNED')))));
    e.classList.add('os-signings');
    out.push(e);
  }
  return out;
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

type Signed = OffseasonView['signed'][number];
type Left = OffseasonView['left'][number];
const dash = () => h('span', { class: 'faint' }, '\u2014');

/** The summer's steps as a row of labels: the current one lit, the finished ones marked, each a link to its page (Ready stays a label). */
function stepsRow(v: OffseasonView): HTMLElement | null {
  const list = v.steps ?? [];
  if (list.length === 0) return null;
  const href: Record<string, string | undefined> = { lottery: '#/lottery', draft: '#/draft', resign: '#/contracts', fa: '#/free-agents' };
  return h('ul', { class: 'os-steps', 'aria-label': 'Steps of the summer' }, ...list.map((s) => {
    const cls = `step${s.on ? ' on' : ''}${s.done ? ' done' : ''}`;
    const to = href[s.key];
    return h('li', { class: cls, 'aria-current': s.on ? 'step' : null }, to === undefined ? h('span', null, s.label) : h('a', { href: to }, s.label));
  }));
}

/** Who joined the team in the market: name, position, the team he came from, the deal. */
function signedTable(list: Signed[]): HTMLElement {
  const cols: Column<Signed>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left', class: 'muted' },
    { key: 'from', label: 'From', value: (r) => r.from ?? '', align: 'left', render: (r) => (r.from === null ? dash() : chip(r.from)) },
    { key: 'terms', label: 'Deal', value: (r) => r.capHit, align: 'left', render: (r) => termsText(r) },
  ];
  return sortableTable<Signed>(cols, list, { class: 'compact os-signed-tbl' });
}

/** Who left it: name, position, where he went (or "Unsigned"), the deal. */
function leftTable(list: Left[]): HTMLElement {
  const cols: Column<Left>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left', class: 'muted' },
    { key: 'to', label: 'To', value: (r) => r.to ?? '', align: 'left', render: (r) => (r.to === null ? h('span', { class: 'muted' }, 'Unsigned') : chip(r.to)) },
    { key: 'terms', label: 'Deal', value: (r) => r.capHit ?? 0, align: 'left', last: (r) => r.capHit === null, render: (r) => (r.years === null || r.capHit === null ? dash() : termsText({ years: r.years, capHit: r.capHit })) },
  ];
  return sortableTable<Left>(cols, list, { class: 'compact os-left-tbl' });
}

export async function offseasonPage(app: App, root: HTMLElement, args: string[] = []): Promise<void> {
  const v: OffseasonView = await app.client.get({ kind: 'offseason' });
  // The same one next step as the top bar: the lottery, the draft, then the season.
  const step = app.summary?.summer ?? 'ready';
  const problems = v.problems ?? [];
  const legal = problems.length === 0;
  const start = () => step === 'ready'
    ? [h('button', { type: 'button', class: 'primary big os-start', 'data-start': '', disabled: !legal, onclick: () => { void app.startSeason(); } }, `Start ${v.next}`),
      legal ? null : h('span', { class: 'problems' }, ...problems.map((p) => h('a', { class: 'problem', href: '#/contracts' }, p)))]
    : step === 'resign' || step === 'fa'
      ? h('a', { class: 'btn primary big os-start', href: step === 'resign' ? '#/contracts' : '#/free-agents', 'data-step': step }, step === 'resign' ? 'Re-signing' : 'Free agency')
      : h('a', { class: 'btn primary big os-start', href: step === 'lottery' ? '#/lottery' : '#/draft', 'data-step': step }, step === 'lottery' ? 'Draft lottery' : 'Draft');
  const nick = (c: { id: string; name: string }) => splitClub(c.name).nick;

  const head = h('header', { class: 'os-head' },
    h('div', null,
      h('a', { class: 'mono-line', href: '#/playoffs' }, `${v.season} · Champion ›`),
      h('h1', { class: 'os-title' },
        h('span', { class: 'os-champ' }, logoMark(v.champion.id, 'l', 'dark'), nick(v.champion)),
        h('span', { class: 'pre' }, 'over'),
        h('span', { class: 'os-finalist' }, logoMark(v.finalist.id, 'm', 'dark'), nick(v.finalist)))),
    h('div', { class: 'os-foot' }, start()));
  bannerColour(head, v.champion.id);

  const awards = awardsBlock(v);
  const mine = section('Your team',
    h('div', { class: 'kvs' }, kv('Record', v.club.record), kv('Place', v.club.rank), kv('Playoffs', v.club.playoffs)));

  const retired = section('Retired', retiredBlock(v.retired),
    v.holes.length === 0 ? null : h('div', { class: 'os-holes' },
      h('h3', null, 'Lineup'),
      h('ul', { class: 'plain' }, ...v.holes.map((x) => h('li', null, x))),
      h('p', { class: 'more' }, h('a', { href: '#/lines' }, 'Lineup'))));

  const released = (v.released ?? []).length === 0 ? null : section('Released', retiredBlock(v.released ?? [], 'os-released'));
  const over = v.draft === undefined || v.draft.done;
  const steps = stepsRow(v);
  const signedList = v.signed ?? [], leftList = v.left ?? [];
  const market = signedList.length === 0 && leftList.length === 0 ? null : h('div', { class: 'os-two' },
    signedList.length === 0 ? null : (() => { const e = section('Signed', signedTable(signedList)); e.classList.add('os-signed'); return e; })(),
    leftList.length === 0 ? null : (() => { const e = section('Left', leftTable(leftList)); e.classList.add('os-left'); return e; })());
  const moves = movesBlock(v.moves);
  const tabs = [{ key: 'team', label: 'Team' }];
  if (awards) tabs.push({ key: 'awards', label: 'Awards' });
  if (moves.length) tabs.push({ key: 'moves', label: 'Trades & signings' });
  const active = tabs.find(t => t.key === args[0])?.key ?? 'team';
  const nav = h('nav', { class: 'tabs season-tabs', 'aria-label': 'Season review' },
    ...tabs.map(t => h('a', { href: t.key === 'team' ? '#/offseason' : '#/offseason/' + t.key,
      'aria-current': t.key === active ? 'page' : null }, t.label)));
  mine.classList.add('os-record');
  const team = h('div', { class: 'os-team', hidden: active !== 'team' }, mine,
    v.drafted === undefined ? null : section('Draft class', draftedTable(v.drafted)),
    retired, released,
    over ? h('div', { class: 'os-two' }, section('Risers', movers(v.risers, 'up')), section('Fallers', movers(v.fallers, 'down'))) : null,
    over ? section('New players', rookieTable(v.rookies)) : null,
    section('Re-signed', resignedTable(v.resigned)), market);
  root.append(head);
  if (steps) root.append(steps);
  if (tabs.length > 1) root.append(nav);
  if (awards) root.append(h('div', { hidden: active !== 'awards' }, awards));
  if (moves.length) root.append(h('div', { hidden: active !== 'moves' }, ...moves));
  root.append(team);
}
