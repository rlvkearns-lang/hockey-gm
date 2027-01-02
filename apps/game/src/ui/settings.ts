import { refreshLogos } from './logos';
import type { Page } from './app';
import { PACES, pace, setPace } from '../draft-clock';
import { autosave } from '../store';
import { h, teamHeading } from './dom';
import { ruleRows } from './rules';

type Theme = 'dark' | 'light' | 'system';
type Density = 'regular' | 'compact';
/** The big alerts over the page he wants to see: his own team's, other teams' trades, other teams' injuries. Each on its own. */
export type AlertKind = 'mine' | 'trades' | 'injuries';
type Alerts = Record<AlertKind, boolean>;
type Preferences = { theme: Theme; density: Density; photos: boolean; alerts: Alerts };
const key = 'hockey-gm.appearance';
const defaults: Preferences = { theme: 'dark', density: 'regular', photos: true, alerts: { mine: true, trades: true, injuries: true } };

function read(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}');
    return {
      theme: value.theme === 'light' || value.theme === 'system' ? value.theme : 'dark',
      density: value.density === 'compact' ? 'compact' : 'regular',
      photos: value.photos !== false,
      // An earlier version kept one choice for all of them: the whole league, only his team ('mine'), or 'off'.
      alerts: value.alerts !== null && typeof value.alerts === 'object' ? { mine: value.alerts.mine !== false, trades: value.alerts.trades !== false, injuries: value.alerts.injuries !== false }
        : { mine: value.alerts !== 'off', trades: value.alerts !== 'off' && value.alerts !== 'mine', injuries: value.alerts !== 'off' && value.alerts !== 'mine' },
    };
  } catch { return { ...defaults, alerts: { ...defaults.alerts } }; }
}

let prefs = read();
let media: MediaQueryList | undefined;
export const showPhotos = (): boolean => prefs.photos;
export const showsAlert = (kind: AlertKind): boolean => prefs.alerts[kind];

function apply(): void {
  const root = document.documentElement;
  const previous = root.dataset.theme;
  root.dataset.theme = prefs.theme === 'system' ? (media?.matches ? 'light' : 'dark') : prefs.theme;
  root.dataset.density = prefs.density;
  if (previous !== root.dataset.theme) refreshLogos();
}

export function initAppearance(): () => void {
  media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: light)') : undefined;
  const query = media;
  query?.addEventListener?.('change', apply);
  apply();
  return () => query?.removeEventListener?.('change', apply);
}

export function settingsButton(): HTMLButtonElement {
  return h('button', { type: 'button', class: 'nav-settings-link', onclick: () => { location.hash = '#/settings'; } },
    'Settings');
}

export const settingsPage: Page = (app, root) => {
  const note = h('p', { class: 'muted', role: 'status' });
  function save(): void {
    apply();
    try { localStorage.setItem(key, JSON.stringify(prefs)); note.textContent = ''; }
    catch { note.textContent = 'This session only'; }
  }

  function options<T extends string>(name: string, title: string, choices: [T, string][], selected: T, set: (v: T) => void) {
    return h('fieldset', { class: 'setting ' + name }, h('legend', null, title),
      h('div', { class: 'setting-options' }, ...choices.map(([value, label]) =>
        h('label', { class: 'setting-option' },
          h('input', { type: 'radio', name, value, checked: selected === value, onchange: () => set(value) }),
          name === 'theme' ? h('span', { class: 'palette ' + value, 'aria-hidden': 'true' }, h('i'), h('i'), h('i')) : null,
          h('span', null, label)))));
  }

  const head = teamHeading('Settings', app.summary);
  head.append(h('a', { class: 'btn', href: app.summary ? '#/home' : '#/new' }, app.summary ? 'Home' : 'New game'));
  // The league's own rules first: they belong to this save. How the game looks belongs to this device.
  const s = app.summary;
  const league = s?.rules === undefined ? null : h('section', { class: 'setting-league' }, h('h2', null, 'Your league'), ruleRows(s.rules, (change) => {
    void app.client.rules(change).then((next) => { app.setSummary(next); note.textContent = ''; return autosave(next); }).catch((e: unknown) => { note.textContent = `Not changed: ${(e as Error).message}`; });
  }, true));
  root.append(h('div', { class: 'preferences' }, head, league, league === null ? null : h('h2', { class: 'setting-device' }, 'This device'),
    options<Theme>('theme', 'Appearance', [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']], prefs.theme,
      theme => { prefs.theme = theme; save(); }),
    options<Density>('density', 'Table spacing', [['regular', 'Regular'], ['compact', 'Compact']], prefs.density,
      density => { prefs.density = density; save(); }),
    options('portraits', 'Player portraits', [['photos', 'Headshots'], ['logos', 'Team logos']], prefs.photos ? 'photos' : 'logos',
      value => { prefs.photos = value === 'photos'; save(); }),
    h('fieldset', { class: 'setting alerts' }, h('legend', null, 'Pop-up alerts'),
      h('div', { class: 'setting-options' }, ...([['mine', 'My team'], ['trades', 'Other teams’ trades'], ['injuries', 'Other teams’ injuries']] as const).map(([kind, label]) =>
        h('label', { class: 'setting-option' },
          h('input', { type: 'checkbox', name: 'alerts', value: kind, checked: prefs.alerts[kind], onchange: (e: Event) => { prefs.alerts = { ...prefs.alerts, [kind]: (e.currentTarget as HTMLInputElement).checked }; save(); } }),
          h('span', null, label))))),
    options('pace', 'Draft pace', PACES.map(p => [p.pace, p.label]), pace(), setPace),
    note));
};
