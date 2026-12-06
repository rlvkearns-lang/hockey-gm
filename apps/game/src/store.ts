/**
 * Saving. After each sim the game is autosaved to IndexedDB; where the browser blocks storage (a sandboxed page, a
 * private window) every access fails quietly and the page runs without it, offering file export and import only.
 * Every storage access is wrapped in try/catch and a timeout, so a blocked or hanging database never stops the page.
 */
import { client } from './client';
import type { Summary } from './protocol';

const DB = 'hockey-gm', STORE = 'saves', KEY = 'autosave';
export type SaveMeta = { savedAt: string; club: string; date: string; season: string };

let available: boolean | null = null;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('storage timed out')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

function openDb(): Promise<IDBDatabase> {
  return withTimeout(new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { try { req.result.createObjectStore(STORE); } catch (e) { reject(e); } };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
      req.onblocked = () => reject(new Error('indexedDB blocked'));
    } catch (e) { reject(e); }
  }), 3000);
}

async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await withTimeout(new Promise<T>((resolve, reject) => {
      try {
        const r = f(db.transaction(STORE, mode).objectStore(STORE));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error ?? new Error('indexedDB request failed'));
      } catch (e) { reject(e); }
    }), 5000);
  } finally {
    try { db.close(); } catch { /* ignore */ }
  }
}

/** Whether this browser lets the page keep an autosave (checked once). */
export async function storageAvailable(): Promise<boolean> {
  if (available !== null) return available;
  try {
    if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
    await tx('readonly', (s) => s.count());
    available = true;
  } catch {
    available = false;
  }
  return available;
}

/** Saves the current game (fetched from the worker). False when storage is blocked or the write failed. */
export async function autosave(s: Summary): Promise<boolean> {
  if (!(await storageAvailable())) return false;
  try {
    const json = await client().get({ kind: 'save' });
    const meta: SaveMeta = { savedAt: new Date().toISOString(), club: s.userClub, date: s.date, season: s.season };
    await tx('readwrite', (st) => st.put({ meta, json }, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function loadAutosave(): Promise<{ meta: SaveMeta; json: string } | null> {
  if (!(await storageAvailable())) return null;
  try {
    const v = (await tx('readonly', (s) => s.get(KEY))) as { meta: SaveMeta; json: string } | undefined;
    return v !== undefined && typeof v.json === 'string' ? v : null;
  } catch {
    return null;
  }
}

export async function clearAutosave(): Promise<void> {
  if (!(await storageAvailable())) return;
  try { await tx('readwrite', (s) => s.delete(KEY)); } catch { /* ignore */ }
}

/** Downloads the current game as a .json file. */
export async function exportSave(): Promise<void> {
  const [json, s] = await Promise.all([client().get({ kind: 'save' }), client().get({ kind: 'summary' })]);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hockey-gm-${s.userClub.toLowerCase()}-${s.date}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Loads a save file into the game (the worker checks it) and autosaves it. */
export async function importSave(file: File): Promise<Summary> {
  const text = await file.text();
  const s = await client().load(text);
  await autosave(s);
  return s;
}
