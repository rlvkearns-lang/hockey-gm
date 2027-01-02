import archive from '../profile-archive.json';
import { positionLabel } from '../positions';
import { showPhotos } from './settings';
import { putHeadshot } from './portrait';
/**
 * Player (#/player/<id>): position, age, overall, style, badges and contract; ratings by group; the Seasons table (real and
 * simulated, regular season and playoffs); his awards; the game log. A retired man gets the Seasons table and awards only.
 * The back link returns to the page he was opened from.
 */
import { logoMark } from './logos';
import { capM, dateLong, dateShort, monthDay, money, signed, termsText, toi } from '../format';
import type { Contract, ContractYear } from '@hockey/league';
import { interviewNotes } from './draft-interview';
import { playerTalkHref, roleLink } from './talk';
import { autosave } from '../store';
import type { CareerRow, GameLogRow, PlayerView } from '../protocol';
import type { App } from './app';
import { clauseBadge, endBadge } from './badges';
import { bannerColour, clubLink, clubName, h, kv, playerHref, playerLink, potStars, section, stars, trendMark } from './dom';
import { carryMan } from './trade-card';
import { boxHref, resultLetter } from './games';
import { depthTab } from './depth';
import { hurtTag, medicalText } from './medical-list';
import { goalieStats, shown, skaterStats } from '../stat-keys';
import { statCol } from './stat-line';
import { sortableTable, type Column } from './table';

function portrait(v: PlayerView): HTMLElement | null {
  const team = v.club || v.freeAgent?.from;
  const mark = team ? logoMark(team, 'l', 'dark') : null;
  if (!v.nhlId && !mark) return null;
  const frame = h('div', { class: 'pl-photo' }, mark ?? v.name.slice(0, 1));
  if (v.nhlId && showPhotos()) {
    const photo = new Image();
    photo.alt = '';
    photo.referrerPolicy = 'no-referrer';
    photo.onload = () => frame.replaceChildren(photo);
    putHeadshot(photo, v.nhlId);
  }
  return frame;
}

function signingsBlock(v: History): HTMLElement | null {
  if (!v.signings?.length) return null;
  return section('Signings', v.signings.map(s => h('div', { class: 'pl-move' },
    h('span', null, s.season), clubLink(s.team, false), termsText(s))));
}

// These records predate the save. Resolve by NHL identity even after moves
// and retirement, without adding real transactions to the simulation ledger.
type History = Pick<PlayerView, 'nhlId' | 'moves' | 'signings'>;
type Archived = {
  trade?: NonNullable<History['moves']>[number];
  contract?: { signedBy: string; capHit: number };
};
const records: Readonly<Partial<Record<number, Archived>>> = archive;

export function historyBlock(v: History): HTMLElement | null {
  const prior = v.nhlId === undefined ? undefined : records[v.nhlId];
  const moves = [...(v.moves ?? [])];
  const old = prior?.trade;
  if (old && !moves.some(m => m.date === old.date && m.from === old.from && m.to === old.to)) moves.push(old);
  const trades = moves.length ? section('Trades', moves.map(m => h('div', { class: 'pl-move' },
    h('time', { datetime: m.date }, m.date), clubLink(m.from, false), '→', clubLink(m.to, false)))) : null;
  const deal = prior?.contract;
  const past = deal ? section('2025–26 contract',
    kv('Signed with', clubLink(deal.signedBy, false)),
    kv('Cap hit', '$' + deal.capHit.toLocaleString('en-US'))) : null;
  const panels = [signingsBlock(v), trades, past].filter((p): p is HTMLElement => p !== null);
  return panels.length > 1 ? h('div', { class: 'pl-history' }, ...panels) : panels[0] ?? null;
}

const POS: Record<string, string> = { C: 'Centre', LW: 'Left wing', RW: 'Right wing', LD: 'Defence (left)', RD: 'Defence (right)', G: 'Goalie' };
const height = (cm: number) => { const inches = Math.round(cm / 2.54); return `${Math.floor(inches / 12)}′${inches % 12}″`; };

/** A thin bar on the scale 40 to 99: an outlined track filled in the text colour. */
export const barWidth = (value: number) => `${Math.round(Math.max(0, Math.min(1, (value - 40) / 59)) * 100)}%`;
/** With a potential the bar has two parts: filled to the value, outlined to the potential. */
function bar(value: number, potential: number | null = null): HTMLElement {
  const fill = h('span', { class: 'rb-fill' });
  fill.style.width = barWidth(value);
  if (potential === null) return h('span', { class: 'rb', 'aria-hidden': 'true' }, fill);
  const outline = h('span', { class: 'rb-pot' });
  outline.style.width = barWidth(potential);
  return h('span', { class: 'rb has-pot', 'aria-hidden': 'true' }, outline, fill);
}

