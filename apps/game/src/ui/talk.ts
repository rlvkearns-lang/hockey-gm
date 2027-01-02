/**
 * The Talk page (#/talk, #/talk/<who>): the people who write to the GM, one thread each. The list is the threads newest first (name, job, the start of his last line, its date, a dot and the
 * count when unread). A thread is his lines oldest first, the GM's own on the right, each with its date; a line's man is a link while he can be opened; a letter's choices are buttons under it.
 * Opening a thread reads it and the page opens at the newest line. The AI is asked for the newest lines that may still have it (the same guards as the panel: one request at a time for each
 * line, a failed one not again, a refusal by the viewer for the whole page session) and its words are only ever set as text. Marks and dates only; the sentences are the people's.
 */
import { askScout, failed, flying, isRefused, isWriting, sampleOf, setRefused, startClock, stopClock, timedOut } from '../ai-voice';
import { capM, termsText } from '../format';
import type { CardView, Face, KnownRow, PromiseRow, Summary, TalkLine } from '../protocol';
import { endBadge, offeredBadge } from './badges';
import { dealForm } from './deal-form';
import { autosave } from '../store';
import type { App } from './app';
import { h, playerHref } from './dom';
import { logoMark } from './logos';
import { sendLook } from './look';
import { carryDeal, isGone, tradeCard } from './trade-card';
import { playerThumbnail } from './portrait';
import { hasMark, waitMark } from './voice-wait';

const href = (id: string): string => `#/prospect/${encodeURIComponent(id)}`;
export const playerTalkHref = (id: string): string => '#/talk/' + encodeURIComponent('player:' + id);

/** Keep the same progress on the player and line pages, including scratches. */
export function roleLink(p: { id: string; name: string; roleStatus?: string }, withName = false): HTMLElement | null {
  if (!p.roleStatus) return null;
  return h('p', { class: 'small' }, h('a', { href: playerTalkHref(p.id),
    'aria-label': `Talk with ${p.name} · ${p.roleStatus}` }, withName ? p.name + ' · ' : '', p.roleStatus));
}

/** "Ask {scout}" on the panel: asks the scout who knows the man best and opens the thread; resolves to the few words of why not, or null. */
export const askAbout = (app: App, prospect: string): (() => Promise<string | null>) => async () => {
  const r = await app.client.talkAsk(prospect);
  app.setSummary(r.summary);
  if (r.refused !== undefined) return r.refused;
  if (app.summary !== null) void autosave(app.summary);
  if (r.who !== undefined) app.go(`#/talk/${encodeURIComponent(r.who)}`);
  return null;
};

export function portrait(who: string, name: string): HTMLElement {
  const parts = name.trim().split(/\s+/);
  const initials = (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)?.[0] ?? '' : '');
  return h('span', { class: 'talk-portrait', 'aria-hidden': 'true' },
    who.startsWith('gm:') ? logoMark(who.slice(3), 'm') ?? initials : initials);
}

/** One of the GM's men: his photo, else his initials. */
export function manFace(team: string, p: Face, className = 'talk-portrait'): HTMLElement {
  const el = playerThumbnail(team, p.nhlId, className);
  if (p.nhlId === undefined) el.replaceChildren(p.name.split(' ').map((x) => x[0]).slice(0, 2).join(''));
  return el;
}
const TONE = { good: ['+', 'Good'], bad: ['–', 'Bad'], even: ['·', ''] } as const;
/** Something learned about a man: the mark, the words, who said it and when. */
export function knownItem(k: KnownRow, small = false): HTMLElement {
  const [mark, word] = TONE[k.tone];
  return h(small ? 'span' : 'li', { class: `kn kn-${k.tone}` }, h('i', { role: word === '' ? null : 'img', 'aria-label': word === '' ? null : word, 'aria-hidden': word === '' ? 'true' : null }, mark), h('b', null, k.label), small ? null : h('span', null, `${k.by}, ${k.date}`));
}
const STATE = { open: ['', 'Still open'], kept: ['✓', 'Kept'], broke: ['✕', 'Broken'], off: ['–', 'Off'] } as const;
/** The mark of a promise: kept, broken, off; an open one says how it is going. */
export function promiseMark(p: PromiseRow): HTMLElement {
  const [mark, word] = STATE[p.state], going = p.state !== 'open' || p.going === undefined || p.going === 'even' ? '' : p.going === 'good' ? ', on track' : ', not on track';
  return h('i', { class: 'pr-mark', role: 'img', 'aria-label': word + going, title: word + going }, mark);
}
export const promiseClass = (p: PromiseRow): string => `pr-${p.state}${p.state === 'open' && p.going !== undefined ? ` pr-go-${p.going}` : ''}`;
function promiseItem(p: PromiseRow): HTMLElement {
  return h('li', { class: `kn ${promiseClass(p)}` }, promiseMark(p), h('b', null, p.label), h('span', null, p.state === 'open' && p.note !== undefined ? p.note : p.date, p.left === undefined ? null : `, ${p.left} GP left`));
}

