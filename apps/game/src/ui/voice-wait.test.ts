/** The writing mark: a line the AI has not written shows the mark, then its words; its built-in words only when the AI cannot answer, and then they stay. Synthetic lines, a fake host, fake timers. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetAsked, type Sample } from '../ai-voice';
import type { App } from './app';
import { askLines, wordsOf } from './talk';

type Line = { id: number; text: string; ai: { k: string; prompt: string } | null; mine?: boolean };
let sent: { id: number; text: string }[] = [];
const app = { summary: null, client: { talkAi: async (id: number, _k: string, text: string) => { sent.push({ id, text }); return { kept: true }; } } } as unknown as App;

beforeEach(() => { vi.useFakeTimers(); document.body.replaceChildren(); forgetAsked(); sent = []; });
afterEach(() => { vi.useRealTimers(); delete (globalThis as { claude?: unknown }).claude; });

const tick = () => vi.advanceTimersByTimeAsync(0);
const mk = (n: number): Line[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, text: `built-in ${i + 1}`, ai: { k: 'k', prompt: `p${i + 1}` } }));
/** The lines as the Talk page draws them. */
const draw = (root: HTMLElement, lines: Line[]): void => {
  root.replaceChildren(...lines.map((l) => { const d = document.createElement('div'); d.setAttribute('data-msg', String(l.id)); const t = document.createElement('div'); t.className = 'tl-text'; t.append(wordsOf(l)); d.append(t); return d; }));
};
const slot = (root: HTMLElement, id: number) => root.querySelector(`[data-msg="${id}"] .tl-text`)!;
const hostOf = (sample: Sample | null) => {
  const asked: string[] = [];
  (globalThis as { claude?: unknown }).claude = { use: async () => (sample === null ? null : (p: string, o?: unknown) => { asked.push(p); return sample(p, o as never); }) };
  return asked;
};
/** A sample whose answers are given by hand, in the order of the asking. */
const manual = () => {
  const open: { prompt: string; ok: (t: string) => void; no: (e: unknown) => void }[] = [];
  const sample: Sample = (prompt) => new Promise((ok, no) => { open.push({ prompt, ok: (text) => ok({ text, truncated: false }), no }); });
  return { sample, open };
};
const root = (): HTMLElement => { const r = document.createElement('div'); document.body.append(r); return r; };