/** A category's number: one number, or the old one in grey then the new in green or red. */
function groupNumber(g: { average: number; was?: { average: number } }): HTMLElement {
  if (g.was === undefined || g.was.average === g.average) return h('span', { class: 'num' }, g.average);
  const up = g.average > g.was.average;
  const label = `${g.average}, ${up ? 'up' : 'down'} from ${g.was.average}`;
  return h('span', { class: 'rpair' }, h('span', { class: 'was num', 'aria-hidden': 'true' }, g.was.average), h('b', { class: `rval num ${up ? 'up' : 'down'}`, title: label, 'aria-label': label }, g.average));
}

/** One attribute's number: alone, or the old one in grey then the new one in green (up) or red (down) with the words for those who do not see colour. */
function rating(it: { value: number; was: number | null }): HTMLElement {
  if (it.was === null) return h('b', { class: 'rval num' }, it.value);
  const up = it.value > it.was;
  const label = `${it.value}, ${up ? 'up' : 'down'} from ${it.was}`;
  return h('span', { class: 'rpair' }, h('span', { class: 'was num', 'aria-hidden': 'true' }, it.was), h('b', { class: `rval num ${up ? 'up' : 'down'}`, title: label, 'aria-label': label }, it.value));
}

/** The POTENTIAL block under the overall: stars, the tier, how sure and the range; grey with the tier alone when locked. */
function potentialBlock(p: PlayerView['potential']): HTMLElement | null {
  if (p === null) return null;
  return h('div', { class: `pot${p.locked ? ' locked' : ''}` },
    h('h2', null, 'Potential'),
    h('div', { class: 'pot-row' },
      potStars(p.stars, p, 'pot-stars'),
      h('span', { class: 'pot-tier' }, p.tier),
      !p.locked && p.sure !== null ? h('span', { class: `pot-sure sure-${p.sure}` }, p.sure.toUpperCase()) : null,
      !p.locked && p.range !== null ? h('span', { class: 'pot-range num' }, `${p.range[0]}\u2013${p.range[1]}`) : null));
}

/** One fact: "2015 · Round 1 · Pick 1 · EDM", or "Undrafted"; nothing when the save does not know. */
function draftedFact(d: PlayerView['drafted']): HTMLElement | null {
  if (d === undefined) return null;
  return kv('Drafted', d === null ? 'Undrafted' : `${d.year} \u00b7 Round ${d.round} \u00b7 Pick ${d.pick} \u00b7 ${d.club}`);
}

/** His contract under Club / Next game: the headline numbers, then each season. Labels and numbers only. */
function contractBlock(c: Contract | null, exempt = false, noTrade?: string[]): HTMLElement {
  if (c === null) return h('div', { class: 'contract' }, h('h2', null, 'Contract'), h('p', { class: 'empty small' }, 'Contract — not on file'));
  const cols: Column<ContractYear>[] = [
    { key: 'season', label: 'Season', value: (y) => y.season, align: 'left', sortable: false },
    { key: 'cap', label: 'Cap hit', value: (y) => y.capHit, render: (y) => exempt ? 'Exempt' : money(y.capHit), sortable: false },
    { key: 'salary', label: 'Salary', value: (y) => y.salary, render: (y) => money(y.salary), sortable: false },
    { key: 'clause', label: 'Clause', value: (y) => y.clause ?? '', align: 'left', render: (y) => clauseBadge(y.clause, y.clause?.startsWith('M-') ? y.list ?? 10 : undefined) ?? '', sortable: false },
  ];
  return h('div', { class: 'contract' },
    h('h2', null, 'Contract'),
    h('div', { class: 'kvs' },
      kv('Cap hit', exempt ? 'Exempt' : money(c.capHit)),
      kv('Through', c.through),
      h('div', { class: 'kv kv-boxes' }, endBadge(c.expiry), clauseBadge(c.clause))),
    sortableTable<ContractYear>(cols, c.years, { class: 'compact contract-years' }),
    noTrade === undefined ? null : h('div', { class: 'no-go' }, h('h2', null, 'No-trade list'), h('div', { class: 'no-go-teams' }, ...noTrade.map((id) => logoMark(id, 'm')))));
}

