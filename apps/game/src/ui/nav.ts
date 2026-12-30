import { settingsButton } from './settings';
/**
 * The persistent chrome: the side rail (wide) with the team's name, record, place and date and the menu; the top bar with the sim
 * buttons as the phase allows and a progress bar while a sim runs; the bottom bar on a phone. Hash routes: #/home, #/standings[/division|wildcard|league],
 * #/schedule[/YYYY-MM|/YYYY-MM-DD|/day|/club] (the Calendar), #/menu, #/game/<id>, #/new, #/roster (the Team), #/lines,
 * #/trades, #/tactics, #/stats, #/playoffs, #/contracts, #/free-agents, #/saves.
 */
import type { SimStop } from '@hockey/league';
import { addDays, monthDay, ord, record, splitClub } from '../format';
import type { Summary, TickersView } from '../protocol';
import { barClock, draftLinkAttrs, railSync } from './draft-clock';
import { clubName, clubTag, h, shortName } from './dom';
import { logoMark } from './logos';
import { leftWord } from './trade-card';
import { tickers } from './tickers';

/** One page of the menu: a top link (group null) or a link under a group heading. */
export type NavItem = { route: string; label: string; group: string | null };
/** The menu, in order: the rail, the Menu page and (the first three) the bottom bar all read this one list. */
export const NAV: NavItem[] = [
  { route: 'home', label: 'Home', group: null },
  { route: 'schedule', label: 'Calendar', group: null },
  { route: 'lines', label: 'Lineup', group: null },
  { route: 'trades', label: 'Trades', group: null },
  { route: 'roster', label: 'Roster', group: 'TEAM' },
  { route: 'contracts', label: 'Contracts', group: 'TEAM' },
  { route: 'prospects', label: 'Prospects', group: 'TEAM' },
  { route: 'staff', label: 'Staff', group: 'TEAM' },
  { route: 'talk', label: 'Talk', group: 'TEAM' },
  { route: 'tactics', label: 'Tactics', group: 'TEAM' },
  { route: 'standings', label: 'Standings', group: 'LEAGUE' },
  { route: 'stats', label: 'Stats', group: 'LEAGUE' },
  { route: 'records', label: 'Records', group: 'LEAGUE' },
  { route: 'draft', label: 'Draft', group: 'LEAGUE' },
  { route: 'free-agents', label: 'Free agents', group: 'LEAGUE' },
  { route: 'playoffs', label: 'Playoffs', group: 'LEAGUE' },
  { route: 'saves', label: 'Saves', group: 'MORE' },
];
export const GROUPS: string[] = ['TEAM', 'LEAGUE', 'MORE'];
/** The five places of the bottom bar. */
export const TABS: { route: string; label: string }[] = [
  { route: 'home', label: 'Home' }, { route: 'schedule', label: 'Calendar' }, { route: 'lines', label: 'Lineup' }, { route: 'trades', label: 'Trades' }, { route: 'menu', label: 'Menu' },
];
const RAIL_KEY = 'hockey-gm.rail';

/** Every entry but Saves needs a game; before one exists it is a greyed label, not a link. */
export function navEntry(n: { route: string; label: string }, s: Summary | null, route: string, cls: string): HTMLElement {
  if (s === null && n.route !== 'saves') return h('span', { class: `${cls} rail-off`, 'aria-disabled': 'true', title: 'Start a game first' }, n.label);
  const a = h('a', { class: cls, href: `#/${n.route}`, 'aria-current': n.route === route ? 'page' : null, ...(n.route === 'draft' ? draftLinkAttrs : {}) }, n.label,
    n.route === 'talk' && s !== null && s.unread > 0 ? h('span', { class: 'unread-badge', 'aria-label': `${s.unread} unread` }, String(s.unread)) : null);
  if (n.route === 'draft') railSync(a);
  return a;
}

function loadFolded(): Set<string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RAIL_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
}
function saveFolded(f: Set<string>): void {
  try { localStorage.setItem(RAIL_KEY, JSON.stringify([...f])); } catch { /* storage blocked: the folds last for this visit */ }
}

