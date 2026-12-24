import { describe, expect, it } from 'vitest';
import { contractsPage } from './contracts';
import { market } from './market-rig';
import { talkPage } from './talk';
import { click, flush, page } from './test-rig';

const button = (root: ParentNode, key: string) => root.querySelector<HTMLButtonElement>('[data-act="' + key + '"]')!;
const conversation = (r: ReturnType<typeof market>, who: string) => r.app.client.get({ kind: 'talkThread', who });

describe('player re-signing threads', () => {
  it('opens from Contracts, uses the same actions and daily limit, and returns to the player’s negotiation', async () => {
    const r = market();
    const p = r.contracts().expiring.find(row => row.canTalk)!;
    const contracts = await page(contractsPage, r.app);
    const row = [...contracts.querySelectorAll<HTMLElement>('table.expiring tr')].find(tr => tr.dataset.id === p.id)!;
    await click(button(row, 'talk'));
    const link = row.nextElementSibling!.querySelector<HTMLAnchorElement>('a')!;
    const who = 'player:' + p.id;
    expect(link.hash).toBe('#/talk/' + encodeURIComponent(who));

    const args = [link.hash.split('/').at(-1)!];
    const thread = await page(talkPage, r.app, args);
    expect(thread.querySelector('h1')!.textContent).toBe(p.name);
    expect(thread.querySelector('.tl-text')).toBeNull();
    expect(button(thread, 'say-last').disabled).toBe(true);
    const ask = button(thread, 'say-wants');
    ask.click();
    ask.click();
    await flush();
    expect(r.sent.filter(s => s.type === 'talkResign')).toEqual([{ type: 'talkResign', player: p.id, say: 'wants' }]);
    expect(thread.querySelectorAll('.tl-me .tl-text')).toHaveLength(1);
    expect(thread.querySelectorAll('.tl-them .tl-text')).toHaveLength(1);
    expect([...thread.querySelectorAll('button')].every(b => b.disabled)).toBe(true);
    const back = thread.querySelector<HTMLAnchorElement>('a.tl-man')!;
    expect(back.hash).toBe('#/contracts/' + encodeURIComponent(p.id));
    const again = await page(contractsPage, r.app, [back.hash.split('/').at(-1)!]);
    expect(again.querySelector<HTMLElement>('tr.talk-row')!.dataset.for).toBe(p.id);
    expect(button(again, 'say-direction').disabled).toBe(true);
    // Only a conversation so far, no offer to refuse.
    expect(again.querySelector('tr.talk-row')!.previousElementSibling!.querySelector('.answer')).toBeNull();
    r.call({ type: 'marketNext' });
    const next = await page(talkPage, r.app, args);
    expect(button(next, 'say-wants').disabled).toBe(true);
    expect(button(next, 'say-direction').disabled).toBe(false);
    await click(button(next, 'say-direction'));
    expect(next.querySelectorAll('.tl-text')).toHaveLength(4);
    expect((await r.app.client.get({ kind: 'talkList' })).threads.find(t => t.who === who)?.unread).toBe(0);
  });

  it('keeps player replies and reads through save/load, hides private state and retires controls in free agency', async () => {
    const r = market();
    const p = r.contracts().expiring.find(row => row.canTalk)!;
    const who = p.thread!;
    await r.app.client.talkResign(p.id, 'direction');
    const before = await conversation(r, who);
    expect(before.lines.map(l => l.mine)).toEqual([true, false]);
    expect(before.lines.every(l => l.ai === null && l.date.includes('Day 1'))).toBe(true);
    expect(JSON.stringify(before)).not.toMatch(/"(mood|weight|memory|negotiation|personality|standing|prefer)"/);
    const list = await page(talkPage, r.app);
    const item = [...list.querySelectorAll<HTMLElement>('.talk-row')].find(a => a.dataset.who === who)!;
    expect(item.querySelector('.talk-name')!.textContent).toBe(p.name);
    expect(item.querySelector('.talk-count')!.textContent).toBe('1');
    await page(talkPage, r.app, [encodeURIComponent(who)]);
    const json = await r.app.client.get({ kind: 'save' });
    r.call({ type: 'load', json });
    expect(await conversation(r, who)).toEqual(before);
    expect((await r.app.client.get({ kind: 'talkList' })).threads.find(t => t.who === who)?.unread).toBe(0);
    for (let i = r.contracts().days; i > 0; i--) r.call({ type: 'marketNext' });
    expect(r.contracts().step).toBe('fa');
    const history = await conversation(r, who);
    expect(history.name).toBe(p.name);
    expect(history.resign).toBeUndefined();
    expect(history.lines).toEqual(before.lines);
  });
});