/** His trade value and what makes it: a bar to the right for what lifts it, to the left for what holds it down. */
function valueBlock(v: PlayerView): HTMLElement | null {
  const x = v.value;
  if (x === undefined) return null;
  const c = v.contract;
  const rows = ([
    ['Rating', x.rating, null], ['Scoring', x.scoring, null], ['Years left', x.years, c === null ? null : c.through],
    [x.price < 0 ? 'Overpaid' : 'Cheap deal', x.price, c === null ? null : money(c.capHit)], ['Injury', x.injury, null], ['Fits a need', x.need, null],
  ] as const).map(([label, n, note]) => ({ label, n: Math.round(n), note })).filter((r) => r.n !== 0);
  const most = Math.max(1, ...rows.map((r) => Math.abs(r.n)));
  return h('div', { class: 'tv' }, h('div', { class: 'tv-head' }, h('h2', null, 'Trade value'), h('b', { class: 'num' }, String(Math.round(x.total)))),
    ...rows.map((r) => h('div', { class: 'tv-line' }, h('span', null, r.label, r.note === null ? null : h('small', { class: 'muted' }, r.note)),
      h('span', { class: `tv-track${r.n < 0 ? ' lo' : ''}`, 'aria-hidden': 'true' }, (() => { const i = h('i'); i.style.width = `${(50 * Math.abs(r.n)) / most}%`; return i; })()),
      h('b', { class: `num ${r.n < 0 ? 'loss' : ''}` }, signed(r.n)))));
}

type Phase = 'regular' | 'playoffs';
const PHASE_KEY = 'hockey-gm.rosterPhase';
function readPhase(): Phase {
  try { return localStorage.getItem(PHASE_KEY) === 'playoffs' ? 'playoffs' : 'regular'; } catch { return 'regular'; }
}
function writePhase(p: Phase): void {
  try { localStorage.setItem(PHASE_KEY, p); } catch { /* storage blocked: the choice lasts for this visit */ }
}

const CAREER_TITLES: Record<string, string> = {
  GP: 'Games', G: 'Goals', A: 'Assists', P: 'Points', '+/−': 'Plus-minus', PIM: 'Penalty minutes', S: 'Shots', 'TOI/GP': 'Ice time a game',
  W: 'Wins', L: 'Losses', OT: 'Overtime and shootout losses', 'SV%': 'Save percentage', GAA: 'Goals against a game', SO: 'Shutouts',
};

/** The seasons table with the Regular season / Playoffs switch the roster table uses (the choice is the same one). */
function careerBlock(v: PlayerView): HTMLElement {
  const c = v.career;
  const heads = c.columns.slice(2);
  const draw = (rows: CareerRow[]) => sortableTable<CareerRow>([
    { key: 'season', label: c.columns[0]!, value: (r) => r.label, align: 'left', sortable: false },
    { key: 'team', label: c.columns[1]!, value: (r) => r.team, align: 'left', sortable: false },
    ...heads.map((l, i) => ({ key: l, label: l, title: CAREER_TITLES[l] ?? l, value: (r: CareerRow) => r.cells[i] ?? '', align: 'right' as const, sortable: false })),
  ], rows, { class: 'compact career', scroll: true, empty: 'No games yet', rowClass: (r) => `career-${r.kind}` });
  const box = h('div', { class: 'career-tables' });
  let phase: Phase = readPhase();
  const show = () => {
    const rows = phase === 'playoffs' ? c.playoffs : c.regular;
    // The existing total already accounts for split seasons and weighted goalie rates.
    const total = rows.find(r => r.kind === 'total');
    const keys = heads.includes('SV%') ? ['GP', 'W', 'SV%', 'GAA'] : ['GP', 'G', 'A', 'P'];
    box.replaceChildren();
    if (total) {
      box.append(h('div', { class: 'career-summary', role: 'group', 'aria-label': 'Career totals' },
        h('span', { class: 'mono-line' }, phase === 'playoffs' ? 'Career playoffs' : 'Career regular season'),
        ...keys.map(key => h('div', null, h('span', { class: 'mono-line' }, key),
          h('b', { class: 'num' }, total.cells[heads.indexOf(key)] || '—')))));
    }
    box.append(draw(rows));
  };
  show();
  const btns = (['regular', 'playoffs'] as const).map((p) => h('button', {
    type: 'button', 'aria-pressed': String(p === phase),
    onclick: () => { if (phase === p) return; phase = p; writePhase(p); for (const b of btns) b.setAttribute('aria-pressed', String(b === btns[p === 'regular' ? 0 : 1])); show(); },
  }, p === 'regular' ? 'Regular season' : 'Playoffs'));
  return h('div', { class: 'career-block' }, h('div', { class: 'seg phase-switch', role: 'group', 'aria-label': 'Season or playoffs' }, ...btns), box);
}

