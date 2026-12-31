import { settingsButton } from './settings';
/** New game: the 32 clubs by conference and division (Vancouver picked), a seed, Start; or load a save file. */
import { dateShort, inkOn } from '../format';
import type { ClubTag } from '../protocol';
import { importSave, loadAutosave, autosave, clearAutosave, saveVersion, type SaveMeta } from '../store';
import type { App } from './app';
import { opensOn } from './nav';
import type { LeagueRules } from '@hockey/league';
import { chip, h, section } from './dom';
import { ruleRows } from './rules';
import { logoMark } from './logos';

export async function newGamePage(app: App, root: HTMLElement): Promise<void> {
  const clubs: ClubTag[] = await app.client.get({ kind: 'clubs' });
  const confs = new Map<string, Map<string, ClubTag[]>>();
  for (const c of clubs) {
    const d = confs.get(c.conference) ?? new Map<string, ClubTag[]>();
    d.set(c.division, [...(d.get(c.division) ?? []), c]);
    confs.set(c.conference, d);
  }
  const preset = app.summary?.userClub ?? (clubs.some((c) => c.id === 'VAN') ? 'VAN' : clubs[0]!.id);
  // No <form>: a sandboxed frame without allow-forms never fires submit. A button and Enter on the list instead.
  const form = h('div', { class: 'new-game', role: 'group', 'aria-label': 'Pick your team' });
  const grid = h('div', { class: 'club-grid' });
  for (const [conf, divs] of [...confs].sort(([a], [b]) => a.localeCompare(b))) {
    for (const [div, list] of [...divs].sort(([a], [b]) => a.localeCompare(b))) {
      grid.append(h('fieldset', { class: 'division' },
        h('legend', null, `${div} `, h('span', { class: 'muted' }, conf)),
        ...list.sort((a, b) => a.name.localeCompare(b.name)).map((c) =>
          h('label', { class: 'pick' },
            h('input', { type: 'radio', name: 'club', value: c.id, checked: c.id === preset }),
            logoMark(c.id, 'm') ?? chip(c.id), h('span', null, c.name)))));
    }
  }
  const rules: LeagueRules = {};
  const seed = h('input', { type: 'number', name: 'seed', id: 'seed', min: 0, step: 1, value: Math.floor(Math.random() * 1e9), inputmode: 'numeric' });
  const start = h('button', { type: 'button', class: 'primary big', id: 'start' }, 'Start the season');
  const warn = app.summary !== null ? h('p', { class: 'note' }, 'Starting a new game replaces the game in progress.') : null;
  const identity = h('div', { class: 'selected-team', 'aria-live': 'polite' });
  function preview(id: string): void {
    const club = clubs.find(c => c.id === id);
    if (!club) return;
    form.style.setProperty('--team', club.colour);
    const ink = inkOn(club.colour);
    form.style.setProperty('--team-ink', ink);
    form.style.setProperty('--club-weight', ink === '#111' ? '40%' : '96%');
    identity.replaceChildren(logoMark(id, 'l') ?? chip(id),
      h('div', null, h('span', { class: 'mono-line' }, club.division), h('strong', null, club.name)));
  }
  preview(preset);
  grid.addEventListener('change', e => { if (e.target instanceof HTMLInputElement) preview(e.target.value); });
  form.append(
    identity,
    grid,
    h('details', { class: 'new-rules' }, h('summary', null, 'League settings'), ruleRows(rules, (change) => { Object.assign(rules, change); })),
    h('div', { class: 'start-row' },
      h('label', { for: 'seed', class: 'seed' }, 'Seed ', seed),
      start),
    ...(warn ? [warn] : []),
  );
  const go = async () => {
    if (app.busy || start.disabled) return;
    const picked = (form.querySelector('input[name=club]:checked') as HTMLInputElement | null)?.value ?? preset;
    start.disabled = true;
    try {
      const s = await app.client.newGame(picked, Math.max(0, Math.floor(Number(seed.value) || 0)), false, rules.injuries !== 'off', rules);
      app.setSummary(s);
      await autosave(s);
      app.go('#/home');
    } catch (err) {
      app.status(`Could not start: ${(err as Error).message}`);
      start.disabled = false;
    }
  };
  start.addEventListener('click', () => { void go(); });
  grid.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void go(); } });

  const loadInput = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', id: 'load-file' });
  loadInput.addEventListener('change', async () => {
    const f = loadInput.files?.[0];
    if (f === undefined) return;
    try {
      const s = await importSave(f);
      app.setSummary(s);
      app.go(opensOn(s));
    } catch (err) {
      app.status(`Could not load ${f.name}: ${(err as Error).message}`);
    }
  });
  const auto = await loadAutosave();
  const cont = auto !== null && app.summary === null ? savedGameRow(app, auto) : null;

  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'New game'), settingsButton()),
    cont ?? '',
    section('Your team', form),
    section('Or load a saved game',
      h('p', null, h('label', { for: 'load-file' }, 'Save file '), loadInput),
      h('p', null, h('a', { href: '#/saves' }, 'Paste save text')),
      app.storage ? null : h('p', { class: 'muted' }, 'No autosave here. Keep your game from Saves.')),
  );
}

/** The autosave as a row: a Continue button when the page can open it; an old save, with Delete, when it cannot. */
export function savedGameRow(app: App, auto: { meta: SaveMeta; json: string }): HTMLElement {
  const label = `${auto.meta.club}, ${dateShort(auto.meta.date)}`;
  const version = saveVersion(auto.json);
  if (version === 2 || version === 3) {
    return h('p', { class: 'saved-game' }, h('button', {
      type: 'button', onclick: async () => {
        try { const s = await app.client.load(auto.json); app.setSummary(s); app.go(opensOn(s)); } catch (err) { app.status(`Could not load the autosave: ${(err as Error).message}`); }
      },
    }, `Continue: ${label}`));
  }
  const row = h('p', { class: 'saved-game old' }, h('span', { class: 'muted' }, `Old save: ${label}`), ' ',
    h('button', { type: 'button', class: 'delete-old', onclick: async () => { await clearAutosave(); row.remove(); } }, 'Delete'));
  return row;
}
