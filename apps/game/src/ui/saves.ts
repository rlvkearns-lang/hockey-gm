/** Saves: export the game to a file, load one, and say whether the browser keeps an autosave. Placeholder pages too. */
import { dateShort } from '../format';
import { exportSave, importSave, loadAutosave } from '../store';
import type { App } from './app';
import { h, section } from './dom';

export async function savesPage(app: App, root: HTMLElement): Promise<void> {
  const auto = app.storage ? await loadAutosave() : null;
  const file = h('input', { type: 'file', accept: '.json,application/json', id: 'import-file' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (f === undefined) return;
    try { app.setSummary(await importSave(f)); app.status(`Loaded ${f.name}`); location.hash = '#/home'; } catch (e) { app.status(`Could not load ${f.name}: ${(e as Error).message}`); }
  });
  root.append(h('h1', null, 'Saves'),
    section('This game',
      app.summary === null ? h('p', { class: 'muted' }, 'No game in progress.') : h('p', null, h('button', { type: 'button', onclick: () => { exportSave().catch((e: Error) => app.status(`Export failed: ${e.message}`)); } }, 'Export save file')),
      app.storage
        ? h('p', { class: 'muted small' }, auto !== null ? `Autosaved after every sim (last: ${auto.meta.club}, ${dateShort(auto.meta.date)}).` : 'Autosaved after every sim.')
        : h('p', { class: 'muted small' }, 'This browser does not let the page store anything here, so there is no autosave: export a save file to keep your game.')),
    section('Load a save file', h('p', null, h('label', { for: 'import-file' }, 'Save file (.json) '), file)),
    section('New game', h('p', null, h('a', { class: 'btn', href: '#/new' }, 'Start a new game'))));
}

export function placeholderPage(title: string, what: string) {
  return (_app: App, root: HTMLElement): void => {
    root.append(h('h1', null, title), section(title, h('p', { class: 'muted' }, what)));
  };
}