/** One row an award: season, award, place. */
function awardsBlock(v: PlayerView): HTMLElement | null {
  if (v.awards.length === 0) return null;
  return section('Awards', h('table', { class: 'compact awards' },
    h('thead', null, h('tr', null, h('th', { class: 'l' }, 'Season'), h('th', { class: 'l' }, 'Award'), h('th', { class: 'l' }, 'Place'))),
    h('tbody', null, ...v.awards.map((a) => h('tr', null, h('td', { class: 'l' }, a.season), h('td', { class: 'l' }, a.label), h('td', { class: 'l' }, a.place))))));
}

/** What the GM can do about him, at the end of the profile tabs: a talk with one of his own, a trade. */
function actions(app: App, v: PlayerView): HTMLElement | null {
  const talk = v.mine && v.freeAgent === undefined && v.retired !== true && !v.assignment ? h('a', { class: 'talk-man', href: playerTalkHref(v.id), 'aria-label': `Talk to ${v.name}` }, 'Talk') : null, sign = talk !== null && v.canSign === true ? h('a', { class: 'talk-man', href: `${playerTalkHref(v.id)}/offer`, 'aria-label': `Re-sign ${v.name}` }, 'Re-sign') : null, trade = tradeButton(app, v);
  return talk === null && trade === null ? null : h('div', { class: 'pl-acts' }, talk, sign, trade);
}

/** "Trade" at the end of the profile tabs while the window is open: opens the Trades page with him in the deal (another team's man in its box, the GM's own in his). */
function tradeButton(app: App, v: PlayerView): HTMLElement | null {
  const t = app.summary?.trade;
  if (v.assignment || t === undefined || t === null || !t.open || v.freeAgent !== undefined || v.retired === true || v.contract === null || v.club === '') return null;
  return h('button', {
    type: 'button', class: 'mini trade-man', 'data-act': 'trade', 'aria-label': `Trade ${v.name}`,
    onclick: () => { carryMan(v.mine ? null : v.club, v.id); app.go('#/trades'); },
  }, 'Trade');
}

function seasonStrip(v: PlayerView, season?: string): HTMLElement | null {
  const line = v.playoffs?.gp ? v.playoffs : v.regular;
  if (!line) return null;
  const stats: [string, number | string][] = 'saves' in line
    ? goalieStats('gp', 'w', 'l', 'otl', 'saves', 'savePct', 'gaa', 'shutouts').map((st): [string, string] => [st.label,
      shown(st, (st.key === 'savePct' && !line.sa) || (st.key === 'gaa' && !line.toi) ? null : (line as unknown as Record<string, number>)[st.key])])
    : skaterStats('gp', 'g', 'a', 'p', 'plusMinus', 'shots', 'shootingPct', 'hits', 'blocks', 'toiPerGame', 'ppp', 'faceoffPct').map((st): [string, string] => [st.label,
      shown(st, (st.key === 'shootingPct' && line.shots === 0) || (st.key === 'toiPerGame' && line.gp === 0) || (st.key === 'faceoffPct' && line.faceoffsWon + line.faceoffsLost === 0) ? null : (line as unknown as Record<string, number>)[st.key])]);
  const phase = line === v.playoffs ? 'Playoffs' : 'Regular season';
  // A trade moves the combined regular-season line to the player's new team.
  const team = line === v.regular && v.teams && v.teams.length > 1 ? 'TOT' : line.club;
  return h('div', { class: 'pl-strip' + ('saves' in line ? '' : ' skater-strip'), role: 'group', 'aria-label': phase },
    h('div', { class: 'strip-team', title: phase },
      h('span', { class: 'mono-line' }, line === v.playoffs ? phase : season || phase),
      h('b', null, team)),
    ...stats.map(([key, val]) => h('div', null, h('span', { class: 'mono-line' }, key), h('b', { class: 'num' }, val))));
}

/** The overview uses a light extension behind the current rating, on the same scale as Attributes. */
function skillLine(item: PlayerView['ratings'][number]['items'][number]): HTMLElement {
  const track = bar(item.value);
  if (item.potential !== null) track.style.setProperty('--shown-pot', barWidth(item.potential));
  return h('div', { class: 'skill-line' }, h('span', null, item.label), track,
    h('b', null, item.value), h('span', null, item.potential ?? '—'));
}

