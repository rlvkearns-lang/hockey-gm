import { describe, expect, it, vi } from 'vitest';
import type { TalkThreadView } from '../protocol';
import type { App } from './app';
import { talkPage } from './inbox';

const who = 'scout:west';
const thread: TalkThreadView = {
  who, name: 'Pat Hill', job: 'Scout',
  lines: [{ id: 1, date: 'Nov 9', mine: false, text: 'He played the point tonight.', prospect: null, choices: [], picked: null, ai: null }],
};

function setup() {
  const root = document.createElement('div');
  const onTalkRead = vi.fn();
  const talkRead = vi.fn(async (_who: string) => ({ summary: null }));
  const get = async ({ kind }: { kind: string }) => kind === 'talkThread' ? thread : {
    items: [{ id: who, kind: 'person', who, title: thread.name, sub: thread.lines[0]!.text, day: 'Nov 9', unread: true }], unread: 1,
  };
  const app = { client: { get, talkRead }, onTalkRead, summary: null, setSummary: vi.fn() } as unknown as App;
  return { root, app, onTalkRead, talkRead };
}

describe('Talk read notices', () => {
  it('notifies once for the decoded person only after the read succeeds', async () => {
    const { root, app, onTalkRead, talkRead } = setup();
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    talkRead.mockImplementationOnce(async () => { await pending; return { summary: null }; });
    const opened = talkPage(app, root, [encodeURIComponent(who)]);
    await vi.waitFor(() => expect(talkRead).toHaveBeenCalledWith(who));
    expect(onTalkRead).not.toHaveBeenCalled();
    finish();
    await opened;
    expect(onTalkRead.mock.calls).toEqual([[who]]);
  });

  it('leaves the notice alone when the read rejects', async () => {
    const { root, app, onTalkRead, talkRead } = setup();
    talkRead.mockRejectedValueOnce(new Error('Read failed'));
    await talkPage(app, root, [encodeURIComponent(who)]);
    expect(talkRead).toHaveBeenCalledWith(who);
    expect(root.querySelector('.tl-text')?.textContent).toBe(thread.lines[0]!.text);
    expect(onTalkRead).not.toHaveBeenCalled();
  });

  it('does not read or dismiss a notice when only the list opens', async () => {
    const { root, app, onTalkRead, talkRead } = setup();
    await talkPage(app, root, []);
    expect(root.querySelector('.in-row.unread')?.getAttribute('data-who')).toBe(who);
    expect(talkRead).not.toHaveBeenCalled();
    expect(onTalkRead).not.toHaveBeenCalled();
  });
});
