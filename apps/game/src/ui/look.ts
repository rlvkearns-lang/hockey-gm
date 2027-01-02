/** A prospect in a deal, one row wherever a deal is drawn: the stars our staff gives him ("?" while nobody has seen him) and the button that sends a scout, or the day the scout is back. */
import type { KidMark, LookView } from '../protocol';
import type { App } from './app';
import { h, stars } from './dom';
import { icon } from './icons';
import { prospectHref } from './prospects';
import { autosave } from '../store';

const last = (name: string): string => name.slice(name.indexOf(' ') + 1);

export const kidStars = (k: KidMark): HTMLElement => (k.stars === null ? h('span', { class: 'lk-q', role: 'img', 'aria-label': 'Not scouted', title: 'Not scouted' }, '?') : stars(k.stars, { cls: `pot pot-${k.sure ?? 'medium'}` }));

/** The button, or the day he is back in the same place and size, so nothing moves when a scout leaves. */
export function lookButton(id: string, name: string, look: LookView, send: (id: string) => void, busy = false): HTMLElement {
  const word = look.state === 'can' ? `Scout ${last(name)}` : look.state === 'out' ? `Scout back ${look.back ?? 'today'}` : look.back === undefined ? 'Scouts busy today' : `Scouts out till ${look.back}`;
  return h('button', { type: 'button', class: `lk-btn${look.state === 'can' ? '' : ' away'}`, 'data-act': 'look', 'data-id': id, disabled: busy || look.state !== 'can', onclick: () => send(id) }, icon('prospects'), word);
}

/** `named`: his name leads the row (a card where he is one of several pieces); without it the row belongs to the piece above it. */
export function kidRow(k: KidMark, send: (id: string) => void, opts: { named?: boolean; busy?: boolean } = {}): HTMLElement {
  return h('div', { class: 'lk', 'data-kid': k.id },
    opts.named ? h('a', { class: 'plink lk-name', href: prospectHref(k.id) }, k.name) : null, kidStars(k),
    k.look === null ? null : lookButton(k.id, k.name, k.look, send, opts.busy));
}

/** Sends the scout and keeps the game; the caller draws its page again. */
export async function sendLook(app: App, id: string): Promise<void> {
  try {
    const r = await app.client.look(id);
    app.setSummary(r.summary);
    void autosave(r.summary);
    if (r.refused !== undefined) app.status(r.refused);
  } catch (e) { app.status(`Not done: ${(e as Error).message}`); }
}
