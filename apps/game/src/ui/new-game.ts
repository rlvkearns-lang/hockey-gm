/** New game: the 32 clubs by conference and division (Vancouver picked), a seed, Start; or load a save file. */
import { dateShort } from '../format';
import type { ClubTag } from '../protocol';
import { importSave, loadAutosave, autosave } from '../store';
import type { App } from './app';
import { chip, h, section } from './dom';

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
  const form = h('div', { class: 'new-game', role: 'group', 'aria-label': 'Pick your club' });
  const grid = h('div', { class: 'club-grid' });
  for (const [conf, divs] of [...confs].sort(([a], [b]) => a.localeCompare(b))) {
    for (const [div, list] of [...divs].sort(([a], [b]) => a.localeCompare(b))) {
      grid.append(h('fieldset', { class: 'division' },
        h('legend', null, `${div} `, h('span', { class: 'muted' }, conf)),
        ...list.sort((a, b) => a.name.localeCompare(b.name)).map((c) =>
          h('label', { class: 'pick' },
            h('input', { type: 'radio', name: 'club', value: c.id, checked: c.id === preset }),
            chip(c.id), h('span', null, c.name)))));
    }
  }
  const seed = h('input', { type: 'number', name: 'seed', id: 'seed', min: 0, step: 1, value: Math.floor(Math.random() * 1e9), inputmode: 'numeric' });
  const start = h('button', { type: 'button', class: 'primary big', id: 'start' }, 'Start the season');
  const warn = app.summary !== null ? h('p', { class: 'note' }, 'Starting a new game replaces the game in progress (export it from Saves first to keep it).') : null;
  form.append(
    h('p', { class: 'lede' }, 'Pick the club you will run. You play the 2026-27 schedule with real rosters; every other club is run by its coach.'),
    grid,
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
      const s = await app.client.newGame(picked, Math.max(0, Math.floor(Number(seed.value) || 0)));
      app.setSummary(s);
      await autosave(s);
      location.hash = '#/home';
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
      app.setSummary(await importSave(f));
      location.hash = '#/home';
    } catch (err) {
      app.status(`Could not load ${f.name}: ${(err as Error).message}`);
    }
  });
  const auto = await loadAutosave();
  const cont = auto !== null && app.summary === null
    ? h('p', null, h('button', {
      type: 'button', onclick: async () => {
        try { app.setSummary(await app.client.load(auto.json)); location.hash = '#/home'; } catch (err) { app.status(`Could not load the autosave: ${(err as Error).message}`); }
      },
    }, `Continue: ${auto.meta.club}, ${dateShort(auto.meta.date)}`))
    : null;

  root.append(
    h('h1', null, 'New game'),
    section('Your club', form),
    section('Or load a saved game',
      cont,
      h('p', null, h('label', { for: 'load-file' }, 'Save file '), loadInput),
      h('p', null, 'Have save text you copied? ', h('a', { href: '#/saves' }, 'Paste it on the Saves page'), '.'),
      app.storage ? null : h('p', { class: 'muted' }, 'This browser does not let the page store anything here, so there is no autosave: keep your game from Saves (as a file or as text).')),
  );
}
