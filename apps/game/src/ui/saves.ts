/**
 * Saves: how the game is kept right now (autosave, download, copy as text), the save as text to copy (always works,
 * even in a sandboxed frame that blocks downloads and storage), and loading from a file or pasted text.
 */
import { dateShort } from '../format';
import { autosave, canCompress, copyText, downloadsLikelyBlocked, exportSave, importSave, loadAutosave, loadSaveText, saveText } from '../store';
import type { App } from './app';
import { h, section } from './dom';

/** "14:05 today" or "Dec 3, 14:05" from an ISO time (the page's own clock; never in league logic). */
function savedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date().toDateString() ? `at ${hm} today` : `${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${hm}`;
}

const kb = (n: number) => `${Math.max(1, Math.round(n / 1024)).toLocaleString('en')} KB`;

export async function savesPage(app: App, root: HTMLElement): Promise<void> {
  const auto = app.storage ? await loadAutosave() : null;
  const blocked = downloadsLikelyBlocked();
  const ways = h('ul', { class: 'ways' },
    h('li', null, h('b', null, 'Autosave in this browser: '), app.storage
      ? h('span', { class: 'ok' }, 'on', auto !== null ? ` (last saved ${savedAt(auto.meta.savedAt)}: ${auto.meta.club}, ${dateShort(auto.meta.date)}; it saves after every sim and every change to your lines or tactics)` : ' (nothing saved yet)')
      : h('span', { class: 'bad' }, 'off: this browser does not let the page store anything here; a reload loses the game unless you save it below')),
    h('li', null, h('b', null, 'Download a file: '), blocked
      ? h('span', { class: 'bad' }, 'probably blocked here (the page is in a sandboxed frame); use the text below')
      : h('span', { class: 'ok' }, 'available')),
    h('li', null, h('b', null, 'Copy as text: '), h('span', { class: 'ok' }, 'always works'), canCompress() ? ' (compressed)' : ' (plain JSON)'));

  const out = h('textarea', { id: 'save-text', class: 'save-text', readonly: true, rows: 5, spellcheck: 'false', 'aria-label': 'Save text', hidden: true });
  const outNote = h('p', { class: 'muted small', role: 'status' });
  const selectBtn = h('button', { type: 'button', hidden: true, onclick: () => { out.focus(); out.select(); } }, 'Select all');
  const copyBtn = h('button', {
    type: 'button', hidden: true,
    onclick: async () => {
      outNote.textContent = (await copyText(out.value, out)) ? 'Copied. Keep it somewhere safe (a note, a file, an email to yourself).' : 'Copying is blocked here: the text is selected, press Ctrl+C (or ⌘C) to copy it.';
      out.focus(); out.select();
    },
  }, 'Copy');
  const show = h('button', {
    type: 'button', class: 'primary', id: 'show-save',
    onclick: async () => {
      show.disabled = true;
      try {
        out.value = await saveText();
        out.hidden = false; selectBtn.hidden = false; copyBtn.hidden = false;
        outNote.textContent = `${kb(out.value.length)} of text. Copy all of it; paste it under "Load" to continue later.`;
        out.focus(); out.select();
      } catch (e) { outNote.textContent = `Could not make the save: ${(e as Error).message}`; }
      show.disabled = false;
    },
  }, 'Show save as text');
  const download = h('button', {
    type: 'button',
    onclick: () => {
      exportSave().then(() => app.status(blocked ? 'If no download appeared, it was blocked: use the save text instead.' : 'Download started (if your browser allows it).'), (e: Error) => app.status(`Export failed: ${e.message}`));
    },
  }, 'Download .json');

  const file = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', id: 'import-file' });
  const loaded = (s: { userClub: string; date: string }) => { app.status(`Loaded: ${s.userClub}, ${dateShort(s.date)}`); app.go('#/home'); };
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (f === undefined) return;
    try { const s = await importSave(f); app.setSummary(s); loaded(s); } catch (e) { inNote.textContent = `Could not load ${f.name}: ${(e as Error).message}`; }
  });
  const paste = h('textarea', { id: 'load-text', class: 'save-text', rows: 4, spellcheck: 'false', placeholder: 'Paste the save text here', 'aria-label': 'Save text to load' });
  const inNote = h('p', { class: 'muted small', role: 'status' });
  const loadBtn = h('button', {
    type: 'button', id: 'load-pasted',
    onclick: async () => {
      if (paste.value.trim() === '') { inNote.textContent = 'Paste a save first.'; return; }
      loadBtn.disabled = true;
      try { const s = await loadSaveText(paste.value); app.setSummary(s); loaded(s); } catch (e) { inNote.textContent = `Could not load it: ${(e as Error).message}`; }
      loadBtn.disabled = false;
    },
  }, 'Load pasted save');

  const keep = h('input', { type: 'checkbox', id: 'restart-keep' });
  // Restart: two presses (no confirm dialog: a sandboxed frame blocks them).
  let armed = false;
  const restart = app.summary === null ? null : h('button', {
    type: 'button', id: 'restart',
    onclick: async () => {
      const s0 = app.summary;
      if (s0 === null) return;
      if (!armed) { armed = true; restart!.textContent = `Press again to restart the ${s0.season} season with ${s0.userClub}`; restart!.classList.add('primary'); return; }
      restart!.disabled = true;
      try {
        const keepIt = keep.checked;
        const s = await app.client.newGame(s0.userClub, s0.seed, keepIt);
        app.setSummary(s);
        await autosave(s);
        app.status(`Restarted: ${s.userClub}, ${dateShort(s.date)}. ${keepIt ? 'Your lines, scratches and tactics were kept.' : 'Lines, scratches and tactics are back to the coach\'s.'}`);
        app.go('#/home');
      } catch (e) { app.status(`Could not restart: ${(e as Error).message}`); restart!.disabled = false; }
    },
  }, `Restart the season with ${app.summary.userClub}`);

  root.append(h('h1', null, 'Saves'),
    section('How your game is kept right now', ways),
    app.summary === null ? section('Save', h('p', { class: 'muted' }, 'No game in progress.'))
      : section('Save', h('div', { class: 'row' }, show, download), out, h('div', { class: 'row' }, selectBtn, copyBtn), outNote),
    section('Load', h('p', null, h('label', { for: 'import-file' }, 'From a file '), file), paste, h('div', { class: 'row' }, loadBtn), inNote),
    section('New game', h('div', { class: 'row' }, restart ?? '', h('a', { class: 'btn', href: '#/new' }, 'Start a new game')),
      restart !== null ? h('p', null, h('label', { for: 'restart-keep', class: 'coach-toggle' }, keep, ' Keep my lines, scratches and tactics')) : null,
      restart !== null ? h('p', { class: 'muted small' }, 'Restarting keeps your club and the seed: the same season from day one. Unless you tick the box, your lines, scratches and tactics go back to the coach\'s. Either button replaces the game in progress (save it above first to keep it).') : null));
}
