/**
 * Prospect (#/prospect/<id>): one prospect's card: his facts, where he plays, how he was picked, the same panel as the board (what the staff knows, the report, the games) and his season lines
 * (seasons inside the save only). The back link returns to the page he was opened from.
 */
import { pct3 } from '../format';
import type { ProspectPanelView, ProspectView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { clubLink, h, kv, section } from './dom';
import { prospectPanel } from './prospect-panel';
import { sortableTable, type Column } from './table';

const POS: Record<string, string> = { C: 'Centre', LW: 'Left wing', RW: 'Right wing', LD: 'Defence (left)', RD: 'Defence (right)', G: 'Goalie' };
const feet = (inches: number): string => `${Math.floor(inches / 12)}\u2032${inches % 12}\u2033`;

export async function prospectPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const id = decodeURIComponent(args[0] ?? '');
  const [v, panel]: [ProspectView, ProspectPanelView] = await Promise.all([app.client.get({ kind: 'prospect', id }), app.client.get({ kind: 'prospectPanel', id })]);
  const goalie = v.position === 'G';
  const side = h('div', { class: 'card-panel' });
  const paint = (p: ProspectPanelView): void => {
    side.replaceChildren(prospectPanel(p, {
      card: true,
      onStar: async () => {
        try {
          const r = await app.client.star(v.id);
          p.row.starred = r.starred;
          if (app.summary !== null) void autosave(app.summary);
          paint(p);
        } catch (err) { app.status(`Not changed: ${(err as Error).message}`); }
      },
      onSend: async () => {
        try {
          await app.client.sendScout(v.id);
          if (app.summary !== null) void autosave(app.summary);
          paint(await app.client.get({ kind: 'prospectPanel', id: v.id }));
        } catch (err) { app.status(`Not changed: ${(err as Error).message}`); }
      },
    }));
  };
  paint(panel);
  const drafted = v.picked === null ? null : kv('Drafted', `${v.picked.year} \u00b7 Round ${v.picked.round} \u00b7 Pick ${v.picked.overall}`);
  const cols: Column<ProspectView['lines'][number]>[] = [
    { key: 'season', label: 'Season', value: (l) => l.season, align: 'left', sortable: false },
    { key: 'league', label: 'League', value: (l) => l.league, align: 'left', sortable: false },
    { key: 'gp', label: 'GP', title: 'Games played', value: (l) => l.gp, sortable: false },
    ...(goalie
      ? [{ key: 'sv', label: 'SV%', title: 'Save percentage', value: (l: ProspectView['lines'][number]) => l.savePct ?? 0, render: (l: ProspectView['lines'][number]) => pct3(l.savePct ?? 0), sortable: false }]
      : [
        { key: 'g', label: 'G', title: 'Goals', value: (l: ProspectView['lines'][number]) => l.g, sortable: false },
        { key: 'a', label: 'A', title: 'Assists', value: (l: ProspectView['lines'][number]) => l.a, sortable: false },
        { key: 'p', label: 'P', title: 'Points', value: (l: ProspectView['lines'][number]) => l.p, class: 'strong', sortable: false },
      ]),
  ];
  root.append(
    h('p', { class: 'back' }, h('a', { href: app.from?.hash ?? '#/draft' }, '\u2039 ', app.from?.label ?? 'Draft')),
    h('div', { class: 'page-head' }, h('h1', null, v.name)),
    h('div', { class: 'prospect-grid' },
      section('Player',
        kv('Position', POS[v.position] ?? v.position), kv('Age', v.age), kv('Born', v.born), kv('Birthplace', v.birthplace), kv('Country', v.country),
        kv('Height', feet(v.height)), kv('Weight', `${v.weight} lb`), kv(goalie ? 'Catches' : 'Shoots', v.shoots === 'L' ? 'Left' : 'Right'),
        kv('Plays for', v.team), kv('League', h('span', null, v.league, ' ', h('span', { class: 'grade', title: `Grade ${v.grade}` }, v.grade))),
        v.club === null ? null : kv('Rights', clubLink(v.club, true)),
        drafted, v.rank === null ? null : kv('Rank', v.rank)),
      side),
    ...(v.lines.length === 0 ? [] : [section('Seasons', sortableTable(cols, v.lines, { class: 'compact lines' }))]));
}
