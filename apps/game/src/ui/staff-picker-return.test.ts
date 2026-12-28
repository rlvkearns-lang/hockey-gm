import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StaffPageView, StaffPickerView } from '../protocol';
import type { App } from './app';
import { forgetStaffForm, staffPage } from './staff';

afterEach(forgetStaffForm);

async function openPicker() {
  const scout: StaffPageView['scouts'][number] = {
    id: 'west', name: 'Alex Hill', region: 'Western Canada', views: 0, players: 0,
    trips: [], owed: 0, month: 6, canPick: true, calls: [],
  };
  const view: StaffPageView = { scouts: [scout], auto: false, canSend: true, season: { views: 0, players: 0, gems: 0 } };
  const picker: StaffPickerView = { scout: scout.id, rows: [
    { id: 'p1', name: 'Ben West', position: 'C', rank: 4, ourRank: null, known: [], menu: ['potential', 'game'] },
    { id: 'p2', name: 'Cal Hill', position: 'LW', rank: 8, ourRank: null, known: [], menu: ['potential'] },
  ] };
  const client = { get: async ({ kind }: { kind: string }) => kind === 'staff' ? view : picker };
  const app = { summary: null, client } as unknown as App;
  const visit = async () => {
    const root = document.createElement('div');
    await staffPage(app, root);
    return root;
  };
  const root = await visit();
  root.querySelector<HTMLButtonElement>('.staff-send')!.click();
  await vi.waitFor(() => expect(root.querySelector('.staff-form')).not.toBeNull());
  const row = root.querySelector<HTMLElement>('.staff-pick[data-id="p1"]')!;
  return { root, row, scout, picker, visit };
}

describe('Staff trip picker', () => {
  it('leaves Enter on the profile link to the browser and selects with Enter on the row', async () => {
    const { row } = await openPicker();
    const enter = () => new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    const link = row.querySelector<HTMLAnchorElement>('a.plink')!;
    expect(link.hash).toBe('#/prospect/p1');
    expect(link.dispatchEvent(enter())).toBe(true);
    expect(row.getAttribute('aria-selected')).toBe('false');
    expect(row.dispatchEvent(enter())).toBe(false);
    expect(row.getAttribute('aria-selected')).toBe('true');
  });

  it('removes a prospect assigned on his profile and clears the stale selection on return', async () => {
    const { row, scout, picker, visit } = await openPicker();
    row.click();
    scout.trips = [{ id: 'p1', name: 'Ben West', focus: 'game' }];
    picker.rows = picker.rows.filter(m => m.id !== 'p1');
    const back = await visit();
    expect(back.querySelector('.staff-trip[data-trip="p1"]')).not.toBeNull();
    expect(back.querySelector('.staff-pick[data-id="p1"]')).toBeNull();
    expect(back.querySelector('.staff-pick[data-id="p2"]')).not.toBeNull();
    expect(back.querySelector<HTMLButtonElement>('[data-act="send-go"]')!.disabled).toBe(true);
  });

  it('keeps the filter, selection and valid focus while updating the prospect’s rank', async () => {
    const { root, row, picker, visit } = await openPicker();
    const filter = root.querySelector<HTMLInputElement>('.staff-form input')!;
    filter.value = 'West';
    filter.dispatchEvent(new Event('input'));
    row.click();
    const learn = root.querySelector<HTMLSelectElement>('.staff-learn select')!;
    learn.value = 'game';
    learn.dispatchEvent(new Event('change'));
    picker.rows = picker.rows.map(m => m.id === 'p1' ? { ...m, rank: 7 } : m);
    const back = await visit();
    expect(back.querySelector<HTMLInputElement>('.staff-form input')!.value).toBe('West');
    expect(back.querySelector<HTMLElement>('.staff-pick[data-id="p2"]')!.hidden).toBe(true);
    expect(back.querySelector('.staff-pick[aria-selected="true"] .sp-rank')?.textContent).toBe('7');
    expect(back.querySelector<HTMLSelectElement>('.staff-learn select')!.value).toBe('game');
  });
});
