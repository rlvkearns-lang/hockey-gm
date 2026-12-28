import { afterEach, expect, it, vi } from 'vitest';
import type { TalkLine } from '../protocol';
import type { App } from './app';
import { talkPage } from './talk';

const line = (id: number, prospectId: string | null, mine = false): TalkLine => ({
  id, date: 'Nov ' + id, mine, text: mine ? 'Take another look.' : 'Watch his first pass.',
  prospect: { id: prospectId, name: 'Alex Roy' }, choices: [], picked: null, ai: null,
});

async function thread(who: string, lines: TalkLine[]) {
  const root = document.createElement('div');
  document.body.append(root);
  const client = {
    get: vi.fn(async ({ kind }: { kind: string }) => kind === 'talkThread'
      ? { who, name: 'Sam Hall', job: 'Head scout', lines } : { threads: [] }),
    talkRead: vi.fn(async () => ({ summary: null })),
    talkAsk: vi.fn(), talkAnswer: vi.fn(),
  };
  const go = vi.fn();
  await talkPage({ client, go, summary: null, setSummary: vi.fn() } as unknown as App, root, [who]);
  const row = (id: number) => root.querySelector<HTMLElement>(`.tl[data-msg="${id}"]`)!;
  const earlier = (id: number) => row(id).querySelector<HTMLButtonElement>('.tl-meta button.tl-earlier');
  return { client, root, row, earlier, go };
}

afterEach(() => { document.body.replaceChildren(); });

it('follows the previous mention by ID through a GM reply, skipping a namesake and sending nothing', async () => {
  const { client, row, earlier, go } = await thread('s1', [
    line(1, 'p1'), line(2, 'p1', true), line(3, 'p2'), line(4, 'p1'),
  ]);
  expect(earlier(1)).toBeNull();
  expect(earlier(3)).toBeNull();
  const button = earlier(4)!;
  expect(button.type).toBe('button');
  expect(button.tabIndex).toBe(0);
  expect(button.getAttribute('aria-label')).toContain('Alex Roy');
  button.focus();
  expect(document.activeElement).toBe(button);
  button.click();
  expect(document.activeElement).toBe(row(2));
  expect(row(2).getAttribute('tabindex')).toBe('-1');
  earlier(2)!.click();
  expect(document.activeElement).toBe(row(1));
  expect(client.talkAsk).not.toHaveBeenCalled();
  expect(client.talkAnswer).not.toHaveBeenCalled();
  expect(client.talkRead).toHaveBeenCalledTimes(1);
  expect(go).not.toHaveBeenCalled();
});

it('keeps missing history, unknown prospects and previous threads out of the jump targets', async () => {
  await thread('s1', [line(1, 'p1')]);
  const { root } = await thread('s2', [
    line(2, 'p1'), line(3, null), line(4, null), { ...line(5, null), prospect: null },
  ]);
  expect(root.querySelector('.tl-earlier')).toBeNull();
  expect(root.querySelector('a.tl-man')?.getAttribute('href')).toBe('#/prospect/p1');
});