const msgKey = (l: { id: number; ai: { k: string } | null }): string => `msg|${l.id}|${l.ai?.k ?? ''}`;
/** Whether a line is drawn with the writing mark: the AI has not written it, it is not the GM's own, and the AI may still answer for it. */
export const writing = (l: { id: number; ai: { k: string } | null; mine?: boolean }): boolean => l.ai !== null && l.mine !== true && isWriting(msgKey(l));
/** What a line shows: the writing mark while the AI writes it, else its words. */
export const wordsOf = (l: { id: number; text: string; ai: { k: string } | null; mine?: boolean }): Node | string => (writing(l) ? waitMark() : l.text);

/** The lines the AI may still be asked for, newest first, up to three at a time; a line shows the writing mark until its words come, and its built-in words if they do not (or 15 seconds pass). */
export async function askLines<L extends { id: number; text: string; ai: TalkLine['ai']; mine?: boolean }>(app: App, root: HTMLElement, lines: L[], put?: (el: Element, text: string, line: L) => void): Promise<void> {
  const want = lines.filter((l) => l.ai !== null && l.mine !== true).reverse();
  if (want.length === 0) return;
  /** Sets words where a line stands: its own words in its text; with `onlyMark`, only where the mark still is. */
  const show = (l: L, text: string, onlyMark: boolean): void => {
    for (const el of root.querySelectorAll(`[data-msg="${l.id}"] .tl-text`)) if (!onlyMark || hasMark(el)) el.textContent = text;
    for (const el of root.querySelectorAll(`[data-msg="${l.id}"] .voice-text`)) {
      if (onlyMark && !hasMark(el)) continue;
      if (put === undefined) el.textContent = text; else put(el, text, l);
    }
  };
  const settle = (l: L): void => { show(l, l.text, true); };
  // The 15 seconds run from the drawing: the clock of each marked line starts before anything is awaited.
  for (const l of want) if (isWriting(msgKey(l))) startClock(msgKey(l), () => { settle(l); });
  /** Nothing more is asked: every line still on a mark says its built-in words at once. */
  const giveUp = (): void => { for (const l of want) { if (!flying.has(msgKey(l))) stopClock(msgKey(l)); settle(l); } };
  const sample = isRefused() ? null : await sampleOf();
  if (sample === null) { giveUp(); return; }
  const queue = want.filter((l) => !timedOut.has(msgKey(l)) && !failed.has(msgKey(l)));
  const ask = async (l: L): Promise<void> => {
    const ai = l.ai;
    if (ai === null) return;
    const key = msgKey(l);
    if (flying.has(key) || failed.has(key) || timedOut.has(key)) return;
    flying.add(key);
    try {
      const got = await askScout(sample, ai.prompt);
      if (got === null) { failed.add(key); settle(l); return; }
      if ('refused' in got) { setRefused(); giveUp(); return; }
      const kept = await app.client.talkAi(l.id, ai.k, got.text);
      if (!kept.kept) { failed.add(key); settle(l); return; }
      if (app.summary !== null) void autosave(app.summary);
      // Too late: the words on screen stay as they are (the worker has the answer for the next time).
      if (timedOut.has(key) || isRefused()) return;
      l.text = got.text;
      l.ai = null;
      show(l, got.text, false);
    } catch { failed.add(key); settle(l); /* his own words stay */ } finally { stopClock(key); flying.delete(key); }
  };
  const turn = async (): Promise<void> => {
    for (let l = queue.shift(); l !== undefined; l = queue.shift()) {
      if (isRefused()) return;
      await ask(l);
    }
  };
  await Promise.all([turn(), turn(), turn()]);
  // A refusal ends the asking: the lines that were not asked say their built-in words.
  for (const l of want) { if (l.ai !== null && !flying.has(msgKey(l))) { stopClock(msgKey(l)); settle(l); } }
}