/** The grey line after the record: the place in the division, or the playoff round, or the end of the season; then the date. */
function whereText(s: Summary): string {
  if (s.phase === 'offseason') return 'OFF-SEASON';
  if (s.phase === 'done') return s.champion !== null ? `Season over · ${splitClub(clubName(s.champion)).nick} win` : 'Season over';
  const date = monthDay(s.date);
  if (s.phase === 'playoffs') return `Playoffs, round ${s.round} of ${s.rounds}${s.userAlive ? '' : ' · out'} · ${date}`;
  const division = clubTag(s.userClub)?.division ?? '';
  return `${s.record.gp > 0 ? `${ord(s.divisionRank)} ${division} · ` : ''}${date}`;
}

export type TopBar = { el: HTMLElement; rail: HTMLElement; bbar: HTMLElement; placeSocial(host: HTMLElement | null): void; update(s: Summary | null, route: string): void; setTickers(v: TickersView | null): void; stop(): void; progress(done: number, total: number | null): void; setBusy(b: boolean): void };

/** The team's name, record and place/date: drawn in the rail (wide) and in the top bar (narrow); CSS shows one. */
function idBlock(): { el: HTMLElement; set(s: Summary | null): void } {
  const club = h('a', { class: 'brand', href: '#/home' });
  const date = h('span', { class: 'bar-date' });
  // The trade deadline, while the window is open in the season.
  const deadline = h('span', { class: 'bar-deadline' });
  const el = h('div', { class: 'id' }, club, date, deadline);
  return {
    el,
    set(s) {
      club.replaceChildren();
      date.replaceChildren();
      const t = s?.trade ?? null;
      deadline.hidden = t === null || t.deadline === null;
      deadline.replaceChildren(...(t === null || t.deadline === null ? [] : [h('span', { class: 'bar-deadline-k' }, 'Deadline'), ' ', h('span', { class: 'bar-deadline-v' }, `${t.deadline}${t.daysLeft === null ? '' : ` \u00B7 ${leftWord(t.daysLeft)}`}`)]));
      // The playoff line is long: below the name, not beside it.
      el.classList.toggle('stack', s !== null && s.phase === 'playoffs');
      if (s === null) {
        club.append(h('span', { class: 'brand-name' }, 'Hockey GM'));
        date.append('No game yet');
      } else {
        club.append(logoMark(s.userClub, 'm') ?? '', h('span', { class: 'brand-name', title: clubName(s.userClub) }, shortName(s.userClub, true)),
          h('span', { class: 'brand-season' }, s.season),
          h('span', { class: 'brand-rec' }, `${record(s.record.w, s.record.l, s.record.otl)}, ${s.record.pts} pts`));
        date.append(whereText(s));
      }
    },
  };
}

