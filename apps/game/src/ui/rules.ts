/** The league rules he can set: a row each, its choices side by side (Settings, and New game before the first puck). */
import type { LeagueRules } from '@hockey/league';
import { h } from './dom';

type Key = keyof LeagueRules;
type Row = { key: Key; label: string; choices: [value: string, label: string][]; /** When a change is first felt, where it is not at once. */ from?: string };
export const RULE_ROWS: readonly Row[] = [
  { key: 'injuries', label: 'Injuries', choices: [['off', 'Off'], ['rare', 'Fewer'], ['normal', 'Normal'], ['often', 'More']] },
  { key: 'ending', label: 'Career-ending injuries', choices: [['off', 'Off'], ['rare', 'Fewer'], ['normal', 'Normal'], ['often', 'More']] },
  { key: 'draft', label: 'Draft classes', choices: [['weak', 'Weak'], ['normal', 'Normal'], ['strong', 'Strong'], ['mixed', 'Surprise me']], from: 'From the next class' },
  { key: 'growth', label: 'Young players improve', choices: [['slow', 'Slower'], ['normal', 'Normal'], ['fast', 'Faster']] },
  { key: 'aging', label: 'Older players decline', choices: [['gentle', 'Slower'], ['normal', 'Normal'], ['harsh', 'Faster']] },
  { key: 'trades', label: 'Trades between other teams', choices: [['quiet', 'Fewer'], ['normal', 'Normal'], ['busy', 'More']] },
  { key: 'cap', label: 'Salary cap', choices: [['flat', 'Flat'], ['normal', 'Normal'], ['fast', 'Rises fast']], from: 'From next summer' },
];

/** `now`: what each stands at; `set` gets the one that changed. `started`: a game is under way, so a rule that waits says from when. */
export function ruleRows(now: LeagueRules, set: (change: LeagueRules) => void, started = false): HTMLElement {
  const at = { ...now } as Record<string, string>;
  let mute: () => void = () => {};
  const rows = RULE_ROWS.map((row) => {
    const buttons = row.choices.map(([value, label]) => h('button', {
      type: 'button', 'data-value': value, 'aria-pressed': String((at[row.key] ?? 'normal') === value),
      onclick: () => {
        if (at[row.key] === value) return;
        at[row.key] = value;
        for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.value === value));
        mute();
        set({ [row.key]: value } as LeagueRules);
      },
    }, label));
    const el = h('div', { class: 'rule', 'data-rule': row.key },
      h('span', { class: 'rule-label', id: `rule-${row.key}` }, row.label, started && row.from ? h('small', null, row.from) : null),
      h('div', { class: 'seg', role: 'group', 'aria-labelledby': `rule-${row.key}` }, ...buttons));
    // With no injuries at all, how many end a career has nothing to act on.
    if (row.key === 'ending') mute = () => { el.classList.toggle('mute', at.injuries === 'off'); for (const b of buttons) b.disabled = at.injuries === 'off'; };
    return el;
  });
  mute();
  return h('div', { class: 'rules' }, ...rows);
}
