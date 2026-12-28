/**
 * Tactics (#/tactics): the choices the stats sim reads, each with a short marker row of what it moves (built from the
 * sim's tested claims). Choices it does not read, and shift length, are not drawn. A change is sent at once and counts
 * from the next game.
 */
import type { SimTeam } from '@hockey/sim';
import type { TacticChoice, TacticsView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h, teamTabs } from './dom';

import { logoMark } from './logos';

type Tactics = SimTeam['tactics'];

export async function tacticsPage(app: App, root: HTMLElement): Promise<void> {
  let v: TacticsView = await app.client.get({ kind: 'tactics' });
  const body = h('div', { class: 'tactics' });
  const alert = h('div', { class: 'alert', role: 'alert', hidden: true });
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Tactics'),
    teamTabs('tactics'), app.statusEl, logoMark(v.club, 'm')), alert, body);

  const current = (): Tactics => v.own ?? v.defaults;
  const valueOf = (c: TacticChoice): string => (current() as unknown as Record<string, string | undefined>)[c.key] ?? c.default;

  async function send(t: Tactics | null, done: string): Promise<void> {
    try {
      const s = await app.client.setClub(v.club, { tactics: t });
      app.setSummary(s);
      void autosave(s);
      alert.hidden = true;
      app.status(done);
    } catch (e) {
      alert.hidden = false;
      alert.replaceChildren(h('b', null, 'Not saved: '), (e as Error).message);
    }
    v = await app.client.get({ kind: 'tactics' });
    draw();
  }

  function choice(c: TacticChoice): HTMLElement {
    const now = valueOf(c);
    return h('fieldset', { class: 'panel tactic', 'data-tactic': c.key },
      h('legend', null, c.label),
      h('div', { class: 'tactic-options' }, ...c.options.map((o) => {
        const input = h('input', { type: 'radio', name: `t-${c.key}`, value: o.value, checked: o.value === now });
        input.addEventListener('change', () => {
          if (!input.checked) return;
          void send({ ...current(), [c.key]: o.value } as Tactics, `${c.label}: ${o.label}. Counts from the next game.`);
        });
        return h('label', { class: `choice${o.value === now ? ' on' : ''}` }, input,
          h('span', null, h('b', null, o.label), o.value === c.default ? h('span', { class: 'muted' }, ' (default)') : null,
            o.marks === '' ? null : h('span', { class: 'effect' }, o.marks.replace(/ (?=[↑↓])/g, '\u00a0'))));
      })));
  }

  function draw(): void {
    const a = document.activeElement as HTMLInputElement | null;
    const key = a !== null && body.contains(a) ? (a.id ? `#${a.id}` : a.name ? `input[name="${a.name}"][value="${a.value}"]` : null) : null;
    body.replaceChildren(
      h('div', { class: 'tactic-control' },
        h('strong', null, v.own === null ? 'Coach’s tactics' : 'Your tactics'),
        h('span', { class: 'muted' }, 'From next game'),
        h('button', { type: 'button', id: 'coach-tactics', disabled: v.own === null,
          onclick: () => { void send(null, "Back to the coach's tactics."); } }, 'Reset to coach')),
      h('div', { class: 'tactics-grid' }, ...v.choices.map(choice)));
    if (key !== null) (body.querySelector(key) as HTMLElement | null)?.focus();
  }
  draw();
}
