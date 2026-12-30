import type { DraftBoardView, ProspectPanelView, ProspectRow } from '../protocol';
import { currentClock } from '../draft-clock';
import { autosave } from '../store';
import type { App } from './app';
import { h } from './dom';
import { waitMark } from './voice-wait';

// The live board ends meetings even with a manual first pick. While the
// worker records that transition, also guard already-open panels.
let liveYear: number | undefined;
export function clearInterviews(): void { liveYear = undefined; }
export function closeInterviews(year: number): void { liveYear = year; }
const beforeFirstClock = (year: number): boolean => liveYear !== year && currentClock()?.year !== year;
export function canInterview(v: ProspectPanelView): boolean {
  return !!v.interview && v.interviewYear !== undefined && !v.real && v.row.club === null && v.interviewStage !== 'live'
    && (v.interviewStage !== 'ready' || beforeFirstClock(v.interviewYear));
}
export function canMeetClass(board: DraftBoardView): boolean {
  const day = board.day;
  return (!day || (!day.interviewsClosed && !day.done && day.at === 0 && (!day.onClock || beforeFirstClock(board.year))))
    && board.rows.some(r => !r.real && r.club === null);
}
export const interviewLink = () => h('a', { class: 'btn pre-draft-link', href: '#/draft/interviews' }, 'Draft interviews');

export type InterviewOptions = {
  onInterview?: (key: string, check?: boolean) => Promise<ProspectPanelView>;
  onChecked?: (who: string) => void;
  reloadInterview?: () => Promise<ProspectPanelView>;
};

export function interviewActions(app: App, id: string, mark?: (row: ProspectRow) => void): InterviewOptions {
  return {
    onInterview: async (key, check) => {
      const fresh = await app.client.interview(id, key, check);
      if (app.summary !== null) void autosave(app.summary);
      mark?.(fresh.row);
      return fresh;
    },
    onChecked: who => app.go('#/talk/' + encodeURIComponent(who)),
    reloadInterview: async () => {
      const fresh = await app.client.get({ kind: 'prospectPanel', id });
      mark?.(fresh.row);
      return fresh;
    },
  };
}

type Turns = NonNullable<ProspectPanelView['interview']>['turns'];

function transcript(name: string, turns: Turns): HTMLElement[] {
  const lines = (t: Turns[number]) => [
    h('p', null, h('b', null, 'You · ', h('time', { datetime: t.date }, t.date)), t.question),
    h('p', null, h('b', null, name), t.reply),
  ];
  const recent = turns.at(-1);
  if (!recent) return [];
  const earlier = turns.slice(0, -1);
  const out: HTMLElement[] = [];
  if (earlier.length) out.push(h('details', null, h('summary', null, 'Earlier questions · ' + earlier.length),
    ...earlier.flatMap(lines)));
  out.push(h('div', { class: 'interview-reply', tabindex: '-1' }, ...lines(recent)));
  return out;
}

/** Read the exact same dated notes after the player leaves junior hockey. */
export function interviewNotes(name: string, turns: Turns): HTMLElement {
  return h('section', { class: 'draft-interview', 'aria-label': 'Interview with ' + name }, ...transcript(name, turns));
}

export function draftInterview(v: ProspectPanelView, opts: InterviewOptions): HTMLElement {
  const root = interviewNotes(v.row.name, v.interview!.turns);
  let busy = false;
  function show(fresh: ProspectPanelView): void {
    // Save and the trip menu redraw from this panel too. Keep their references
    // current without touching the pending scout voice or any unrelated tab.
    v.interview = fresh.interview;
    v.interviewStage = fresh.interviewStage;
    v.interviewYear = fresh.interviewYear;
    v.row.interviewed = fresh.row.interviewed;
    v.row.sent = fresh.row.sent;
    v.row.sentFor = fresh.row.sentFor;
    v.canSend = fresh.canSend;
    root.replaceChildren(...transcript(v.row.name, fresh.interview?.turns ?? []));
    actions();
  }
  async function send(key: string, scout?: string): Promise<void> {
    if (busy || !opts.onInterview || !canInterview(v)) return;
    busy = true;
    root.querySelector('[role=status]')?.remove();
    root.setAttribute('aria-busy', 'true');
    root.prepend(waitMark());
    for (const b of root.querySelectorAll('button')) b.disabled = true;
    try {
      const fresh = await opts.onInterview(key, scout !== undefined);
      show(fresh);
      if (scout !== undefined) {
        if (root.isConnected && fresh.interview?.check?.key !== key) opts.onChecked?.(scout);
      } else root.querySelector<HTMLElement>('.interview-reply')?.focus();
    } catch (e) {
      // A trip may already be underway or a pick may have closed questions.
      // Refresh without repeating the command or navigating to a stale thread.
      const fresh = await opts.reloadInterview?.().catch(() => undefined);
      show(fresh ?? v);
      root.prepend(h('span', { class: 'muted', role: 'status' }, e instanceof Error ? e.message : 'Not changed'));
    } finally {
      busy = false;
      root.removeAttribute('aria-busy');
    }
  }
  function actions(): void {
    const chat = v.interview;
    if (!chat || !canInterview(v)) return;
    for (const choice of chat.choices) {
      root.append(h('button', { type: 'button', 'data-act': 'question', disabled: !opts.onInterview,
        onclick: () => { void send(choice.key); } }, choice.question));
    }
    const check = chat.check;
    if (check && opts.onInterview) root.append(h('button', { type: 'button', 'data-act': 'check-interview',
      onclick: () => { void send(check.key, check.who); } }, check.label));
  }
  actions();
  return root;
}
