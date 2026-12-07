/** The autosave row on New game: a save the page cannot open is an old save with Delete, never a Continue button. */
import { describe, expect, it } from 'vitest';
import { saveVersion } from '../store';
import type { App } from './app';
import { savedGameRow } from './new-game';

const meta = { savedAt: '2026-12-01T00:00:00Z', club: 'VAN', date: '2026-10-10', season: '2026-27' };
const app = {} as App;

describe('the autosave row', () => {
  it('reads the version a save declares', () => {
    expect(saveVersion('{"version":3,"clubs":[]}')).toBe(3);
    expect(saveVersion('{"clubs":[],"version": 1}')).toBe(1);
    expect(saveVersion('nonsense')).toBeNull();
  });
  it('a version 3 save is offered as Continue', () => {
    const row = savedGameRow(app, { meta, json: '{"version":3,"clubs":[]}' });
    expect(row.querySelector('button')!.textContent).toMatch(/^Continue: VAN/);
  });
  it('a version 2 save is offered as Continue', () => {
    const row = savedGameRow(app, { meta, json: '{"version":2,"clubs":[]}' });
    expect(row.querySelector('button')!.textContent).toMatch(/^Continue: VAN/);
  });
  it('a version 4 text is an old save', () => {
    expect(savedGameRow(app, { meta, json: '{"version":4,"clubs":[]}' }).textContent).toContain('Old save: VAN');
  });
  it('a version 1 save is an old save with Delete, no Continue; Delete takes the row away', async () => {
    const row = savedGameRow(app, { meta, json: '{"version":1,"clubs":[]}' });
    document.body.append(row);
    expect(row.textContent).toContain('Old save: VAN');
    expect(row.textContent).not.toContain('Continue');
    row.querySelector<HTMLButtonElement>('button.delete-old')!.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.body.contains(row)).toBe(false);
  });
});
