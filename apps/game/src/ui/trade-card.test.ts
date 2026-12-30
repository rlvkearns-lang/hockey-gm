import { expect, it, vi } from 'vitest';
import { pickTeam, tradeCard } from './trade-card';

it('opens the original roster only on ordinary pointer or keyboard activation of a pick', () => {
  const open = vi.fn();
  const team = pickTeam('VAN', open);
  const activate = (init: MouseEventInit) => team.dispatchEvent(new MouseEvent('click', {
    bubbles: true, cancelable: true, detail: 1, ...init,
  }));
  for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
    activate(modifier);
  }
  expect(open).not.toHaveBeenCalled();
  activate({ button: 0 });
  // A button activated via Enter or Space emits a click without a pointer count.
  activate({ detail: 0 });
  expect(open.mock.calls).toEqual([['VAN'], ['VAN']]);
});

it('shows the same salary terms on GM replies and Find without changing the names on file', () => {
  const card = {
    deal: { from: 'SJS', to: 'ANA', gives: [], gets: [{ kind: 'player' as const, id: '8478366', keep: 0.25 as const }] },
    gives: [], gets: ['Frank Vatrano'], state: null,
  };
  for (const compare of [true, false]) {
    const ui = tradeCard(card, {}, { compare });
    expect(ui.textContent).toContain('Future considerations');
    expect(ui.textContent?.match(/25% retained/g)).toHaveLength(1);
    expect(ui.querySelector('a')?.getAttribute('href')).toBe('#/player/8478366');
  }
  expect(card.gets).toEqual(['Frank Vatrano']);
});
