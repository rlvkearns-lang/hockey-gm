/** New talk and the rows in a talk on the page: who can be picked, a promise's mark, the coach's faces, the assistant's switch. jsdom, the real worker. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PeopleView, Summary, TalkThreadView } from '../protocol';
import { talkPage } from './inbox';
import { flush, open, page, rig } from './test-rig';

vi.mock('../store', async (orig) => ({ ...(await orig<typeof import('../store')>()), autosave: vi.fn() }));

let json = '';
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  for (let i = 0; i < 7; i++) r.call({ type: 'sim', stop: 'week' } as never);
  json = r.call<string>({ type: 'get', view: { kind: 'save' } } as never);
}, 120_000);
beforeEach(() => { document.body.replaceChildren(); });

function ready() {
  const rg = open(json), app = rg.app as unknown as { summary: Summary; setSummary: (s: Summary) => void };
  app.summary = rg.call<Summary>({ type: 'get', view: { kind: 'summary' } } as never);
  app.setSummary = (s) => { app.summary = s; };
  return rg;
}
const all = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll(sel)] as E[];
const thread = (rg: ReturnType<typeof open>, who: string) => rg.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who } } as never);
const people = (rg: ReturnType<typeof open>) => rg.call<PeopleView>({ type: 'get', view: { kind: 'people' } } as never);

describe('New talk', () => {
  it('shows the team by face, then the staff behind a tab, and links to a talk', async () => {
    const rg = ready(), root = await page(talkPage, rg.app, ['new']), v = people(rg);
    expect(all(root, '.pp-man')).toHaveLength(v.team.length);
    expect(root.querySelector('.pp-man')!.getAttribute('href')).toBe(`#/talk/${encodeURIComponent(`player:${v.team[0]!.id}`)}`);
    all<HTMLButtonElement>(root, 'button').find((b) => b.textContent === 'Staff')!.click();
    expect(all(root, '.pp-man .pp-name').map((n) => n.textContent)).toEqual(v.staff.map((s) => s.name));
    expect(root.querySelector('.pp-man .pp-name')!.textContent).toBe('Head coach');
  });

  it('the assistant’s rounds are a switch', async () => {
    const rg = ready(), root = await page(talkPage, rg.app, ['new']);
    const auto = root.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(auto.getAttribute('aria-checked')).toBe('true');
    auto.click();
    await flush();
    expect(auto.getAttribute('aria-checked')).toBe('false');
    expect(rg.handler.state()!.talk!.people!.auto).toBe(false);
  });
});

describe('a talk', () => {
  it('a row says it, he answers, and what he said stands beside the talk', async () => {
    const rg = ready();
    const p = people(rg).team.find((x) => thread(rg, `player:${x.id}`).say?.some((s) => s.key === 'how'))!, who = `player:${p.id}`;
    const root = await page(talkPage, rg.app, [encodeURIComponent(who)]);
    expect(root.querySelector('.thread-head h1')!.textContent).toBe(p.name);
    const before = all(root, '.tl-text').length;
    root.querySelector<HTMLButtonElement>('.say-row[data-key="how"]')!.click();
    await flush();
    await flush();
    expect(all(root, '.tl-text')).toHaveLength(before + 2);
    expect(root.querySelector('.say-row[data-key="how"]')).toBeNull();
    expect(root.querySelector('.talk-side')!.textContent).toContain(thread(rg, who).man!.known[0]!.label);
  });

  it('the coach is asked about a man by his face, and Never mind puts the rows back', async () => {
    const rg = ready(), root = await page(talkPage, rg.app, [encodeURIComponent('coach:VAN')]);
    const rows = all(root, '.say-row').map((b) => b.textContent);
    root.querySelector<HTMLButtonElement>('.say-row')!.click();
    expect(all(root, '.say-men button')).toHaveLength(thread(rg, 'coach:VAN').men!.length);
    root.querySelector<HTMLButtonElement>('.say-back')!.click();
    expect(all(root, '.say-row').map((b) => b.textContent)).toEqual(rows);
    root.querySelector<HTMLButtonElement>('.say-row')!.click();
    const man = all<HTMLButtonElement>(root, '.say-men button')[2]!, name = man.textContent!;
    man.click();
    await flush();
    await flush();
    expect(root.querySelector('.say-men')).toBeNull();
    expect(all(root, '.tl-meta a').some((a) => a.textContent === name)).toBe(true);
  });
});