function recentGames(v: PlayerView): HTMLElement {
  const recent = [...v.log].sort((a,b) => b.date.localeCompare(a.date)).slice(0,5);
  const heading = h('h2', null, v.logCovers === 'all' ? 'Last five' : 'Recent games');
  const first = recent[0];
  if (!first) return h('section', null, heading, h('p', { class: 'empty' }, v.logCovers === 'all' ? 'No games recorded' : 'No game logs available'));
  // Only share the month heading when it applies to every row.
  const month = recent.every(g => g.date.slice(0,7) === first.date.slice(0,7))
    ? monthDay(first.date).slice(0,3) : null;
  const goalie = v.position === 'G';
  const labels = [month ?? 'Date', 'Opp', 'Res', ...(goalie ? ['SA','SV','GA'] : ['G','A','P'])];
  return h('section', { class: month ? 'recent-games one-month' : 'recent-games' }, heading,
    h('div', { class: 'recent-line labels' }, ...labels.map(x => h('span', null, x))),
    ...recent.map(g => h('a', { class: 'recent-line', href: boxHref(g.id) },
      h('time', { datetime: g.date, title: dateLong(g.date), 'aria-label': dateLong(g.date) },
        month ? Number(g.date.slice(-2)) : monthDay(g.date)),
      h('span', null, logoMark(g.opp), g.opp),
      h('strong', { class: g.outcome === 'W' ? 'won' : '' }, g.result),
      ...(goalie ? [g.sa,g.sv,g.ga] : [g.g,g.a,g.g+g.a]).map(x => h('span', null, x)))));
}

function overview(v: PlayerView, facts: HTMLElement): HTMLElement {
  const skills = v.ratings.flatMap(group => group.items).sort((a,b) => b.value - a.value).slice(0,7);
  return h('div', { class: 'pl-overview' },
    h('section', null, h('h2', null, 'Attributes', h('small', null, 'Now / Pot')), ...skills.map(skillLine)),
    recentGames(v), facts);
}

/** All skill bars share the Attributes scale. Only draw potential the profile already shows. */
function skillBar(label: string, value: number, potential?: number): HTMLElement {
  const track = h('span', { class: 'dev-track', 'aria-hidden': 'true' });
  track.style.setProperty('--rating', barWidth(value));
  if (potential !== undefined) track.style.setProperty('--potential', barWidth(potential));
  return h('span', { class: 'dev-rating' }, h('span', null, label), track,
    h('b', null, value, potential === undefined ? null : h('span', null, ' / ', potential)));
}

function development(v: PlayerView): HTMLElement | null {
  const skills = v.ratings.flatMap(g => g.items);
  const changes = skills.flatMap(it => it.was === null || it.was === it.value ? [] :
    [{ label: it.label, was: it.was, value: it.value, delta: it.value - it.was }]);
  const extent = Math.max(1, ...changes.map(it => Math.abs(it.delta)));
  const room = skills.filter(it => it.potential !== null && it.potential > it.value);
  const report = v.potential || v.style || v.badges.length;
  if (!report && !skills.length) return null;

  return h('div', { class: 'pl-development' },
    skills.length ? h('section', { class: 'dev-skills' }, h('h2', null, 'Skill ratings'),
      ...v.ratings.map(g => h('details', null,
        h('summary', null, skillBar(g.group, g.average)),
        ...g.items.map(it => skillBar(it.label, it.value))))) : null,
    changes.length ? h('section', { class: 'dev-recent' }, h('h2', null, 'Last 30 days'),
      ...changes.map(({label, was, value, delta}) => {
        const fill = h('i', { class: delta < 0 ? 'down' : 'up' });
        fill.style.width = `${50 * Math.abs(delta) / extent}%`;
        return h('div', { class: 'pl-change' },
          h('span', null, label), h('span', null, was, ' → ', value),
          h('span', { class: 'dev-axis', 'aria-hidden': 'true' }, fill), h('b', null, signed(delta)));
      })) : null,
    report || room.length ? h('section', { class: 'dev-outlook' }, potentialBlock(v.potential),
      v.style ? h('p', { class: 'style' }, [v.style.primary, v.style.secondary].filter(Boolean).join(' · ')) : null,
      v.badges.length ? h('p', { class: 'badges' }, ...v.badges.map(b => h('span', { class: 'badge' }, b))) : null,
      room.length ? h('h2', null, 'Now / Pot') : null,
      ...room.map(it => skillBar(it.label, it.value, it.potential!))) : null);
}

