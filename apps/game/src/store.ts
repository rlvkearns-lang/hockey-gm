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

/** The save format version a saved text declares (the page opens versions 2 and 3); null when the text has none. */
export function saveVersion(json: string): number | null {
  const m = /"version"\s*:\s*(\d+)/.exec(json.slice(0, 200)) ?? /"version"\s*:\s*(\d+)/.exec(json);
  return m === null ? null : Number(m[1]);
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

/** Forget the storage check (tests). */
export function resetStorageCheck(): void { available = null; }

const PREFIX = 'hgm1:';

async function pump(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    n += value.length;
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function through(bytes: Uint8Array, t: { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> }): Promise<Uint8Array> {
  const w = t.writable.getWriter();
  // Together, so a failure on either side is caught here and never left unhandled.
  const [out] = await Promise.all([pump(t.readable), w.write(bytes), w.close()]);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(text: string): Uint8Array {
  const s = atob(text.replace(/\s+/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export const canCompress = (): boolean => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

/** A save as text to copy: gzip then base64 behind "hgm1:" where the browser can compress, the plain JSON otherwise. */
export async function encodeSave(json: string): Promise<string> {
  if (!canCompress()) return json;
  try {
    const gz = await through(new TextEncoder().encode(json), new CompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>);
    return PREFIX + toBase64(gz);
  } catch {
    return json;
  }
}

/** The save JSON from pasted or loaded text: either form encodeSave writes. */
export async function decodeSave(text: string): Promise<string> {
  const t = text.trim();
  if (t.startsWith('{')) return t;
  if (!t.startsWith(PREFIX)) throw new Error('not a hockey-gm save (expected the text the Saves page gives, or a .json save)');
  if (!canCompress()) throw new Error('this browser cannot read a compressed save; export it as a .json file instead');
  let bytes: Uint8Array;
  try { bytes = fromBase64(t.slice(PREFIX.length)); } catch { throw new Error('the save text is damaged (not base64); copy all of it'); }
  try {
    return new TextDecoder().decode(await through(bytes, new DecompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>));
  } catch {
    throw new Error('the save text is damaged or cut short; copy all of it');
  }
}

/** The current game as save text (see encodeSave). */
export async function saveText(): Promise<string> {
  return encodeSave(await client().get({ kind: 'save' }));
}

/** Loads save text (pasted, or a file's contents) into the game and autosaves it. */
export async function loadSaveText(text: string): Promise<Summary> {
  const s = await client().load(await decodeSave(text));
  await autosave(s);
  return s;
}

/**
 * Starts a download of the current game as a .json file. Browsers give no word when a download is blocked (a sandboxed
 * frame), so the Saves page always offers the save as text as well.
 */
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

/** Loads a save file (.json, or a text file holding the copied save text). */
export async function importSave(file: File): Promise<Summary> {
  return loadSaveText(await file.text());
}

/** Whether downloads are likely blocked: a page with an opaque origin is in a sandboxed frame. */
export function downloadsLikelyBlocked(): boolean {
  try { return self.origin === 'null'; } catch { return true; }
}

/** Copies text: the clipboard API, else a selected textarea and the copy command. False when neither worked. */
export async function copyText(text: string, area?: HTMLTextAreaElement): Promise<boolean> {
  // Ask the permissions policy first: a frame without clipboard-write would log a violation for a plain attempt.
  let allowed = true;
  try {
    const policy = (document as unknown as { featurePolicy?: { allowsFeature(f: string): boolean } }).featurePolicy;
    if (policy !== undefined) allowed = policy.allowsFeature('clipboard-write');
  } catch { allowed = false; }
  try {
    if (allowed && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through */ }
  try {
    if (area !== undefined) { area.focus(); area.select(); }
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  }
}
