/**
 * Roster (#/roster: the user club, with a scratch / dress toggle) and a club page (#/club/<id>: any club, read-only):
 * the record, skaters and goalies with position, age, overall, style, badges, where each plays and the season line.
 */
import { dateShort, decimal, money, pct3, record, signed, toi } from '../format';
import type { RosterRow, RosterView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { clubName, h, kv, playerLink, potStars, teamTabs, trendMark } from './dom';
import { boxHref, opponent, resultCell } from './games';
import { sortableTable, type Column } from './table';

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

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
  const pot: Column<RosterRow>[] = growth ? [{ key: 'pot', label: 'POT', title: 'Potential', value: (r) => r.potential?.stars ?? 0, render: (r) => (r.potential === null ? '' : potStars(r.potential.stars, r.potential.locked)), stick: 84 }] : [];
  const age: Column<RosterRow> = { key: 'age', label: 'Age', value: (r) => r.age };
  const next: Column<RosterRow> = { key: 'status', label: 'Next game', value: (r) => (r.status === 'scratched' ? 'zz' : r.status === 'reserve' ? 'z' : r.slot ?? ''), align: 'left', render: (r) => statusCell(r) };
  // Cap hit and the year the contract ends in; a man with none on file sorts last either way.
  const cap: Column<RosterRow> = { key: 'cap', label: 'CAP', title: 'Cap hit', value: (r) => r.cap ?? 0, last: (r) => r.cap === null, render: (r) => (r.cap === null ? '—' : money(r.cap)) };
  const until: Column<RosterRow> = { key: 'until', label: 'UNTIL', title: 'Contract ends', value: (r) => r.until ?? 0, last: (r) => r.until === null, render: (r) => (r.until === null ? '—' : String(r.until)), ascFirst: true };
  const isD = (r: RosterRow) => r.position === 'LD' || r.position === 'RD';
  const skaters = [...v.rows.filter((r) => r.position !== 'G' && !isD(r)), ...v.rows.filter(isD)], goalies = v.rows.filter((r) => r.position === 'G');
  const rowClass = (r: RosterRow) => (r.status === 'scratched' ? 'out' : r.status === 'reserve' ? 'reserve' : '');
  const stat = (key: string, label: string, title: string, value: (r: RosterRow) => number, render?: (r: RosterRow) => string, more: Partial<Column<RosterRow>> = {}): Column<RosterRow> =>
    ({ key, label, title, value, ...(render ? { render } : {}), ...more });
  const skaterTable = sortableTable<RosterRow>([
    ...dress, num, name, pos, ovr, ...pot, next, age, cap, until,
    { key: 'style', label: 'Style', value: (r) => r.style ?? '', align: 'left', render: (r) => (r.style === null ? '' : h('span', { title: r.secondary ? `Secondary: ${r.secondary}` : null }, r.style)) },
    { key: 'badges', label: 'Badges', value: (r) => r.badges.length, align: 'left', render: (r) => h('span', { class: 'badges' }, ...r.badges.map((b) => h('span', { class: 'badge' }, b))) },
    stat('gp', 'GP', 'Games played', (r) => r.gp, undefined, { class: 'sep' }),
    stat('g', 'G', 'Goals', (r) => r.g),
    stat('a', 'A', 'Assists', (r) => r.a),
    stat('p', 'P', 'Points', (r) => r.p, undefined, { class: 'strong' }),
    stat('pm', '+/−', 'Plus-minus', (r) => r.plusMinus, (r) => signed(r.plusMinus)),
    stat('pim', 'PIM', 'Penalty minutes', (r) => r.pim),
    stat('s', 'S', 'Shots on goal', (r) => r.shots),
    stat('sp', 'S%', 'Shooting percentage', (r) => r.shootingPct, (r) => (r.shots === 0 ? '' : decimal(100 * r.shootingPct, 1))),
    stat('hit', 'HIT', 'Hits', (r) => r.hits),
    stat('blk', 'BLK', 'Blocked shots', (r) => r.blocks),
    stat('tk', 'TK', 'Takeaways', (r) => r.takeaways),
    stat('gv', 'GV', 'Giveaways', (r) => r.giveaways),
    stat('fo', 'FO%', 'Faceoffs won', (r) => r.faceoffPct, (r) => (r.faceoffs === 0 ? '' : decimal(100 * r.faceoffPct, 1))),
    stat('ppg', 'PPG', 'Power-play goals', (r) => r.ppg),
    stat('ppp', 'PPP', 'Power-play points', (r) => r.ppp),
    stat('shg', 'SHG', 'Short-handed goals', (r) => r.shg),
    stat('gwg', 'GWG', 'Game-winning goals', (r) => r.gwg),
    stat('toi', 'TOI/GP', 'Ice time a game', (r) => r.toiPerGame, (r) => (r.gp > 0 ? toi(r.toiPerGame) : '')),
    stat('toipp', 'PP/GP', 'Power-play ice time a game', (r) => r.toiPpPerGame, (r) => (r.gp > 0 ? toi(r.toiPpPerGame) : '')),
    stat('toish', 'SH/GP', 'Short-handed ice time a game', (r) => r.toiShPerGame, (r) => (r.gp > 0 ? toi(r.toiShPerGame) : '')),
  ], skaters, { class: 'compact roster', rowClass, scroll: true, group: (r) => (isD(r) ? 'DEFENCE' : 'FORWARDS'), groupLabel: (k, n) => `${k} · ${n}` });
  const goalieTable = sortableTable<RosterRow>([
    ...dress, num, name, { ...pos, key: 'gpos', label: 'Pos', value: () => 'G' }, ovr, ...pot, next, age, cap, until,
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp, class: 'sep' },
    { key: 'gs', label: 'GS', title: 'Games started', value: (r) => r.gs },
    { key: 'w', label: 'W', title: 'Wins', value: (r) => r.w },
    { key: 'l', label: 'L', title: 'Losses', value: (r) => r.l },
    { key: 'otl', label: 'OT', title: 'Overtime and shootout losses', value: (r) => r.otl },
    { key: 'sa', label: 'SA', title: 'Shots against', value: (r) => r.shotsAgainst },
    { key: 'sv', label: 'SV', title: 'Saves', value: (r) => r.saves },
    { key: 'svp', label: 'SV%', title: 'Save percentage', value: (r) => r.savePct, render: (r) => (r.gp > 0 ? pct3(r.savePct) : '') },
    { key: 'gaa', label: 'GAA', title: 'Goals against a game', value: (r) => r.gaa, render: (r) => (r.gp > 0 ? decimal(r.gaa, 2) : ''), ascFirst: true },
    { key: 'so', label: 'SO', title: 'Shutouts', value: (r) => r.shutouts },
  ], goalies, { class: 'compact roster', rowClass, scroll: true, group: () => 'GOALIES', groupLabel: (k, n) => `${k} · ${n}` });

  const head = h('div', { class: 'page-head' },
    h('h1', null, editable ? 'Team' : clubName(v.club)),
    editable ? teamTabs('roster') : v.mine ? h('a', { href: '#/roster', class: 'btn' }, 'Your team') : null);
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
      : h('ul', { class: 'list' }, ...v.next.map((g) => h('li', null, h('span', { class: 'when' }, dateShort(g.date)), opponent(g, v.club), g.label ? h('span', { class: 'muted small' }, g.label) : null)))) : null);
  root.append(head, h('div', { class: 'team-grid' }, h('div', { class: 'team-main' }, skaterTable, goalieTable), side));
}

export function clubPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  return rosterPage(app, root, args, 'club');
}
