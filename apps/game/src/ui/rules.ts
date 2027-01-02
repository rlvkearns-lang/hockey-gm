/** The league rules he can set: a row each, its choices side by side (Settings, and New game before the first puck). */
import { DIALS, type DialKey, type LeagueRules } from '@hockey/league';
import { h } from './dom';

type Key = keyof LeagueRules;
type Row = { key: Key; label: string; /** None: it is set on a slider. */ choices: [value: string, label: string][]; /** When a change is first felt, where it is not at once. */ from?: string };
export const RULE_ROWS: readonly Row[] = [
  { key: 'injuries', label: 'Injuries', choices: [] },
  { key: 'ending', label: 'Career-ending injuries', choices: [] },
  { key: 'draft', label: 'Draft classes', choices: [['weak', 'Weak'], ['normal', 'Normal'], ['strong', 'Strong'], ['mixed', 'Surprise me']], from: 'From the next class' },
  { key: 'growth', label: 'Young players improve', choices: [['slow', 'Slower'], ['normal', 'Normal'], ['fast', 'Faster']] },
  { key: 'aging', label: 'Older players decline', choices: [['gentle', 'Slower'], ['normal', 'Normal'], ['harsh', 'Faster']] },
  { key: 'trades', label: 'Trades between other teams', choices: [['quiet', 'Fewer'], ['normal', 'Normal'], ['busy', 'More']] },
  { key: 'cap', label: 'Salary cap', choices: [['flat', 'Flat'], ['normal', 'Normal'], ['fast', 'Rises fast']], from: 'From next summer' },
];

const level = (n: number): string => (n === 0 ? 'Off' : n === 100 ? 'Normal' : `${n}%`);

/** `now`: what each stands at; `set` gets the one that changed. `started`: a game is under way, so a rule that waits says from when. */
export function ruleRows(now: LeagueRules, set: (change: LeagueRules) => void, started = false): HTMLElement {
  const at = { ...now } as Record<string, string | number>;
  let mute: () => void = () => {};
  const label = (row: Row): HTMLElement => h('span', { class: 'rule-label', id: `rule-${row.key}` }, row.label, started && row.from ? h('small', null, row.from) : null);
  const slider = (row: Row): HTMLElement => {
    const max = DIALS[row.key as DialKey], value = (): number => Number(at[row.key] ?? 100);
    const out = h('output', { class: 'num' });
    const range = h('input', { type: 'range', min: '0', max: String(max), step: '10', value: String(value()), 'aria-labelledby': `rule-${row.key}`,
      oninput: () => { at[row.key] = Number(range.value); show(); mute(); },
      onchange: () => set({ [row.key]: Number(range.value) } as LeagueRules),
    }) as HTMLInputElement;
    const show = (): void => { out.textContent = level(value()); range.setAttribute('aria-valuetext', level(value())); };
    show();
    const el = h('div', { class: 'rule', 'data-rule': row.key }, label(row),
      // The mark under the track is where normal sits.
      h('div', { class: 'rule-dial', style: `--normal:${100 / max}` }, range, out));
    // With no injuries at all, how many end a career has nothing to act on.
    if (row.key === 'ending') mute = () => { range.disabled = at.injuries === 0; el.classList.toggle('mute', range.disabled); };
    return el;
  };
  const rows = RULE_ROWS.map((row) => {
    if (row.choices.length === 0) return slider(row);
    const buttons = row.choices.map(([value, text]) => h('button', {
      type: 'button', 'data-value': value, 'aria-pressed': String((at[row.key] ?? 'normal') === value),
      onclick: () => {
        if (at[row.key] === value) return;
        at[row.key] = value;
        for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.value === value));
        set({ [row.key]: value } as LeagueRules);
      },
    }, text));
    return h('div', { class: 'rule', 'data-rule': row.key }, label(row),
      h('div', { class: 'seg', role: 'group', 'aria-labelledby': `rule-${row.key}` }, ...buttons));
  });
  mute();
  return h('div', { class: 'rules' }, ...rows);
}