export function topBar(onSim: (stop: SimStop) => void, onStart: () => void): TopBar {
  const barId = idBlock();
  const railId = idBlock();
  const sims = h('div', { class: 'sim', role: 'group', 'aria-label': 'Simulate' });
  const fill = h('div', { class: 'fill' });
  const bar = h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Simulating', 'aria-valuemin': 0, 'aria-valuemax': 100, hidden: true }, fill);
  const tk = tickers();
  const links = h('nav', { class: 'mast', 'aria-label': 'Shortcuts' });
  const advance = h('details', { class: 'advance' }, h('summary', null, 'Advance ›'), h('div', { class: 'advance-body' }, sims));
  const controls = h('div', { class: 'sim-controls' }, advance);
  advance.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !advance.open) return;
    e.stopPropagation(); // Leave the picked player in Lineup alone.
    advance.open = false;
    advance.querySelector('summary')?.focus();
  });
  advance.addEventListener('focusout', e => {
    if (e.relatedTarget instanceof Node && !advance.contains(e.relatedTarget)) advance.open = false;
  });
  sims.addEventListener('click', () => { advance.open = false; });
  const toggle = h('button', { type: 'button', class: 'ticker-toggle', 'aria-expanded': 'false',
    'aria-controls': 'ticker-panel', title: 'Calendar and social posts' }, 'Tickers');
  const panel = h('div', { id: 'ticker-panel', role: 'region', 'aria-label': 'Tickers', tabindex: '-1' },
    barId.el, tk.cal, tk.band, tk.chips);
  const showPanel = (open: boolean) => {
    toggle.setAttribute('aria-expanded', String(open));
    panel.classList.toggle('expanded', open);
  };
  toggle.addEventListener('click', e => {
    const open = !panel.classList.contains('expanded');
    showPanel(open);
    // Keyboard activation skips Play and Advance on the way into the panel.
    if (open && e.detail === 0) panel.focus();
  });
  const closeTickers = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !panel.classList.contains('expanded')) return;
    e.stopPropagation();
    showPanel(false);
    toggle.focus();
  };
  toggle.addEventListener('keydown', closeTickers);
  panel.addEventListener('keydown', closeTickers);
  const el = h('header', { class: 'topbar' },
    h('div', { class: 'bar' }, links, toggle, controls), panel,
    bar,
  );
  const railNav = h('nav', { class: 'nav rail-nav', 'aria-label': 'Pages' });
  const rail = h('div', { class: 'rail' }, railId.el, railNav, settingsButton());
  const bbar = h('nav', { class: 'bbar', 'aria-label': 'Main' });
  const folded = loadFolded();
  let last: { s: Summary | null; route: string } = { s: null, route: '' };
  let buttons: HTMLButtonElement[] = [];

  function drawRail(focusGroup?: string): void {
    const { s } = last;
    // The lottery page sits under the rail's Draft entry (the rail has no entry of its own for it).
    const route = last.route === 'lottery' ? 'draft' : last.route;
    const current = NAV.find((n) => n.route === route)?.group ?? null;
    const parts: HTMLElement[] = NAV.filter((n) => n.group === null).map((n) => navEntry(n, s, route, 'rail-top'));
    for (const g of GROUPS) {
      // The group holding the page being shown stays open, whatever was folded.
      const open = g === current || !folded.has(g);
      const items = h('div', { class: 'rail-group', id: `rail-${g}`, hidden: !open },
        NAV.filter((n) => n.group === g).map((n) => navEntry(n, s, route, 'rail-sub')));
      const head = h('button', {
        type: 'button', class: 'rail-head', 'data-group': g, 'aria-expanded': open ? 'true' : 'false', 'aria-controls': `rail-${g}`,
        onclick: () => {
          if (g === current) return; // the group holding this page stays open: nothing to fold, nothing to record
          if (folded.has(g)) folded.delete(g); else folded.add(g);
          saveFolded(folded);
          drawRail(g);
        },
      }, g, h('span', { 'aria-hidden': 'true' }, open ? '\u2013' : '+'));
      parts.push(head, items);
    }
    railNav.replaceChildren(...parts);
    if (focusGroup !== undefined) railNav.querySelector<HTMLElement>(`button[data-group="${focusGroup}"]`)?.focus();
  }

  return {
    el, rail, bbar,
    update(s, route) {
      last = { s, route };
      tk.setSummary(s);
      barId.set(s);
      railId.set(s);
      controls.replaceChildren(advance);
      sims.replaceChildren();
      buttons = [];
      if (s !== null) {
        // The summer: one filled button in place of the sim buttons.
        if (s.phase === 'offseason' && s.nextSeason !== null) {
          // One next step: the lottery, the draft, then the season (never offered while the draft is open).
          if (s.summer === 'lottery' || s.summer === 'draft') {
            sims.append(h('a', { class: 'btn primary', href: s.summer === 'lottery' ? '#/lottery' : '#/draft', 'data-step': s.summer, 'aria-current': route === (s.summer === 'lottery' ? 'lottery' : 'draft') ? 'page' : null }, s.summer === 'lottery' ? 'Draft lottery' : ['Draft', barClock()]));
          } else if (s.summer === 'resign' || s.summer === 'fa') {
            const fa = s.summer === 'fa';
            sims.append(h('a', { class: 'btn primary', href: fa ? '#/free-agents' : '#/contracts', 'data-step': s.summer, 'aria-current': route === (fa ? 'free-agents' : 'contracts') ? 'page' : null }, fa ? `Free agency \u00B7 Day ${s.faDay ?? 1}` : 'Re-signing'));
          } else if (s.problem !== undefined) {
            // Ready, but not legal: the reason, and the page that fixes it.
            sims.append(h('a', { class: 'btn primary', href: '#/contracts', 'data-step': 'problem' }, s.problem));
          } else {
            const btn = h('button', { type: 'button', class: 'primary', 'data-start': '', onclick: () => onStart() }, `Start ${s.nextSeason}`);
            buttons.push(btn);
            sims.append(btn);
          }
        }
        for (const b of s.stops) {
          if (b.stop === 'seasonEnd' && s.phase === 'regular' && s.trade?.open && s.trade.daysLeft !== null && s.trade.daysLeft > 0) {
            // Use the same date stop as Calendar so pending decisions still interrupt the sim.
            const date = addDays(s.date, s.trade.daysLeft);
            const deadline = h('button', { type: 'button', 'data-stop': 'deadline', onclick: () => onSim({ date }) }, 'Sim to deadline');
            buttons.push(deadline);
            sims.append(deadline);
          }
          const play = b.stop === 'nextUserGame';
          const btn = h('button', {
            type: 'button', class: play ? 'primary' : '', 'data-stop': b.stop, 'aria-label': b.label,
            onclick: () => { advance.open = false; onSim(b.stop); },
          }, play ? ['Play', h('span', null, ' next game')] : b.label);
          buttons.push(btn);
          if (play) controls.prepend(h('div', { class: 'sim quick-play' }, btn));
          else sims.append(btn);
        }
      }
      if (s && sims.childElementCount) {
        const deadline = s.trade?.deadline ? ' · Deadline ' + s.trade.deadline +
          (s.trade.daysLeft === null ? '' : ' · ' + leftWord(s.trade.daysLeft)) : '';
        sims.prepend(h('span', { class: 'advance-note' }, shortName(s.userClub), ' · ', whereText(s), deadline));
      }
      advance.hidden = !sims.childElementCount;
      advance.open = false;
      toggle.hidden = !s;
      // Team, Lines and Tactics share the Lineup shortcut. The rail still has individual entries.
      const shortcut = route === 'roster' || route === 'tactics' ? 'lines' : route;
      const here = TABS.some((t) => t.route === shortcut) ? shortcut : s === null ? '' : 'menu';
      const desktop = shortcut === 'talk' ? 'talk' : here;
      links.replaceChildren(h('a', { class: 'wordmark', href: s ? '#/home' : '#/menu' }, 'HGM'),
        ...(s ? [...TABS.slice(0, 4), { route: 'talk', label: 'Talk' }, ...TABS.slice(4)] : TABS.slice(4))
          .map(t => h('a', { href: '#/' + t.route, 'aria-current': desktop === t.route ? 'page' : null }, t.label)),
        s ? h('a', { class: 'inbox', href: '#/talk' }, 'Inbox  ' + String(s.unread).padStart(2, '0')) : '');
      drawRail();
      bbar.replaceChildren(...TABS.map((t) => (s === null && t.route !== 'menu'
        ? h('span', { class: 'bbar-tab rail-off', 'aria-disabled': 'true', title: 'Start a game first' }, t.label)
        : h('a', { class: 'bbar-tab', href: `#/${t.route}`, 'aria-current': t.route === here ? 'page' : null }, t.label,
          t.route === 'menu' && s !== null && s.unread > 0 ? h('span', { class: 'unread-dot', 'aria-label': 'Unread messages' }) : null))));
    },
    placeSocial(host) {
      // One live band keeps its post index and controls when moving between Home and the header.
      el.classList.toggle('at-home', host !== null);
      tk.moveBand(host ?? panel);
    },
    setTickers: (v) => tk.setView(v),
    stop: () => tk.stop(),
    progress(done, total) {
      if (total === null) { bar.hidden = true; fill.style.width = '0'; return; }
      const p = total <= 0 ? 0 : Math.min(100, Math.round((100 * done) / total));
      bar.hidden = false;
      bar.setAttribute('aria-valuenow', String(p));
      fill.style.width = `${p}%`;
    },
    setBusy(b) {
      for (const btn of buttons) btn.disabled = b;
      el.classList.toggle('busy', b);
    },
  };
}
