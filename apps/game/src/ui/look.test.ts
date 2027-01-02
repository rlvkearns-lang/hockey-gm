// @vitest-environment jsdom
/** A prospect in a trade offer: his worth and our stars wherever the offer is drawn, and the button that sends a scout. */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { offerSaid, saveToJson, type TradeOffer } from '@hockey/league';
import type { SimReply, TalkThreadView, TradesView } from '../protocol';
import { prospectPage } from './prospect';
import { threadPage } from './talk';
import { click, open, page, rig } from './test-rig';
import { tradesPage } from './trades';

let json = '', kid = '';
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 14 });
  r.call({ type: 'sim', stop: { date: '2026-12-08' } });
  const st = r.handler.state()!, day = st.day;
  kid = st.prospects!.find((p) => p.club === 'CGY' && st.viewings?.[p.id] === undefined)!.id;
  const pick = st.trade!.picks.find((k) => k.owner === 'VAN' && k.round === 5)!;
  const offer: TradeOffer = { id: 900, from: 'CGY', day, until: day + 3, deal: { from: 'CGY', to: 'VAN', gives: [{ kind: 'prospect', id: kid }], gets: [{ kind: 'pick', year: pick.year, round: pick.round, original: pick.original }] } };
  json = saveToJson(offerSaid({ ...st, trade: { ...st.trade!, offers: [offer], next: 901 } }, offer));
}, 120000);
afterEach(() => { document.body.replaceChildren(); localStorage.clear(); });
const sends = (o: ReturnType<typeof open>) => o.sent.filter((m) => m.type === 'look');
const mark = (root: HTMLElement) => root.querySelector<HTMLElement>(`[data-kid="${kid}"]`)!;

describe('a prospect in an offer', () => {
  it('Offers: nobody has seen him, so "?" and a button; the scout goes and the day he is back takes its place', async () => {
    const o = open(json), root = await page(tradesPage, o.app, ['offers']);
    expect(mark(root).querySelector('.lk-q')).not.toBeNull();
    const btn = mark(root).querySelector<HTMLButtonElement>('[data-act="look"]')!;
    expect(btn.textContent).toMatch(/^Scout /);
    await click(btn);
    expect(sends(o)).toEqual([{ type: 'look', prospect: kid }]);
    const now = mark(root).querySelector<HTMLButtonElement>('[data-act="look"]')!;
    expect([now.disabled, now.textContent]).toEqual([true, 'Scout back Dec 10']);
    await click(now);
    expect(sends(o)).toHaveLength(1);
  });

  it('the deal page has the same row under him', async () => {
    const o = open(json), root = await page(tradesPage, o.app, ['offer', '900']);
    const piece = mark(root).closest('.dl-piece')!;
    expect(piece.querySelector('.dl-worth')).not.toBeNull();
    await click(mark(root).querySelector('[data-act="look"]')!);
    expect(mark(root).textContent).toContain('Scout back Dec 10');
  });

  it('the Inbox card says what each piece is worth, and the scout can go from there', async () => {
    const o = open(json), v = o.call<TradesView>({ type: 'get', view: { kind: 'trades', with: null } });
    const root = await page((a, r) => threadPage(a, r, 'gm:CGY', () => {}), o.app);
    const worth = [...root.querySelectorAll('.tc-open .tc-worth')].map((x) => Number(x.textContent));
    expect(worth).toEqual([...v.offers[0]!.card.values!.gives, ...v.offers[0]!.card.values!.gets]);
    await click(mark(root).querySelector('[data-act="look"]')!);
    expect(mark(root).textContent).toContain('Scout back Dec 10');
  });

  it('his page has his value and the button; a card that is closed has neither', async () => {
    const o = open(json), root = await page(prospectPage, o.app, [kid]);
    expect(root.querySelector('.pp-worth b')!.textContent).toMatch(/^-?\d+$/);
    await click(root.querySelector('.pp [data-act="look"]')!);
    expect(root.querySelector('.pp [data-act="look"]')!.textContent).toBe('Scout back Dec 10');
    o.call({ type: 'answerOffer', offer: 900, accept: false } as never);
    const t = o.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who: 'gm:CGY' } });
    const card = t.lines.flatMap((l) => l.cards ?? []).find((c) => c.offer === 900)!;
    expect([card.state, card.values, card.kids]).toEqual(['declined', undefined, undefined]);
  });

  it('a Week stops the day he is back, with what he said, his stars, and the offer still on the table', () => {
    const o = open(json);
    o.call({ type: 'look', prospect: kid });
    let r = o.call<SimReply>({ type: 'sim', stop: 'week' });
    for (let i = 0; i < 2 && !r.summary.loud?.some((a) => a.kind === 'scout'); i++) r = o.call<SimReply>({ type: 'sim', stop: 'week' });
    const a = r.summary.loud!.find((x) => x.kind === 'scout')!;
    expect(a.kid!.stars).toBeGreaterThan(0);
    expect(a.quote!.length).toBeGreaterThan(5);
    expect(a.go).toEqual({ href: '#/trades/offer/900', label: 'The offer' });
    const v = o.call<TradesView>({ type: 'get', view: { kind: 'trades', with: null } });
    expect(v.offers.find((x) => x.id === 900)!.card.kids![0]!.stars).toBe(a.kid!.stars);
  }, 60000);
});