// A tab belongs to this visit. Keep Back for the previous screen and let a
// redraw (including Advance) restore the view from the current address.
function profileViews(app: App, root: HTMLElement, id: string, tab: string | undefined,
  strip: HTMLElement | null, views: [string, HTMLElement | null][], action: HTMLElement | null = null): HTMLElement {
  const nav = h('div', { class: 'profile-nav', role: 'group', 'aria-label': 'Player views' });
  const content = h('div', { class: 'pl-main' });
  const slug = (name: string) => name.toLowerCase().replaceAll(' ', '-');
  const first = views.find(([, view]) => view)?.[0];
  const selected = views.find(([name, view]) => view && slug(name) === tab)?.[0] ?? first;
  const address = (name: string) => playerHref(id) + (name === first ? '' : '/' + slug(name));
  if (tab && selected && slug(selected) !== tab) app.replaceAddress?.(address(selected), root);
  for (const [name, view] of views) {
    if (!view) continue;
    const panel = h('div', { hidden: name !== selected, 'data-panel': slug(name) }, view);
    const button = h('button', { type: 'button', 'data-view': name, 'aria-pressed': String(!panel.hidden), onclick: () => {
      for (const sibling of content.children) (sibling as HTMLElement).hidden = sibling !== panel;
      for (const link of nav.querySelectorAll('[aria-pressed]')) link.setAttribute('aria-pressed', String(link === button));
      app.replaceAddress?.(address(name), root);
    } }, name);
    nav.append(button);
    // Keep awards with the season record, while optional tabs follow the
    // fixed Overview through Contract controls in visual and keyboard order.
    const career = name === 'Awards' && content.querySelector('[data-panel="career"]');
    if (career) career.after(panel);
    else content.append(panel);
  }
  return h('div', { class: 'pl-views' }, h('div', { class: 'pl-nav' }, nav, action), strip, content);
}

function filmNotes(rookie: string, film: NonNullable<PlayerView['film']>): HTMLElement {
  const review = film.review;
  const rows = [{ span: 'Trial', ...film.run }];
  const later = review ? review.after : film.since;
  if (later) rows.push({ span: 'After ' + monthDay(review?.date ?? film.requested), ...later });
  return h('section', { class: 'panel' },
    h('h2', null, '5v5 · ', h('a', { href: playerTalkHref(film.veteran), 'aria-label': 'Talk with ' + film.name }, film.name)),
    review ? h('div', { class: 'kvs' },
      kv('Game', h('a', { href: boxHref(review.game) }, monthDay(review.played), ' · ', review.opponent)),
      kv('Focus', review.focus === 'for' ? 'Creating attempts' : 'Limiting attempts'),
      kv('Reviewed', monthDay(review.date)),
      review.checked ? kv('Follow-up', monthDay(review.checked)) : null) : null,
    sortableTable<typeof rows[number]>([
      { key: 'span', label: 'Span', value: r => r.span, sortable: false },
      { key: 'gp', label: 'GP', title: 'Games together', value: r => r.games, sortable: false },
      { key: 'toi', label: 'TOI', title: 'Time together', value: r => r.seconds, render: r => toi(r.seconds), sortable: false },
      { key: 'attempts', label: 'Attempts F/A', title: 'Shot attempts for / against', align: 'right',
        value: r => r.for + ' / ' + r.against, sortable: false },
    ], rows, { class: 'compact', scroll: true }),
    review ? h('div', { class: 'row' },
      h('a', { class: 'btn', href: '#/lines' }, 'Lineup'),
      review.ready && !review.checked
        ? h('a', { class: 'btn', href: playerTalkHref(rookie) }, 'Compare in Talk') : null) : null);
}

function playerNotes(v: PlayerView): HTMLElement | null {
  const film = v.film ? filmNotes(v.id, v.film) : null;
  if (!v.interview?.length) return film;
  const transcript = interviewNotes(v.name, v.interview);
  return film ? h('div', { class: 'pl-history' }, film, transcript) : transcript;
}