describe('the writing mark', () => {
  it('shows the mark and none of the built-in words, then the AI\'s words with no mark', async () => {
    const { sample, open } = manual();
    hostOf(sample);
    const r = root(), lines = mk(1);
    draw(r, lines);
    expect(slot(r, 1).querySelector('.voice-wait[role="status"][aria-label="Writing"]')).not.toBeNull();
    expect(slot(r, 1).querySelectorAll('.voice-wait i')).toHaveLength(3);
    void askLines(app, r, lines);
    await tick();
    expect(slot(r, 1).querySelector('.voice-wait')).not.toBeNull();
    expect(r.textContent).not.toContain('built-in');
    open[0]!.ok('Words from the AI.');
    await tick();
    expect(slot(r, 1).textContent).toBe('Words from the AI.');
    expect(r.querySelector('.voice-wait')).toBeNull();
    expect(sent).toEqual([{ id: 1, text: 'Words from the AI.' }]);
  });
  it('after 15 seconds the built-in words show and stay; a late answer is still sent to the worker', async () => {
    const { sample, open } = manual();
    hostOf(sample);
    const r = root(), lines = mk(1);
    draw(r, lines);
    void askLines(app, r, lines);
    await tick();
    await vi.advanceTimersByTimeAsync(14999);
    expect(slot(r, 1).querySelector('.voice-wait')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(slot(r, 1).textContent).toBe('built-in 1');
    expect(r.querySelector('.voice-wait')).toBeNull();
    open[0]!.ok('Too late.');
    await tick();
    expect(slot(r, 1).textContent).toBe('built-in 1');
    expect(sent).toEqual([{ id: 1, text: 'Too late.' }]);
    // a redraw still says the built-in words, and the line is not asked again
    draw(r, lines);
    void askLines(app, r, lines);
    await tick();
    expect(slot(r, 1).textContent).toBe('built-in 1');
    expect(open).toHaveLength(1);
  });
  it('a sample that fails: the built-in words at once, and a redraw has no mark', async () => {
    hostOf(async () => { throw new Error('down'); });
    const r = root(), lines = mk(1);
    draw(r, lines);
    expect(r.querySelector('.voice-wait')).not.toBeNull();
    void askLines(app, r, lines);
    await tick();
    expect(slot(r, 1).textContent).toBe('built-in 1');
    draw(r, lines);
    expect(r.querySelector('.voice-wait')).toBeNull();
    expect(slot(r, 1).textContent).toBe('built-in 1');
  });
  it('a refusal by the viewer: every waiting line says its built-in words at once, and the next line drawn has no mark', async () => {
    hostOf(async () => { throw { code: 'not_granted' }; });
    const r = root(), lines = mk(4);
    draw(r, lines);
    void askLines(app, r, lines);
    await tick();
    expect(r.querySelector('.voice-wait')).toBeNull();
    expect(r.textContent).toContain('built-in 1');
    expect(r.textContent).toContain('built-in 4');
    draw(r, mk(2));
    expect(r.querySelector('.voice-wait')).toBeNull();
  });
  it('a worker that does not keep the answer: the built-in words replace the mark', async () => {
    hostOf(async () => ({ text: 'Words.', truncated: false }));
    const keep = (app as unknown as { client: { talkAi: unknown } }).client.talkAi;
    (app as unknown as { client: { talkAi: unknown } }).client.talkAi = async () => ({ kept: false });
    try {
      const r = root(), lines = mk(1);
      draw(r, lines);
      void askLines(app, r, lines);
      await tick();
      expect(slot(r, 1).textContent).toBe('built-in 1');
    } finally { (app as unknown as { client: { talkAi: unknown } }).client.talkAi = keep; }
  });
  it('a host with no sample: the built-in words, and no mark was ever drawn for the next line', async () => {
    hostOf(null);
    const r = root(), lines = mk(2);
    draw(r, lines);
    expect(r.querySelector('.voice-wait')).not.toBeNull();
    void askLines(app, r, lines);
    await tick();
    expect(r.querySelector('.voice-wait')).toBeNull();
    draw(r, lines);
    expect(r.querySelector('.voice-wait')).toBeNull();
  });
  it('no host: the built-in words at once, never a mark', async () => {
    const r = root(), lines = mk(2);
    draw(r, lines);
    expect(r.querySelector('.voice-wait')).toBeNull();
    await askLines(app, r, lines);
    expect(r.textContent).toBe('built-in 1built-in 2');
  });
  it('a redraw while asking draws the mark again and the answer lands in the new element', async () => {
    const { sample, open } = manual();
    hostOf(sample);
    const r = root(), lines = mk(1);
    draw(r, lines);
    void askLines(app, r, lines);
    await tick();
    const old = slot(r, 1);
    draw(r, mk(1));
    expect(slot(r, 1)).not.toBe(old);
    expect(slot(r, 1).querySelector('.voice-wait')).not.toBeNull();
    void askLines(app, r, mk(1));
    await tick();
    expect(open).toHaveLength(1);
    expect(slot(r, 1).querySelector('.voice-wait')).not.toBeNull();
    open[0]!.ok('Landed.');
    await tick();
    expect(slot(r, 1).textContent).toBe('Landed.');
  });
  it('asks three at a time, newest first; a fourth waits for a free place; each line\'s 15 seconds run from its drawing', async () => {
    const { sample, open } = manual();
    hostOf(sample);
    const r = root(), lines = mk(5);
    draw(r, lines);
    void askLines(app, r, lines);
    await tick();
    expect(open.map((o) => o.prompt)).toEqual(['p5', 'p4', 'p3']);
    open[0]!.ok('Five.');
    await tick();
    expect(open.map((o) => o.prompt)).toEqual(['p5', 'p4', 'p3', 'p2']);
    expect(slot(r, 5).textContent).toBe('Five.');
    await vi.advanceTimersByTimeAsync(15000);
    // every line still waiting ran out of time from its drawing: line 1 never got its turn and says its built-in words
    for (const id of [1, 2, 3, 4]) expect(slot(r, id).textContent).toBe(`built-in ${id}`);
    open[3]!.ok('Late.');
    await tick();
    expect(open).toHaveLength(4);
    expect(slot(r, 2).textContent).toBe('built-in 2');
  });
  it('the GM\'s own line never shows a mark', async () => {
    hostOf(async () => ({ text: 'x', truncated: false }));
    const r = root(), lines: Line[] = [{ id: 1, text: 'mine', ai: { k: 'k', prompt: 'p' }, mine: true }];
    draw(r, lines);
    expect(r.querySelector('.voice-wait')).toBeNull();
    expect(r.textContent).toBe('mine');
  });
  it('the draft floor\'s put sets the AI\'s words and the built-in ones that replace a mark', async () => {
    const { sample, open } = manual();
    hostOf(sample);
    const r = root(), lines = mk(2);
    const got: string[] = [];
    const put = (el: Element, text: string, l: Line): void => { got.push(`${l.id}:${text}`); el.textContent = text; };
    r.replaceChildren(...lines.map((l) => { const d = document.createElement('div'); d.setAttribute('data-msg', String(l.id)); const t = document.createElement('span'); t.className = 'voice-text'; t.append(wordsOf(l)); d.append(t); return d; }));
    void askLines(app, r, lines, put);
    await tick();
    open[0]!.ok('Said.');
    await tick();
    await vi.advanceTimersByTimeAsync(15000);
    expect(got).toEqual(['2:Said.', '1:built-in 1']);
    expect(r.textContent).toBe('built-in 1Said.');
  });
  it('a host whose use(sample) never settles: after 15 seconds every marked line says its built-in words', async () => {
    (globalThis as { claude?: unknown }).claude = { use: () => new Promise(() => {}) };
    const r = root(), lines = mk(3);
    draw(r, lines);
    void askLines(app, r, lines);
    await tick();
    expect(r.querySelectorAll('.voice-wait')).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(15000);
    expect(r.querySelector('.voice-wait')).toBeNull();
    expect(r.textContent).toBe('built-in 1built-in 2built-in 3');
    draw(r, lines);
    expect(r.querySelector('.voice-wait')).toBeNull();
  });
  it('a refusal on one line while a sibling never answers: all three say their built-in words at once', async () => {
    const open: { no: (e: unknown) => void }[] = [];
    hostOf(() => new Promise((_ok, no) => { open.push({ no }); }));
    const r = root(), lines = mk(3);
    draw(r, lines);
    void askLines(app, r, lines);
    await tick();
    expect(open).toHaveLength(3);
    open[0]!.no({ code: 'not_granted' });
    await tick();
    expect(r.querySelector('.voice-wait')).toBeNull();
    expect(r.textContent).toBe('built-in 1built-in 2built-in 3');
  });
});
