/**
 * Box score (#/game/<id>): the line score by period, the scoring summary by period, penalties, the shootout, team
 * totals, each club's skaters and goalies, and the three stars. An older game kept only in summary shows what is left.
 */
import { dateLong } from '../format';
import type { BoxGoalie, BoxSkater, BoxView } from '../protocol';
import type { App } from './app';
import { chip, clubHref, clubLink, clubName, h, playerLink, section } from './dom';
import { logoMark } from './logos';
import { suffix } from './games';
import { BOX_GOALIE, BOX_SKATER, goalieStats, skaterStats } from '../stat-keys';
import { statCol } from './stat-line';
import { sortableTable, type Column } from './table';

export async function boxScorePage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const id = decodeURIComponent(args[0] ?? '');
  let v: BoxView;
  try {
    v = await app.client.get({ kind: 'box', id });
  } catch (e) {
    // A game that is not kept (past the save's history, or not in this league): the page's own words, not the error page.
    if (!/no game .* has been played/.test((e as Error).message)) throw e;
    root.append(h('h1', null, 'Box score'), h('p', { class: 'back' }, h('a', { href: '#/home' }, '‹ Home')), h('p', { class: 'muted' }, 'Box score not kept'));
    return;
  }
  const final = `Final${suffix(v)}`;
  const won = (side: 'home' | 'away') => (v.score[side] > v.score[side === 'home' ? 'away' : 'home'] ? ' won' : '');

  const head = h('div', { class: 'box-head' },
    h('div', { class: `bh-team${won('away')}` }, h('a', { href: clubHref(v.away), class: 'club clink' }, logoMark(v.away, 'm') ?? chip(v.away), h('span', { class: 'club-name' }, clubName(v.away))), h('span', { class: 'bh-score num' }, v.score.away)),
    h('div', { class: 'bh-mid' }, h('span', { class: 'bh-final' }, final), h('span', { class: 'muted small' }, v.label ?? dateLong(v.date)), v.label ? h('span', { class: 'muted small' }, dateLong(v.date)) : null),
    h('div', { class: `bh-team home${won('home')}` }, h('span', { class: 'bh-score num' }, v.score.home), h('a', { href: clubHref(v.home), class: 'club clink' }, h('span', { class: 'club-name' }, clubName(v.home)), logoMark(v.home, 'm') ?? chip(v.home))));

  const lineRows = (['away', 'home'] as const).map((side) => ({ side, club: v[side], cols: v.byPeriod[side], total: v.score[side], sog: v.shots?.[side] ?? 0 }));
  const lineScore = sortableTable([
    { key: 'club', label: 'Goals', value: (r) => r.club, align: 'left', sortable: false, render: (r) => h('span', { class: 'club' }, chip(r.club)) },
    ...v.periods.map((p, i) => ({ key: p, label: p, value: (r: (typeof lineRows)[number]) => r.cols[i]!, sortable: false })),
    { key: 'T', label: 'T', title: 'Total', value: (r) => r.total, sortable: false, class: 'strong' },
    ...(v.shots === null ? [] : [{ key: 'SOG', label: 'SOG', title: 'Shots on goal', value: (r: (typeof lineRows)[number]) => r.sog, sortable: false, class: 'sep' }]),
  ], lineRows, { class: 'compact line-score' });

  const eventTime = (clock: string, team: string) => h('span', { class: 'event-time' },
    h('span', { class: 'when num' }, clock), chip(team));
  const scoring = section('Scoring',
    ...v.scoring.map((p) => h('div', { class: 'period' },
      h('h3', null, p.period === 'OT' || /OT$/.test(p.period) ? p.period : `${p.period} period`),
      p.goals.length === 0 ? h('p', { class: 'muted small' }, 'No scoring')
        : h('ul', { class: 'goals' }, ...p.goals.map((g) => h('li', null,
          eventTime(g.clock, g.club),
          h('span', { class: 'goal-text' }, h('b', null, playerLink(g.scorerId, g.scorer)), g.assists.length > 0
            ? h('span', { class: 'muted' }, ' (', ...g.assists.flatMap((a, i) => [i > 0 ? ', ' : '', playerLink(g.assistIds[i] ?? '', a)]), ')')
            : h('span', { class: 'muted' }, ' (unassisted)')),
          h('span', { class: 'event-result' },
            g.strength !== 'EV' ? h('span', { class: 'tag' }, g.strength) : null,
            g.gwg ? h('span', { class: 'tag gwg', title: 'Game-winning goal' }, 'GWG') : null,
            h('span', { class: 'num run' }, g.score))))))));

  const stars = section('Three stars', h('ol', { class: 'three-stars' }, ...v.stars.map((s) => h('li', null, clubLink(s.club), h('b', null, playerLink(s.id, s.name)), s.line ? h('span', { class: 'muted' }, ` ${s.line}`) : null))));

  const back = h('p', { class: 'back' }, h('a', { href: '#/home' }, '‹ Home'));
  const dec = v.decisions.length === 0 ? null : h('p', { class: 'decisions' }, ...v.decisions.map((d) => h('span', { class: 'dec' },
    h('b', null, `${d.decision === 'OTL' ? (v.decidedIn === 'shootout' ? 'SOL' : 'OTL') : d.decision}: `), clubLink(d.club), ' ', playerLink(d.id, d.name))));
  root.append(h('h1', { class: 'sr-only' }, `${clubName(v.away)} at ${clubName(v.home)}`), back, head, dec ?? '',
    h('div', { class: 'box-grid box-highlights' }, section('Line score', lineScore), stars));
  if (v.injuries?.length) root.append(section('Injuries', h('ul', { class: 'goals' },
    ...v.injuries.map(i => h('li', null, eventTime(`${i.period} ${i.clock}`, i.team),
      h('span', { class: 'goal-text' }, h('b', null, playerLink(i.id, i.name)), i.region,
        h('span', { class: 'muted' }, ' · ', i.play, ' ', playerLink(i.other, i.otherName)),
        i.exit ? [h('br'), `Left game · ${i.exit.period} ${i.exit.clock}`] : null,
        i.exit?.replacement ? [h('br'), 'In net · ', playerLink(i.exit.replacement.id, i.exit.replacement.name)] : null))))));
  if (v.trimmed) {
    root.append(scoring,
      h('p', { class: 'note' }, 'Summary only'));
    return;
  }
  const pens = section('Penalties', v.penalties.length === 0 ? h('p', { class: 'muted small' }, 'No penalties') : h('div', null, ...v.penalties.map((p) => h('div', { class: 'period' },
    h('h3', null, /OT$/.test(p.period) ? p.period : `${p.period} period`),
    h('ul', { class: 'goals' }, ...p.items.map((x) => h('li', null, eventTime(x.clock, x.club),
      h('span', { class: 'goal-text' }, x.playerId === '' ? null : h('b', null, playerLink(x.playerId, x.player)), x.playerId === '' ? x.call : ` ${x.call}`,
        x.servedBy === null ? null : h('span', { class: 'muted' }, ' served by ', playerLink(x.servedBy.id, x.servedBy.name)),
        x.answered ? h('span', { class: 'muted' }, ' answered the hit') : null,
        x.shot === null ? null : h('span', { class: x.shot === 'scored' ? 'tag good' : 'tag' }, x.shot)),
      h('span', { class: 'event-result' },
        x.ejected ? h('span', { class: 'tag bad' }, 'ejected') : null,
        h('span', { class: 'num run' }, x.minutes)))))))));
  const so = v.shootout.length === 0 ? null : section('Shootout', h('ol', { class: 'goals shootout' }, ...v.shootout.map((x) => h('li', null, chip(x.club), h('span', null, playerLink(x.shooterId, x.shooter)), h('span', { class: x.goal ? 'tag good' : 'muted' }, x.goal ? 'Goal' : 'No goal')))));
  function comparison(r: BoxView['team'][number]): HTMLElement | null {
    // Keep fractions, missing totals and zero attempts as text alone.
    const numeric = /^\d+(?:\.\d+)?%?$/;
    if (!numeric.test(r.away) || !numeric.test(r.home) || r.away.endsWith('%') !== r.home.endsWith('%')) return null;
    const away = parseFloat(r.away), home = parseFloat(r.home);
    if (away + home === 0) return null;
    return h('span', { class: 'bh-share', 'aria-hidden': 'true' },
      h('span', { style: `width:${100 * away / (away + home)}%` }));
  }
  const team = section('Team totals', sortableTable([
    { key: 'away', label: v.away, value: (r) => r.away, align: 'left', sortable: false },
    { key: 'label', label: '', value: (r) => r.label, render: (r) => h('span', { class: 'bh-stat' }, r.label, comparison(r)), sortable: false },
    { key: 'home', label: v.home, value: (r) => r.home, align: 'right', sortable: false },
  ], v.team, { class: 'compact bh-totals' }));

  const skaterTable = (rows: BoxSkater[]) => sortableTable<BoxSkater>([
    { key: 'num', label: '#', value: (r) => r.number, render: (r) => (r.number > 0 ? String(r.number) : '') },
    { key: 'name', class: 'box-name', label: 'Skater', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left' },
    ...skaterStats('g', 'a', 'p', 'plusMinus', 'shots', 'hits', 'blocks', 'toi', 'ppToi', 'shToi', 'fo', 'pim').map((st) => statCol<BoxSkater>(st, (r) => (st.key === 'shots' ? r.s : st.key === 'fo' ? r.fow + r.fol : (r as unknown as Record<string, number>)[st.key] ?? 0),
      st.key === 'fo' ? { render: (r) => (r.fow + r.fol > 0 ? `${r.fow}-${r.fol}` : '') } : {})),
  ], rows, { class: 'compact box-skaters', scroll: true });
  const goalieTable = (rows: BoxGoalie[]) => sortableTable<BoxGoalie>([
    { key: 'num', label: '#', value: (r) => r.number, render: (r) => (r.number > 0 ? String(r.number) : '') },
    { key: 'name', class: 'box-name', label: 'Goalie', value: (r) => r.name, align: 'left',
      render: (r) => [playerLink(r.id, r.name), r.relief ? h('small', { class: 'muted', style: 'padding-inline:var(--pad)' }, ' Relief') : null] },
    { key: 'dec', label: 'Dec', title: 'Decision', value: (r) => r.decision ?? '', align: 'left' },
    ...goalieStats('sa', 'saves', 'ga', 'savePct', 'toi', 'pim').map((st) => statCol<BoxGoalie>(st, (r) => (st.key === 'sa' ? r.shotsAgainst : st.key === 'ga' ? r.goalsAgainst : st.key === 'savePct' && r.shotsAgainst === 0 ? null : (r as unknown as Record<string, number>)[st.key] ?? 0))),
  ], rows, { class: 'compact box-goalies', scroll: true });
  const lead = <R extends { id: string; name: string; number: number }>(label: string): Column<R>[] => [
    { key: 'num', label: '#', value: (r) => r.number, render: (r) => (r.number > 0 ? String(r.number) : '') },
    { key: 'name', class: 'box-name', label, value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
  ];
  const deepSkaters = (rows: BoxSkater[]) => sortableTable<BoxSkater>([...lead<BoxSkater>('Skater'), ...BOX_SKATER.map((st) => statCol<BoxSkater>(st, (r) => r.deep?.[st.key]))], rows, { class: 'compact box-skaters', scroll: true });
  const deepGoalies = (rows: BoxGoalie[]) => sortableTable<BoxGoalie>([...lead<BoxGoalie>('Goalie'), ...BOX_GOALIE.map((st) => statCol<BoxGoalie>(st, (r) => r.deep?.[st.key]))], rows, { class: 'compact box-goalies', scroll: true });
  let deep = false;
  const draw = (): HTMLElement[] => (['away', 'home'] as const).map((side) => h('section', { class: 'panel box-players' },
    h('h2', null, clubLink(v[side], true, 'm')),
    ...(deep ? [deepSkaters(v.skaters[side]), deepGoalies(v.goalies[side])] : [skaterTable(v.skaters[side]), goalieTable(v.goalies[side])])));
  // Reveal a focused stat even when tabbing back behind the pinned names.
  const players = h('div', { class: 'box-both' }, ...draw());
  players.addEventListener('focusin', ({ target }) => {
    if (target instanceof HTMLElement && target.matches('button.sort:focus-visible, .plink:focus-visible')) {
      target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  });
  const hasDeep = v.skaters.home.some((r) => r.deep !== undefined);
  const btns = [false, true].map((d) => h('button', { type: 'button', 'aria-pressed': String(d === deep), onclick: () => { deep = d; for (const b of btns) b.setAttribute('aria-pressed', String(b === btns[d ? 1 : 0])); players.replaceChildren(...draw()); } }, d ? 'In depth' : 'Standard'));
  root.append(h('div', { class: 'box-grid' },
    h('div', { class: 'col' }, scoring, so), h('div', { class: 'col' }, team, pens)), hasDeep ? h('div', { class: 'seg phase-switch box-kind', role: 'group', 'aria-label': 'Which stats' }, ...btns) : '', players);
}