/** One conversation, drawn in `root`. */
export async function threadPage(app: App, root: HTMLElement, who: string, refreshList: () => void, offering = false): Promise<void> {
  // His way back, as the page was asked for (the draw that follows moves on): the page he opened the thread from, else the list.
  const back = app.back ?? { hash: '#/inbox', label: 'Inbox' };
  let v = await app.client.get({ kind: 'talkThread', who });
  const player = who.startsWith('player:');
  const profile = player && v.lines.some(l => l.prospect?.player) ? playerHref(who.slice('player:'.length)) : null;
  const link = who.startsWith('coach:') ? '#/lines' : profile ?? (who.startsWith('gm:') ? '#/trades/' + encodeURIComponent(who.slice(3)) : null);
  const body = h('div', { class: 'thread' });
  const team = app.summary?.userClub ?? '', rows = h('div', { class: 'tl-say' }), end = h('div', { class: 'talk-end' }), side = h('aside', { class: 'talk-side', 'aria-label': 'What we know' });
  root.append(h('div', { class: 'talk-head' },
    h('p', { class: 'back' }, h('a', { href: back.hash }, '‹ ', back.label)),
    h('div', { class: 'thread-head' }, v.man === undefined ? portrait(who, v.name) : manFace(team, v.man.face),
      h('div', null, h('h1', null, link ? h('a', { href: link }, v.name) : v.name),
        v.job === '' ? null : h('div', { class: 'thread-job' }, v.job)))),
    h('div', { class: 'talk-main' }, h('div', { class: 'talk-col', 'data-open-at-end': true }, body, rows, end), side));

  const toEnd = (): void => { try { end.scrollIntoView({ block: 'end' }); } catch { /* no layout */ } };
  /** The offers this page has learned are gone (their man has moved on): their cards read lapsed whatever the worker still lists. */
  const gone = new Set<number>();
  /** The rule's words a refused Accept came back with, kept beside the card. */
  const said = new Map<number, string>();
  let busy = false;
  /** One card of a GM's line: an open offer has Accept, Decline and Work on it; packages and a counter have Load; the others stand as said. */
  const cardOf = (l: TalkLine, c: CardView): HTMLElement => {
    const offer = l.kind === 'offer' && c.offer !== undefined;
    const user = offer ? c.deal.to : c.deal.from;
    const status = h('span', { class: 'tl-status muted', role: 'status' }, offer ? said.get(c.offer!) ?? '' : '');
    const reply = async (accept: boolean): Promise<void> => {
      if (busy || c.offer === undefined) return;
      busy = true;
      draw();
      try {
        const r = await app.client.answerOffer(c.offer, accept);
        app.setSummary(r.summary);
        if (app.summary !== null) void autosave(app.summary);
        if (r.refused !== undefined) { if (isGone(r.refused)) gone.add(c.offer); said.set(c.offer, r.refused); busy = false; draw(); return; }
      } catch (e) { app.status(`Not done: ${(e as Error).message}`); }
      busy = false;
      v = await app.client.get({ kind: 'talkThread', who });
      draw();
      refreshList();
      toEnd();
      void askLines(app, root, v.lines);
    };
    const look = (id: string): void => {
      if (busy) return;
      busy = true;
      draw();
      void sendLook(app, id).then(async () => { busy = false; v = await app.client.get({ kind: 'talkThread', who }); draw(); refreshList(); });
    };
    const again = (): void => { app.go(`#/trades/${encodeURIComponent(carryDeal({ ...c, ...c.again! }, user))}`); };
    const load = (): void => { app.go(`#/trades/${encodeURIComponent(carryDeal(c, user))}`); };
    const state = offer && c.state === 'open' && gone.has(c.offer!) ? 'lapsed' : c.state;
    const loadable = l.kind === 'packages' || (l.kind === 'answer' && l.yes === false);
    return tradeCard(c, offer
      ? { accept: () => { void reply(true); }, decline: () => { void reply(false); }, work: () => { app.go(`#/trades/offer/${c.offer}`); }, again, look }
      : loadable ? { load } : {}, { state, busy, status: offer && (state === 'open' || said.has(c.offer!)) ? status : null });
  };
  /** What he can say: a row each. Choosing a player puts their faces in the rows' place. */
  let picking = false, saying = false, note = '';
  const sayIt = (key: string): Promise<void> => send(async () => { const x = await app.client.talkSay(who, key); app.setSummary(x.summary); return x.refused; });
  const send = async (ask: () => Promise<string | undefined>): Promise<void> => {
    if (saying) return;
    saying = true;
    for (const b of rows.querySelectorAll('button')) b.disabled = true;
    try {
      const refused = await ask();
      note = refused ?? '';
      if (refused === undefined) { offering = false; if (app.summary !== null) void autosave(app.summary); }
      v = await app.client.get({ kind: 'talkThread', who });
      const read = await app.client.talkRead(who);
      app.setSummary(read.summary);
      if (refused === undefined) app.onTalkRead?.(who);
      if (app.summary !== null) void autosave(app.summary);
    } catch (e) { app.status(e instanceof Error ? e.message : 'Not sent'); }
    saying = false;
    picking = false;
    if (!body.isConnected) return;
    draw();
    refreshList();
    toEnd();
    rows.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    void askLines(app, root, v.lines);
  };
  const first = (): void => { rows.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); };
  const never = (go: () => void): HTMLElement => h('button', { type: 'button', class: 'say-row say-back', onclick: () => { note = ''; go(); drawRows(); first(); } }, 'Never mind');
  const drawRows = (): void => {
    const deal = v.deal;
    if (offering && deal !== undefined && deal.canOffer) {
      rows.replaceChildren(dealForm(deal, note, (t, clause) => { void send(async () => { const x = await app.client.offerResign(who.slice(7), t, clause); app.setSummary(x.summary); return x.refused; }); }), never(() => { offering = false; }));
      return;
    }
    if (picking && v.pieces !== undefined) {
      rows.replaceChildren(h('div', { class: 'say-men say-pieces' }, ...v.pieces.map((p) => h('button', { type: 'button', 'data-key': p.key, onclick: () => { void sayIt(p.key); } }, h('span', null, p.text)))), never(() => { picking = false; }));
      return;
    }
    if (picking && v.men !== undefined) {
      rows.replaceChildren(h('div', { class: 'say-men' }, ...v.men.map((m) => h('button', { type: 'button', 'data-key': `man:${m.id}`, onclick: () => { void sayIt(`man:${m.id}`); } }, manFace(team, m, 'in-face'), h('span', null, m.name)))),
        never(() => { picking = false; }));
      return;
    }
    rows.replaceChildren(...(note === '' ? [] : [h('p', { class: 'say-note', role: 'status' }, note)]), ...(v.say ?? []).map((s) => h('button', {
      type: 'button', class: `say-row${s.promise ? ' say-word' : ''}`, 'data-key': s.key, 'aria-description': s.promise ? 'A promise' : null,
      onclick: () => { if (s.pick || s.offer) { if (s.offer) offering = true; else picking = true; drawRows(); toEnd(); first(); } else void sayIt(s.key); },
    }, s.text)));
  };
  const drawSide = (): void => {
    const m = v.man, d = v.deal, any = d !== undefined || (m !== undefined && (m.known.length > 0 || m.promises.length > 0));
    side.hidden = !any;
    side.replaceChildren(...(!any ? [] : [
      d === undefined ? null : h('section', { class: 'td-deal' }, h('h2', null, 'Next deal'), h('dl', null,
        h('div', null, h('dt', null, 'Now'), h('dd', null, d.now === null ? '—' : capM(d.now), ' ', endBadge(d.status))),
        h('div', null, h('dt', null, 'Asks'), h('dd', null, termsText(d.counter ?? d.ask), d.counterClause === null ? null : ' ', offeredBadge(d.counterClause))),
        d.thinking === null ? null : h('div', null, h('dt', null, 'Thinking'), h('dd', null, termsText(d.thinking), d.thinking.clause === null ? null : ' ', offeredBadge(d.thinking.clause))),
        h('div', null, h('dt', null, 'Your room'), h('dd', null, capM(d.room))))),
      m === undefined || m.known.length === 0 ? null : h('section', null, h('h2', null, 'What we know'), h('ul', null, ...m.known.map((k) => knownItem(k)))),
      m === undefined || m.promises.length === 0 ? null : h('section', null, h('h2', null, 'Promises'), h('ul', null, ...m.promises.map(promiseItem))),
    ].filter((x): x is HTMLElement => x !== null)));
  };
  const draw = (): void => {
    drawRows();
    drawSide();
    // Each thread is drawn oldest first. Keep the last row for this prospect, including our own replies.
    const latest = new Map<string, HTMLElement>();
    let day = '', about = '';
    body.replaceChildren(...v.lines.map((l) => {
      const showDay = !!l.date && day !== l.date;
      if (l.date) day = l.date;
      const status = h('span', { class: 'tl-status muted', role: 'status' });
      // A GM's line carries its own buttons on its cards; a scout's letter has its choices.
      const choices = l.kind !== undefined || l.picked !== null || l.choices.length === 0 ? null : h('div', { class: 'tl-choices' },
        ...l.choices.map((c) => h('button', {
          type: 'button', class: 'tb', 'data-key': c.key,
          onclick: (e: Event) => {
            const b = e.currentTarget as HTMLButtonElement;
            b.disabled = true;
            void answer(l, c.key, status).finally(() => { b.disabled = false; });
          },
        }, c.label)), status);
      const id = l.prospect?.id;
      // In a talk that goes back and forth the man is named once, where he comes up.
      const same = l.back === true && about === (id ?? ''), earlier = id && l.back !== true ? latest.get(id) : undefined;
      about = id ?? '';
      if (earlier) earlier.tabIndex = -1;
      const row = h('div', { class: `tl ${l.mine ? 'tl-me' : 'tl-them'}`, 'data-msg': l.id },
        h('span', { class: showDay ? 'tl-date' : 'tl-date repeated' }, l.date),
        h('div', { class: 'tl-said' },
          l.yes === undefined ? null : h('span', { class: `tr-mark ${l.yes ? 'yes' : 'no'}`, role: 'img', 'aria-label': l.yes ? 'Yes' : 'No' }, l.yes ? '\u2713' : '\u2715'),
          h('div', { class: 'tl-text' }, wordsOf(l))),
        player || l.prospect === null || same ? null : h('div', { class: 'tl-meta' },
          l.prospect.id === null ? h('span', { class: 'tl-man' }, l.prospect.name) : h('a', { class: 'plink tl-man', href: l.prospect.player ? playerHref(l.prospect.id) : href(l.prospect.id) }, l.prospect.name),
          earlier ? h('button', {
            type: 'button', class: 'tl-earlier', 'aria-label': `Earlier message about ${l.prospect.name}`,
            onclick: () => {
              earlier.focus({ preventScroll: true });
              earlier.scrollIntoView?.({ block: 'center' });
            },
          }, 'Earlier message') : null),
        l.word === undefined ? null : h('div', { class: `tl-word ${promiseClass(l.word)}` }, promiseMark(l.word), h('span', null, l.word.label), l.word.state === 'open' && l.word.note !== undefined ? h('small', null, l.word.note) : null),
        l.cards === undefined || l.cards.length === 0 ? null : h('div', { class: 'tl-cards' }, ...l.cards.map((c) => cardOf(l, c))),
        l.men === undefined || l.men.length === 0 ? null : h('ul', { class: 'tl-men' }, ...l.men.map((m) => h('li', null, h('b', null, m.name), h('span', { class: 'badge' }, m.wants)))),
        choices);
      if (id) latest.set(id, row);
      return row;
    }));
    if (!player) return;
    const requests: HTMLButtonElement[] = [];
    const followUp = (action: string, label: string, send: () => Promise<Summary>, destination: (s: Summary) => string) => {
      const ask = h('button', { type: 'button', class: 'tb', 'data-act': action, onclick: async () => {
        if (ask.disabled || !ask.isConnected) return;
        for (const button of requests) button.disabled = true;
        const before = app.summary;
        try {
          const summary = await send();
          // Save a successful request even if the GM left the thread, unless
          // another game or a newer reply has already replaced the summary.
          if (!ask.isConnected && app.summary !== before) return;
          app.setSummary(summary);
          void autosave(summary);
          if (ask.isConnected) app.go(destination(summary));
        } catch (e) {
          if (ask.isConnected) { app.status(e instanceof Error ? e.message : 'Not sent'); app.refresh(); }
        }
      } }, label);
      requests.push(ask);
    };
    const { coachOffer, filmOffer } = v;
    const id = who.slice(7);
    if (coachOffer) followUp('ask-coach', coachOffer.label, () => app.client.askCoach(id, coachOffer.key),
      summary => '#/talk/' + encodeURIComponent('coach:' + summary.userClub));
    if (filmOffer) followUp('ask-film', filmOffer.label, () => app.client.askFilm(id, filmOffer.key),
      () => playerTalkHref(filmOffer.veteran));
    for (const option of v.filmOptions ?? []) {
      followUp('review-film', option.label, () => app.client.reviewFilm(id, option.key),
        () => playerTalkHref(option.destination));
    }
    if (requests.length) body.append(h('div', { class: 'tl-choices' }, ...requests));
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
      refreshList();
      toEnd();
      void askLines(app, root, v.lines);
    } catch { status.textContent = 'Not done'; }
  };

  draw();
  // Opening a thread reads it.
  try {
    const r = await app.client.talkRead(who);
    app.setSummary(r.summary);
    if (r.refused === undefined) app.onTalkRead?.(who);
    if (app.summary !== null) void autosave(app.summary);
  } catch { /* it stays unread */ }
  void askLines(app, root, v.lines);
}
