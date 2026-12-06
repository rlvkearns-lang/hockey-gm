/**
 * Roster (#/roster: the user club, with a scratch / dress toggle) and a club page (#/club/<id>: any club, read-only):
 * the record, skaters and goalies with position, age, overall, style, badges, where each plays and the season line.
 */
import { dateShort, decimal, pct3, record, signed, toi } from '../format';
import type { RosterRow, RosterView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { clubName, h, kv, playerLink, teamTabs } from './dom';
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

  const name: Column<RosterRow> = { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) };
  const num: Column<RosterRow> = { key: 'num', label: '#', value: (r) => r.number };
  const pos: Column<RosterRow> = { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left' };
  const ovr: Column<RosterRow> = { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, class: 'strong' };
  const age: Column<RosterRow> = { key: 'age', label: 'Age', value: (r) => r.age };
  const status: Column<RosterRow>[] = [
    { key: 'status', label: 'Next game', value: (r) => (r.status === 'scratched' ? 'zz' : r.status === 'reserve' ? 'z' : r.slot ?? ''), align: 'left', render: (r) => statusCell(r) },
  ];
  // The scratch control comes first, so it is in reach at phone width without scrolling the table.
  const act: Column<RosterRow>[] = editable ? [{ key: 'act', label: 'Dress', title: 'Scratch or dress', value: (r) => (r.status === 'scratched' ? 1 : 0), align: 'left', render: (r: RosterRow) => toggle(r) }] : [];
  const isD = (r: RosterRow) => r.position === 'LD' || r.position === 'RD';
  const skaters = [...v.rows.filter((r) => r.position !== 'G' && !isD(r)), ...v.rows.filter(isD)], goalies = v.rows.filter((r) => r.position === 'G');
  const rowClass = (r: RosterRow) => (r.status === 'scratched' ? 'out' : r.status === 'reserve' ? 'reserve' : '');
  // Where he plays and the scratch button come early, so they show without scrolling at phone width.
  const skaterTable = sortableTable<RosterRow>([
    ...act, num, name, pos, ovr, ...status, age,
    { key: 'style', label: 'Style', value: (r) => r.style ?? '', align: 'left', render: (r) => (r.style === null ? '' : h('span', { title: r.secondary ? `Secondary: ${r.secondary}` : null }, r.style)) },
    { key: 'badges', label: 'Badges', value: (r) => r.badges.length, align: 'left', render: (r) => h('span', { class: 'badges' }, ...r.badges.map((b) => h('span', { class: 'badge' }, b))) },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp, class: 'sep' },
    { key: 'g', label: 'G', title: 'Goals', value: (r) => r.g },
    { key: 'a', label: 'A', title: 'Assists', value: (r) => r.a },
    { key: 'p', label: 'P', title: 'Points', value: (r) => r.p, class: 'strong' },
    { key: 'pm', label: '+/−', title: 'Plus-minus', value: (r) => r.plusMinus, render: (r) => signed(r.plusMinus) },
    { key: 'pim', label: 'PIM', title: 'Penalty minutes', value: (r) => r.pim },
    { key: 's', label: 'S', title: 'Shots on goal', value: (r) => r.shots },
    { key: 'toi', label: 'TOI/GP', title: 'Ice time a game', value: (r) => r.toiPerGame, render: (r) => (r.gp > 0 ? toi(r.toiPerGame) : '') },
  ], skaters, { class: 'compact roster', rowClass, group: (r) => (isD(r) ? 'DEFENCE' : 'FORWARDS'), groupLabel: (k, n) => `${k} · ${n}` });
  const goalieTable = sortableTable<RosterRow>([
    ...act, num, name, ovr, ...status, age,
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp, class: 'sep' },
    { key: 'w', label: 'W', title: 'Wins', value: (r) => r.w },
    { key: 'l', label: 'L', title: 'Losses', value: (r) => r.l },
    { key: 'otl', label: 'OT', title: 'Overtime and shootout losses', value: (r) => r.otl },
    { key: 'svp', label: 'SV%', title: 'Save percentage', value: (r) => r.savePct, render: (r) => (r.gp > 0 ? pct3(r.savePct) : '') },
    { key: 'gaa', label: 'GAA', title: 'Goals against a game', value: (r) => r.gaa, render: (r) => (r.gp > 0 ? decimal(r.gaa, 2) : ''), ascFirst: true },
    { key: 'so', label: 'SO', title: 'Shutouts', value: (r) => r.shutouts },
  ], goalies, { class: 'compact roster', rowClass, group: () => 'GOALIES', groupLabel: (k, n) => `${k} · ${n}` });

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
      rec.streak ? kv('Streak', rec.streak) : null),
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
