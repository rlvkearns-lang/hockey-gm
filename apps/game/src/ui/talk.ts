/**
 * The Talk page (#/talk, #/talk/<who>): the people who write to the GM, one thread each. The list is the threads newest first (name, job, the start of his last line, its date, a dot and the
 * count when unread). A thread is his lines oldest first, the GM's own on the right, each with its date; a line's man is a link while he can be opened; a letter's choices are buttons under it.
 * Opening a thread reads it and the page opens at the newest line. The AI is asked for the newest lines that may still have it (the same guards as the panel: one request at a time for each
 * line, a failed one not again, a refusal by the viewer for the whole page session) and its words are only ever set as text. Marks and dates only; the sentences are the people's.
 */
import { askScout, failed, flying, isRefused, sampleOf, setRefused } from '../ai-voice';
import type { TalkLine } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h } from './dom';

const href = (id: string): string => `#/prospect/${encodeURIComponent(id)}`;

/** "Ask {scout}" on the panel: asks the scout who knows the man best and opens the thread; resolves to the few words of why not, or null. */
export const askAbout = (app: App, prospect: string): (() => Promise<string | null>) => async () => {
  const r = await app.client.talkAsk(prospect);
  app.setSummary(r.summary);
  if (r.refused !== undefined) return r.refused;
  if (app.summary !== null) void autosave(app.summary);
  if (r.who !== undefined) app.go(`#/talk/${encodeURIComponent(r.who)}`);
  return null;
};

async function listPage(app: App, root: HTMLElement): Promise<void> {
  const v = await app.client.get({ kind: 'talkList' });
  root.append(h('h1', null, 'Talk'));
  if (v.threads.length === 0) { root.append(h('div', { class: 'empty' }, 'No messages')); return; }
  root.append(h('ul', { class: 'talk-list' }, v.threads.map((t) => h('li', null,
    h('a', { class: `talk-row${t.unread > 0 ? ' unread' : ''}`, href: `#/talk/${encodeURIComponent(t.who)}`, 'data-who': t.who },
      h('span', { class: 'talk-who' }, h('span', { class: 'talk-name' }, t.name), t.job === '' ? null : h('span', { class: 'talk-job' }, t.job)),
      h('span', { class: 'talk-date' }, t.date),
      t.unread > 0 ? h('span', { class: 'talk-count', 'aria-label': `${t.unread} unread` }, String(t.unread)) : null,
      h('span', { class: 'talk-last' }, t.last))))));
}

/** The lines the AI may still be asked for, newest first, one at a time; the answer is kept by the worker and set on its own line as text. */
export async function askLines<L extends { id: number; text: string; ai: TalkLine['ai']; mine?: boolean }>(app: App, root: HTMLElement, lines: L[], put?: (el: Element, text: string, line: L) => void): Promise<void> {
  const want = lines.filter((l) => l.ai !== null && l.mine !== true).reverse();
  if (want.length === 0 || isRefused()) return;
  const sample = await sampleOf();
  if (sample === null) return;
  for (const l of want) {
    const ai = l.ai;
    if (ai === null || isRefused()) return;
    const key = `msg|${l.id}|${ai.k}`;
    if (flying.has(key) || failed.has(key)) continue;
    flying.add(key);
    try {
      const got = await askScout(sample, ai.prompt);
      if (got === null) { failed.add(key); continue; }
      if ('refused' in got) { setRefused(); return; }
      const kept = await app.client.talkAi(l.id, ai.k, got.text);
      if (!kept.kept) { failed.add(key); continue; }
      l.text = got.text;
      l.ai = null;
      if (app.summary !== null) void autosave(app.summary);
      for (const el of root.querySelectorAll(`[data-msg="${l.id}"] .tl-text`)) el.textContent = got.text;
      for (const el of root.querySelectorAll(`[data-msg="${l.id}"] .voice-text`)) { if (put === undefined) el.textContent = got.text; else put(el, got.text, l); }
    } catch { failed.add(key); /* his own words stay */ } finally { flying.delete(key); }
  }
}

async function threadPage(app: App, root: HTMLElement, who: string): Promise<void> {
  let v = await app.client.get({ kind: 'talkThread', who });
  const body = h('div', { class: 'thread' });
  root.append(h('div', { class: 'thread-head' }, h('h1', null, v.name), v.job === '' ? null : h('div', { class: 'thread-job' }, v.job)), body);

  const toEnd = (): void => { try { (body.lastElementChild as HTMLElement | null)?.scrollIntoView({ block: 'end' }); } catch { /* no layout */ } };
  const draw = (): void => {
    body.replaceChildren(...v.lines.map((l) => {
      const status = h('span', { class: 'tl-status muted', role: 'status' });
      const choices = l.picked !== null || l.choices.length === 0 ? null : h('div', { class: 'tl-choices' },
        ...l.choices.map((c) => h('button', {
          type: 'button', class: 'tb', 'data-key': c.key,
          onclick: (e: Event) => {
            const b = e.currentTarget as HTMLButtonElement;
            b.disabled = true;
            void answer(l, c.key, status).finally(() => { b.disabled = false; });
          },
        }, c.label)), status);
      return h('div', { class: `tl ${l.mine ? 'tl-me' : 'tl-them'}`, 'data-msg': l.id },
        h('div', { class: 'tl-meta' }, h('span', { class: 'tl-date' }, l.date),
          l.prospect === null ? null : l.prospect.id === null ? h('span', { class: 'tl-man' }, l.prospect.name) : h('a', { class: 'plink tl-man', href: href(l.prospect.id) }, l.prospect.name)),
        h('div', { class: 'tl-text' }, l.text), choices);
    }));
  };
  /** A choice: the worker answers, or refuses in a few words that stay beside the buttons; the page stays as it was. */
  const answer = async (l: TalkLine, key: string, status: HTMLElement): Promise<void> => {
    try {
      const r = await app.client.talkAnswer(l.id, key);
      app.setSummary(r.summary);
      if (r.refused !== undefined) { status.textContent = r.refused; return; }
      if (app.summary !== null) void autosave(app.summary);
      v = await app.client.get({ kind: 'talkThread', who });
      draw();
      toEnd();
      void askLines(app, root, v.lines);
    } catch { status.textContent = 'Not done'; }
  };

  draw();
  // Opening a thread reads it.
  {
    try { const r = await app.client.talkRead(who); app.setSummary(r.summary); if (app.summary !== null) void autosave(app.summary); } catch { /* it stays unread */ }
  }
  // The page opens at the newest line: after the page has drawn (a new page starts at the top), and only when it is still at the top (a step back keeps its own place).
  setTimeout(() => { if (root.isConnected && window.scrollY < 1) toEnd(); }, 0);
  void askLines(app, root, v.lines);
}

export async function talkPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const who = decodeURIComponent(args[0] ?? '');
  if (who === '') return listPage(app, root);
  return threadPage(app, root, who);
}