export async function playerPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const id = decodeURIComponent(args[0] ?? '');
  const v: PlayerView = await app.client.get({ kind: 'player', id });
  const goalie = v.position === 'G';
  const reserve = v.assignment === 'Minors' && v.contract === null;
  if (v.retired === true || reserve) {
    const status = v.released ? 'Released' : v.unsigned ? 'Unsigned' : 'Retired';
    const banner = h('div', { class: 'pl-banner' }, reserve ? null : portrait(v),
      h('div', { class: 'pl-bio' }, reserve ? null : h('div', { class: 'mono-line' }, clubName(v.club)),
        h('div', { class: 'pl-name' }, h('h1', null, v.name)),
        h('div', { class: 'mono-line' }, POS[v.position] ?? v.position, v.age > 0 ? ` · ${v.age} yrs` : '')),
      v.overall > 0 ? h('div', { class: 'big-ovr num', title: 'Overall' }, v.overall) : null);
    bannerColour(banner, v.club);
    root.append(
      h('p', { class: 'back' }, h('a', { href: app.from?.hash ?? '#/home' }, '‹ ', app.from?.label ?? 'Home')),
      h('div', { class: 'pl-id pl-profile retired' }, banner, roleLink(v),
        h('div', { class: 'kvs alumni-facts' }, reserve ? kv('Assignment', v.assignment) : kv('Status', status),
          kv(reserve ? 'Last team' : 'Team', clubLink(v.club, true)), draftedFact(v.drafted)),
        profileViews(app, root, id, args[1], null, [['Career', section('Seasons', careerBlock(v))],
          ['Awards', awardsBlock(v)], ['Transactions', historyBlock(v)],
          ['Notes', v.interview?.length ? interviewNotes(v.name, v.interview) : null]])));
    return;
  }

  const status = v.medical ? 'Out' : v.status === 'scratched' ? 'Scratched' : v.status === 'reserve' ? 'Not dressed' : v.slot ?? 'Dressed';
  const hand = goalie ? (v.catches === 'R' ? 'Catches R' : 'Catches L') : v.shoots === 'R' ? 'Shoots R' : 'Shoots L';
  const metric = (label: string | HTMLElement, value: string | number) => h('div', null,
    h('span', { class: 'mono-line' }, label),
    h('strong', { class: String(value).replaceAll(' ', '').length > 7 ? 'long-value' : null }, value));
  const banner = h('div', { class: 'pl-banner' }, portrait(v), h('div', { class: 'pl-bio' },
    h('div', { class: 'mono-line' }, `${v.freeAgent ? 'Free agent' : clubName(v.club)}　/　#${v.number}`),
    h('div', { class: 'pl-name' }, h('h1', { style: '--letters:' + v.name.length }, v.name)),
    v.medical ? hurtTag(v.medical) : null,
    v.style ? h('div', { class: 'pl-type' }, v.styleLabel ?? v.style.primary) : null,
    h('div', { class: 'pl-details' }, ...[positionLabel(v), `${v.age} yrs`, hand, height(v.heightCm), `${Math.round(v.weightKg * 2.2046)} lb`]
      .map(detail => h('span', null, detail))),
    ), h('div', { class: 'pl-metrics' },
      h('div', { class: 'big-ovr num', title: 'Overall' }, h('span', { class: 'mono-line' }, 'OVR'), h('strong', null, v.overall, trendMark(v.trend))),
      metric('Pot', v.potential?.range && !v.potential.locked ? v.potential.range.join('–') : v.potential?.tier ?? '—'),
      v.assignment ? metric('Cap hit', 'Exempt') : v.freeAgent ? metric('Asking', capM(v.freeAgent.ask.capHit)) : metric('Cap hit', v.contract ? capM(v.contract.capHit) : '—'),
      v.freeAgent ? metric('Years', v.freeAgent.ask.years) :
        metric(h('span', null, h('span', { class: 'signed-prefix' }, 'Signed '), 'through'), v.contract?.through ?? '—')));
  bannerColour(banner, v.freeAgent ? v.freeAgent.from ?? '' : v.club);
  const unit = v.deployment;
  const head = h('aside', { class: 'pl-facts' },
    h('h2', null, 'Team', unit ? h('small', null, unit.label) : null),
    ...(unit?.members ?? []).map(m => h('div', { class: 'pl-mate' },
      h('span', { class: 'mono-line' }, m.role),
      m.id === v.id ? h('strong', null, m.name) : playerLink(m.id, m.name))),
    h('div', { class: 'kvs' },
      kv('Team', v.freeAgent ? 'Free agent' : clubLink(v.club, true)),
      v.freeAgent ? kv('Asks', termsText(v.freeAgent.ask)) : null,
      v.freeAgent ? kv('Last team', v.freeAgent.from === null ? '—' : clubLink(v.freeAgent.from, true)) : null,
      v.teams && v.teams.length > 1 ? kv('This season', h('span', { class: 'teams-season' }, ...v.teams.map(t => clubLink(t, false)))) : null,
      v.assignment ? kv('Assignment', v.assignment) : null,
      v.freeAgent ? null : kv('Next game', status),
      v.medical ? kv('Injured', medicalText(v.medical)) : null,
      v.injuryGame ? kv('Game', h('a', { href: boxHref(v.injuryGame.game) }, dateShort(v.injuryGame.date))) : null,
      draftedFact(v.drafted)));

  const ratings = h('section', { class: 'panel' }, h('div', { class: 'ratings' }, ...v.ratings.map((g) => h('div', { class: 'rgroup' },
    h('h2', null, h('span', { class: 'rname' }, g.group), h('span', { class: 'rhead' }, stars(g.stars, g.was === undefined ? {} : { change: { from: g.was.stars, to: g.stars } }), groupNumber(g))),
    h('div', { class: 'rlist' }, ...g.items.map((it) => h('div', { class: 'attr' }, h('span', { class: 'rname' }, it.label), rating(it), bar(it.value, it.potential))))))));

  const seasons = section('Seasons', careerBlock(v));

  const logCols: Column<GameLogRow>[] = [
    { key: 'date', label: 'Date', value: (r) => r.date, align: 'left', ascFirst: true, render: (r) =>
      h('a', { href: boxHref(r.id), 'aria-label': r.label ? `${r.label}, ${dateLong(r.date)}` : dateLong(r.date) },
        h('span', { class: 'weekday' }, r.label ?? dateShort(r.date).slice(0, 3)), ' ', monthDay(r.date)) },
    { key: 'opp', label: 'Opp', value: (r) => r.opp, align: 'left', render: (r) => h('span', { class: 'opp' }, h('span', { class: 'vs' }, r.home ? 'vs' : '@'), clubLink(r.opp)) },
    { key: 'res', label: 'Result', value: (r) => r.result, align: 'left', render: (r) => h('a', { href: boxHref(r.id), class: 'res' }, resultLetter({ letter: r.outcome, cls: r.outcome === 'W' ? 'rl-w' : r.outcome === 'L' ? 'rl-l' : 'rl-otl' }), ` ${r.result.slice(2)}`) },
    ...(goalie ? [
      { key: 'dec', label: 'Dec', value: (r: GameLogRow) => r.decision ?? '', align: 'left' as const },
      ...goalieStats('sa', 'saves', 'ga', 'savePct', 'toi').map((st) => statCol<GameLogRow>(st, (r) => (st.key === 'saves' ? r.sv : st.key === 'savePct' ? (r.sa > 0 ? r.sv / r.sa : null) : (r as unknown as Record<string, number>)[st.key] ?? 0))),
    ] : skaterStats('g', 'a', 'p', 'plusMinus', 'shots', 'hits', 'blocks', 'toi', 'pim', 'fights').map((st) => statCol<GameLogRow>(st, (r) => (st.key === 'p' ? r.g + r.a : (r as unknown as Record<string, number>)[st.key] ?? 0)))),
  ];
  const log = section('Game log',
    v.logCovers === 'all' ? null : h('p', { class: 'empty' }, 'Available games'),
    sortableTable(logCols, v.log, { class: 'compact player-log', scroll: true, empty: v.logCovers === 'all' ? 'No games played yet.' : 'No game logs available' }));

  root.append(
    h('p', { class: 'back' }, h('a', { href: app.from?.hash ?? (v.freeAgent !== undefined ? '#/free-agents' : v.mine ? '#/roster' : `#/club/${v.club}`) }, '‹ ', app.from?.label ?? (v.freeAgent !== undefined ? 'Free agents' : v.mine ? 'Your team' : clubName(v.club)))),
    h('div', { class: 'pl-id pl-profile' }, banner, roleLink(v), profileViews(app, root, id, args[1], seasonStrip(v, app.summary?.season), [
      ['Overview', overview(v, head)], ['In depth', depthTab(v)], ['Attributes', ratings], ['Development', development(v)], ['Game log', log],
      ['Career', seasons], ['Contract', v.freeAgent ? null : h('div', { class: 'pl-deal' }, contractBlock(v.contract, !!v.assignment, v.noTrade), valueBlock(v))],
      ['Transactions', historyBlock(v)], ['Awards', awardsBlock(v)],
      ['Notes', playerNotes(v)],
    ], actions(app, v))));
}
