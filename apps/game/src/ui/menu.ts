import type { Page } from './app';
import { h, teamHeading } from './dom';
import { GROUPS, NAV, navEntry } from './nav';
import { settingsButton } from './settings';

/** Keep the two lists in rail order, with Saves and Settings together below them. */
export const menuPage: Page = (app, root) => {
  const s = app.summary;
  root.append(teamHeading('Menu', s));
  for (const group of GROUPS) {
    const rows = NAV.filter(n => n.group === group).map(n => h('li', null, navEntry(n, s, '', 'menu-row')));
    if (group === 'MORE') rows.push(h('li', null, settingsButton()));
    root.append(h('section', { class: 'menu-group' },
      h('h2', null, group), h('ul', { class: 'menu-list' }, rows)));
  }
};
