/**
 * Roster (#/roster: the user club, with a scratch / dress toggle) and a club page (#/club/<id>: any club, read-only):
 * the record, skaters and goalies with position, age, overall, style, badges, where each plays and the season line.
 */
import { dateShort, decimal, money, ord, pct3, record, signed, toi } from '../format';
import type { LineGroupKey, LinesView, RosterRow, RosterStats, RosterView } from '../protocol';
import { autosave } from '../store';
import { typeAbbr } from '../type-abbr';
import type { App } from './app';
import { clubName, h, kv, playerLink, potStars, teamTabs, trendMark } from './dom';
import { logoMark } from './logos';
import { boxHref, opponent, resultCell } from './games';
import { sortableTable, type Column } from './table';


/** Which season the stat columns show; remembered for the visit (localStorage `hockey-gm.rosterPhase`). */
type Phase = 'regular' | 'playoffs';
const PHASE_KEY = 'hockey-gm.rosterPhase';
function readPhase(): Phase {
  try { return localStorage.getItem(PHASE_KEY) === 'playoffs' ? 'playoffs' : 'regular'; } catch { return 'regular'; }
}
function writePhase(p: Phase): void {
  try { localStorage.setItem(PHASE_KEY, p); } catch { /* storage blocked: the choice lasts for this visit */ }
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** "Short bench: 16 skaters dressed" when fewer than 18 skaters or 2 goalies dress; null for a full bench. */
export function shortBench(d: { skaters: number; goalies: number }): string | null {
  const parts = [d.skaters < 18 ? `${count(d.skaters, 'skater')} dressed` : null, d.goalies < 2 ? `${d.goalies === 0 ? 'no goalie' : count(d.goalies, 'goalie')} dressed` : null].filter((x) => x !== null);
  return parts.length === 0 ? null : `Short bench: ${parts.join(', ')}`;
}

function statusCell(r: RosterRow): HTMLElement {
  if (r.status === 'scratched') return h('span', { class: 'st st-out' }, 'Scratched');
  if (r.status === 'reserve') return h('span', { class: 'st st-res', title: 'Not in the line-up for the next game' }, 'Not dressed');
  return h('span', { class: 'st' }, r.slot ?? 'Dressed');
}

export async function rosterPage(app: App, root: HTMLElement, args: string[], route = 'roster'): Promise<void> {
  const clubId = route === 'club' ? decodeURIComponent(args[0] ?? '') : undefined;
  const v: RosterView = await app.client.get(clubId === undefined ? { kind: 'roster' } : { kind: 'roster', club: clubId });
  const editable = v.mine && route === 'roster';
  const lines: LinesView | null = route === 'club' ? await app.client.get({ kind: 'lines', club: v.club }) : null;
  const rec = v.record;

  const toggle = (r: RosterRow) => h('button', {
    type: 'button', class: 'mini', 'data-scratch': r.id, 'aria-label': `${r.status === 'scratched' ? 'Dress' : 'Scratch'} ${r.name} (${r.position})`,
    onclick: async (e: Event) => {
      const btn = e.currentTarget as HTMLButtonElement;
      btn.disabled = true;
      try {
        const out = r.status !== 'scratched';
        const res = await app.client.scratch(r.id, out);
        app.setSummary(res.summary);
        void autosave(res.summary);
        const short = shortBench(res.dressed);
        app.status((out
          ? `${r.name} (${r.position}) scratched.${res.freed.length > 0 ? ` His place (${res.freed.join(', ')}) is the coach's to fill.` : ''}`
          : `${r.name} (${r.position}) is available again.`) + (short === null ? '' : ` ${short}.`));
        app.refresh();
      } catch (err) {
        app.status(`Not changed: ${(err as Error).message}`);
        btn.disabled = false;
      }
    },
  }, r.status === 'scratched' ? 'Dress' : 'Scratch');

  // The left part stays put while the rest scrolls sideways inside the table's box (widths in px; at phone width only the name stays).
  const dress: Column<RosterRow>[] = editable ? [{ key: 'act', label: 'Dress', title: 'Scratch or dress', value: (r) => (r.status === 'scratched' ? 1 : 0), align: 'left', render: (r: RosterRow) => toggle(r), stick: 92 }] : [];
  const name: Column<RosterRow> = { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name), stick: 168, class: 'stick-name' };
  const num: Column<RosterRow> = { key: 'num', label: '#', value: (r) => r.number, stick: 44 };
  const pos: Column<RosterRow> = { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left', stick: 48 };
  const ovr: Column<RosterRow> = { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, render: (r) => [trendMark(r.trend), r.overall], class: 'strong', stick: 64 };
  // Potential in stars after OVR, grey once it has stopped moving; only when the save grows its men. At 900px and below only the name sticks.
  const growth = v.rows.some((r) => r.potential !== null);
  const pot: Column<RosterRow>[] = growth ? [{ key: 'pot', label: 'POT', title: 'Potential', value: (r) => r.potential?.stars ?? 0, render: (r) => (r.potential === null ? '' : potStars(r.potential.stars, r.potential)), stick: 84 }] : [];
  const age: Column<RosterRow> = { key: 'age', label: 'Age', value: (r) => r.age };
  const next: Column<RosterRow> = { key: 'status', label: 'Next game', value: (r) => (r.status === 'scratched' ? 'zz' : r.status === 'reserve' ? 'z' : r.slot ?? ''), align: 'left', render: (r) => statusCell(r) };
  // Cap hit and the year the contract ends in; a man with none on file sorts last either way.
  const cap: Column<RosterRow> = { key: 'cap', label: 'CAP', title: 'Cap hit', value: (r) => r.cap ?? 0, last: (r) => r.cap === null, render: (r) => (r.cap === null ? '—' : money(r.cap)) };
  const until: Column<RosterRow> = { key: 'until', label: 'UNTIL', title: 'Contract ends', value: (r) => r.until ?? 0, last: (r) => r.until === null, render: (r) => (r.until === null ? '—' : String(r.until)), ascFirst: true };
  const isD = (r: RosterRow) => r.position === 'LD' || r.position === 'RD';
  const skaters = [...v.rows.filter((r) => r.position !== 'G' && !isD(r)), ...v.rows.filter(isD)], goalies = v.rows.filter((r) => r.position === 'G');
  const rowClass = (r: RosterRow) => (r.status === 'scratched' ? 'out' : r.status === 'reserve' ? 'reserve' : '');
  const hasPlayoffs = v.hasPlayoffs;
  let phase: Phase = hasPlayoffs ? readPhase() : 'regular';
  let sort: { key: string; desc: boolean } | undefined;
  /** The season line a stat column reads: the regular season's (on the row), or the playoffs' (null for a man with none). */
  const line = (r: RosterRow): RosterStats | null => (phase === 'playoffs' ? r.playoffs : r);
  const stat = (key: string, label: string, title: string, value: (s: RosterStats) => number, render?: (s: RosterStats) => string, more: Partial<Column<RosterRow>> = {}): Column<RosterRow> => ({
    key, label, title, value: (r) => { const s = line(r); return s === null ? 0 : value(s); },
    render: (r) => { const s = line(r); return s === null ? '' : render ? render(s) : String(value(s)); },
    ...(phase === 'playoffs' ? { last: (r: RosterRow) => r.playoffs === null } : {}), ...more,
  });
  const skaterCols = (): Column<RosterRow>[] => [
    ...dress, num, name, pos, ovr, ...pot,
    stat('gp', 'GP', 'Games played', (s) => s.gp, undefined, { class: 'sep' }),
    stat('g', 'G', 'Goals', (s) => s.g),
    stat('a', 'A', 'Assists', (s) => s.a),
    stat('p', 'P', 'Points', (s) => s.p, undefined, { class: 'strong' }),
    stat('pm', '+/−', 'Plus-minus', (s) => s.plusMinus, (s) => signed(s.plusMinus)),
    stat('pim', 'PIM', 'Penalty minutes', (s) => s.pim),
    stat('fgt', 'FGT', 'Fights', (s) => s.fights),
    stat('s', 'S', 'Shots on goal', (s) => s.shots),
    stat('sp', 'S%', 'Shooting percentage', (s) => s.shootingPct, (s) => (s.shots === 0 ? '' : decimal(100 * s.shootingPct, 1))),
    stat('hit', 'HIT', 'Hits', (s) => s.hits),
    stat('blk', 'BLK', 'Blocked shots', (s) => s.blocks),
    stat('tk', 'TK', 'Takeaways', (s) => s.takeaways),
    stat('gv', 'GV', 'Giveaways', (s) => s.giveaways),
    stat('fo', 'FO%', 'Faceoffs won', (s) => s.faceoffPct, (s) => (s.faceoffs === 0 ? '' : decimal(100 * s.faceoffPct, 1))),
    stat('ppg', 'PPG', 'Power-play goals', (s) => s.ppg),
    stat('ppp', 'PPP', 'Power-play points', (s) => s.ppp),
    stat('shg', 'SHG', 'Short-handed goals', (s) => s.shg),
    stat('gwg', 'GWG', 'Game-winning goals', (s) => s.gwg),
    stat('toi', 'TOI/GP', 'Ice time a game', (s) => s.toiPerGame, (s) => (s.gp > 0 ? toi(s.toiPerGame) : '')),
    stat('toipp', 'PP/GP', 'Power-play ice time a game', (s) => s.toiPpPerGame, (s) => (s.gp > 0 ? toi(s.toiPpPerGame) : '')),
    stat('toish', 'SH/GP', 'Short-handed ice time a game', (s) => s.toiShPerGame, (s) => (s.gp > 0 ? toi(s.toiShPerGame) : '')),
    { ...next, class: 'sep' }, age, cap, until,
    { key: 'style', label: 'Style', value: (r) => r.style ?? '', align: 'left', class: 'wrap', render: (r) => (r.style === null ? '' : h('span', { title: r.secondary ? `${r.style} · Secondary: ${r.secondary}` : r.style }, typeAbbr(r.style) ?? r.style)) },
    { key: 'badges', label: 'Badges', value: (r) => r.badges.length, align: 'left', class: 'wrap', render: (r) => h('span', { class: 'badges' }, ...r.badges.map((b) => h('span', { class: 'badge' }, b))) },
  ];
  const goalieCols = (): Column<RosterRow>[] => [
    ...dress, num, name, { ...pos, key: 'gpos', label: 'Pos', value: () => 'G' }, ovr, ...pot,
    stat('gp', 'GP', 'Games played', (s) => s.gp, undefined, { class: 'sep' }),
    stat('gs', 'GS', 'Games started', (s) => s.gs),
    stat('w', 'W', 'Wins', (s) => s.w),
    stat('l', 'L', 'Losses', (s) => s.l),
    stat('otl', 'OT', 'Overtime and shootout losses', (s) => s.otl),
    stat('sa', 'SA', 'Shots against', (s) => s.shotsAgainst),
    stat('sv', 'SV', 'Saves', (s) => s.saves),
    stat('svp', 'SV%', 'Save percentage', (s) => s.savePct, (s) => (s.gp > 0 ? pct3(s.savePct) : '')),
    stat('gaa', 'GAA', 'Goals against a game', (s) => s.gaa, (s) => (s.gp > 0 ? decimal(s.gaa, 2) : ''), { ascFirst: true }),
    stat('so', 'SO', 'Shutouts', (s) => s.shutouts),
    { ...next, class: 'sep' }, age, cap, until,
  ];
  const tableBox = h('div', { class: 'roster-tables' });
  const keep = { onSorted: (key: string, desc: boolean) => { sort = { key, desc }; } };
  const drawTables = () => {
    const opts = { class: 'compact roster', rowClass, scroll: true, ...keep };
    const sk = sortableTable<RosterRow>(skaterCols(), skaters, { ...opts, ...(sort ? { sort } : {}), group: (r) => (isD(r) ? 'DEFENCE' : 'FORWARDS'), groupLabel: (k, n) => `${k} · ${n}` });
    const gk = sortableTable<RosterRow>(goalieCols(), goalies, { ...opts, ...(sort ? { sort } : {}), group: () => 'GOALIES', groupLabel: (k, n) => `${k} · ${n}` });
    tableBox.replaceChildren(sk, gk);
  };
  drawTables();
  const phaseBtns = (['regular', 'playoffs'] as const).map((p) => h('button', {
    type: 'button', 'aria-pressed': String(p === phase),
    onclick: () => { if (phase === p) return; phase = p; writePhase(p); for (const b of phaseBtns) b.setAttribute('aria-pressed', String(b === phaseBtns[p === 'regular' ? 0 : 1])); drawTables(); },
  }, p === 'regular' ? 'Regular season' : 'Playoffs'));
  const phaseSwitch = hasPlayoffs ? h('div', { class: 'seg phase-switch', role: 'group', 'aria-label': 'Season or playoffs' }, ...phaseBtns) : null;

  const head = h('div', { class: 'page-head' },
    h('h1', null, ...(editable ? ['Team'] : [logoMark(v.club, 'm'), clubName(v.club)])),
    editable ? teamTabs('roster') : v.mine ? h('a', { href: '#/roster', class: 'btn' }, 'Your team') : null,
    h('a', { href: `#/prospects/${encodeURIComponent(v.club)}`, class: 'btn small' }, 'Prospects'));
  const short = shortBench(v.dressed);
  const lineup = v.mine ? kv('Line-up', editable ? h('a', { href: '#/lines' }, v.lineup === 'coach' ? 'Coach picks' : 'Your lines') : v.lineup === 'coach' ? 'Coach picks' : 'Your lines') : null;
  const notes = v.notes.length === 0 ? null : h('section', { class: 'panel' }, h('h2', null, 'Coach changed'), h('ul', { class: 'plain' }, ...v.notes.map((n) => h('li', null, n))));
  const side = h('aside', { class: 'side' },
    h('section', { class: 'panel' }, h('h2', null, 'Record'),
      kv('Record', `${record(rec.w, rec.l, rec.otl)}, ${rec.pts} pts`),
      rec.gp > 0 ? kv(rec.division, ord(rec.divisionRank)) : null,
      rec.gp > 0 ? kv(`${rec.conference} Conference`, ord(rec.conferenceRank)) : null,
      kv('Goals for and against', `${rec.gf}, ${rec.ga}`),
      rec.streak ? kv('Streak', rec.streak) : null,
      kv('Cap hit', money(v.cap.hit)),
      kv('Cap space', money(v.cap.space)),
      kv('Cap limit', money(v.capLimit))),
    v.mine ? h('section', { class: 'panel' }, h('h2', null, 'Next game'),
      lineup,
      kv('Dressed', `${count(v.dressed.skaters, 'skater')}, ${count(v.dressed.goalies, 'goalie')}`, 'dressed'),
      short === null ? null : h('p', { class: 'alert small' }, h('b', null, short))) : null,
    notes,
    route === 'club' ? h('p', { class: 'more' }, h('a', { href: '#/standings' }, 'Standings'), ' · ', h('a', { href: '#/stats' }, 'League stats'), ' · ', h('a', { href: '#/home' }, 'Home')) : null,
    route === 'club' ? h('section', { class: 'panel' }, h('h2', null, 'Recent'), v.recent.length === 0 ? h('p', { class: 'empty' }, 'No games yet')
      : h('ul', { class: 'list' }, ...v.recent.map((g) => h('li', null, h('span', { class: 'when' }, dateShort(g.date)), opponent(g, v.club, true), h('a', { href: boxHref(g.id), class: 'res-link' }, resultCell(g, v.club)))))) : null,
    route === 'club' ? h('section', { class: 'panel' }, h('h2', null, 'Next'), v.next.length === 0 ? h('p', { class: 'empty' }, 'No games left')
      : h('ul', { class: 'list' }, ...v.next.map((g) => h('li', { class: g.label ? 'has-label' : null }, h('span', { class: 'when' }, dateShort(g.date)), opponent(g, v.club), g.label ? h('span', { class: 'muted small game-label' }, g.label) : null)))) : null);
  root.append(head, ...(lines === null ? [] : [clubLines(lines)]), h('div', { class: 'team-grid' }, h('div', { class: 'team-main' }, phaseSwitch, tableBox), side));
}

/** A team's lines as its coach plays them, read only: each man a link to his page, his overall beside him. */
function clubLines(v: LinesView): HTMLElement {
  const by = new Map([...v.skaters, ...v.goalies].map((o) => [o.id, o]));
  const man = (id: string | null) => {
    const o = id === null ? undefined : by.get(id);
    return o === undefined ? h('span', { class: 'cl-man muted' }, '—') : h('span', { class: 'cl-man', title: `${o.name} · ${o.position} ${o.overall}` }, nameLink(o.id, o.name), h('span', { class: 'cl-ovr' }, o.overall));
  };
  // "M. Celebrini": the initial is its own span, dropped on a phone where three names share a row.
  const nameLink = (id: string, name: string) => {
    const m = /^(\S)\S*\s+(\S.*)$/.exec(name), a = playerLink(id, '');
    a.replaceChildren(...(m === null ? [name] : [h('span', { class: 'cl-ini' }, `${m[1]}. `), m[2]!]));
    return a;
  };
  const row = (label: string, ...men: (string | null)[]) => h('div', { class: 'cl-unit' }, h('span', { class: 'cl-label' }, label), h('div', { class: 'cl-men', style: `--n:${men.length}` }, ...men.map(man)));
  const group = (key: string, label: string, heads: string[] | null, ...rows: HTMLElement[]) => h('div', { class: `cl-group cl-${key}` },
    h('h3', null, label),
    heads === null ? null : h('div', { class: 'cl-unit cl-heads', 'aria-hidden': 'true' }, h('span', { class: 'cl-label' }), h('div', { class: 'cl-men', style: `--n:${heads.length}` }, ...heads.map((x) => h('span', { class: 'cl-head' }, x)))),
    ...rows);
  const of = (key: LineGroupKey) => v.groups.find((g) => g.key === key);
  const units = (key: LineGroupKey, heads: boolean) => {
    const g = of(key);
    return g === undefined ? null : group(key, g.label, heads ? g.units[0]?.slots.map((s) => s.label) ?? null : null, ...g.units.map((u) => row(u.label, ...u.slots.map((s) => s.playing))));
  };
  return h('section', { class: 'panel club-lines' }, h('h2', null, 'Lines'),
    h('div', { class: 'cl-grid' },
      units('forwards', true),
      h('div', { class: 'cl-col' }, units('defence', true), group('goalies', 'Goalies', null, row('Starter', v.goalie.starter), row('Backup', v.goalie.backup))),
      units('powerPlay', false), units('penaltyKill', false), units('overtime', false)));
}

export function clubPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  return rosterPage(app, root, args, 'club');
}
