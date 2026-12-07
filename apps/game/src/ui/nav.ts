/**
 * The persistent top bar (the club's name, record, place and the date; the menu; the sim buttons as the phase allows;
 * a progress bar while a sim runs). Hash routes: #/home, #/standings[/division|wildcard|league],
 * #/schedule[/YYYY-MM|/YYYY-MM-DD|/day|/club] (the Calendar), #/game/<id>, #/new, #/roster (the Team), #/lines,
 * #/tactics, #/stats, #/playoffs, #/saves.
 */
import type { SimStop } from '@hockey/league';
import { monthDay, record, splitClub } from '../format';
import type { Summary } from '../protocol';
import { clubName, clubTag, h, shortName } from './dom';

export const NAV: { route: string; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'schedule', label: 'Calendar' },
  { route: 'roster', label: 'Team' },
  { route: 'standings', label: 'Standings' },
  { route: 'stats', label: 'Stats' },
  { route: 'playoffs', label: 'Playoffs' },
  { route: 'saves', label: 'Saves' },
];

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** The grey line after the record: the place in the division, or the playoff round, or the end of the season; then the date. */
function whereText(s: Summary): string {
  if (s.phase === 'offseason') return 'OFF-SEASON';
  if (s.phase === 'done') return s.champion !== null ? `Season over · ${splitClub(clubName(s.champion)).nick} win` : 'Season over';
  const date = monthDay(s.date);
  if (s.phase === 'playoffs') return `Playoffs, round ${s.round} of ${s.rounds}${s.userAlive ? '' : ' · out'} · ${date}`;
  const division = clubTag(s.userClub)?.division ?? '';
  return `${s.record.gp > 0 ? `${ord(s.divisionRank)} ${division} · ` : ''}${date}`;
}

export type TopBar = { el: HTMLElement; update(s: Summary | null, route: string): void; progress(done: number, total: number | null): void; setBusy(b: boolean): void };

export function topBar(onSim: (stop: SimStop) => void, onStart: () => void): TopBar {
  const club = h('a', { class: 'brand', href: '#/home' });
  const date = h('span', { class: 'bar-date' });
  const sims = h('div', { class: 'sim', role: 'group', 'aria-label': 'Simulate' });
  const fill = h('div', { class: 'fill' });
  const bar = h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Simulating', 'aria-valuemin': 0, 'aria-valuemax': 100, hidden: true }, fill);
  const nav = h('nav', { class: 'nav', 'aria-label': 'Pages' });
  const idEl = h('div', { class: 'id' }, club, date);
  const el = h('header', { class: 'topbar' },
    h('div', { class: 'bar' }, idEl, nav, sims),
    bar,
  );
  let buttons: HTMLButtonElement[] = [];
  return {
    el,
    update(s, route) {
      club.replaceChildren();
      // The playoff line is long: below the name, not beside it, so the menu and the buttons keep the row.
      idEl.classList.toggle('stack', s !== null && s.phase === 'playoffs');
      date.replaceChildren();
      sims.replaceChildren();
      buttons = [];
      if (s === null) {
        club.append(h('span', { class: 'brand-name' }, 'Hockey GM'));
        date.append('No game yet');
      } else {
        club.append(h('span', { class: 'brand-name', title: clubName(s.userClub) }, shortName(s.userClub, true)),
          h('span', { class: 'brand-rec' }, `${record(s.record.w, s.record.l, s.record.otl)}, ${s.record.pts} pts`));
        date.append(whereText(s));
        // The summer: one filled button in place of the sim buttons.
        if (s.phase === 'offseason' && s.nextSeason !== null) {
          const btn = h('button', { type: 'button', class: 'primary', 'data-start': '', onclick: () => onStart() }, `Start ${s.nextSeason}`);
          buttons.push(btn);
          sims.append(btn);
        }
        for (const b of s.stops) {
          const btn = h('button', { type: 'button', class: b.stop === 'nextUserGame' ? 'primary' : '', 'data-stop': b.stop, onclick: () => onSim(b.stop) }, b.label);
          buttons.push(btn);
          sims.append(btn);
        }
      }
      nav.replaceChildren(...NAV.map((n) => (s === null && n.route !== 'saves'
        ? h('span', { class: 'off', 'aria-disabled': 'true', title: 'Start a game first' }, n.label)
        : h('a', { href: `#/${n.route}`, 'aria-current': n.route === route ? 'page' : null }, n.label))));
    },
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
