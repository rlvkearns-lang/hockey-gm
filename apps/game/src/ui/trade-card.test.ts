import { expect, it, vi } from 'vitest';
import { pickTeam } from './trade-card';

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
