import { expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, type Deal } from '../src/index';
import { answer, cheaperPickOffer, counterFor, val } from '../src/trade-ai';
import { proposeTrade } from '../src/trade-gm';
import { leagueFile, noClause, picksFile } from './helpers';

const st = noClause(newLeague(leagueFile(), 'SJS', 3, {
  growth: true, market: true, trades: true, picks: picksFile(), talk: true, injuries: true,
}), '8478366');
const pick = (year: number, round: number, original = 'SJS') => ({ kind: 'pick', year, round, original } as const);
const target: Deal = {
  from: 'SJS', to: 'ANA', gives: [],
  gets: [{ kind: 'player', id: '8478366', keep: 0.5 }, pick(2027, 7, 'ANA')],
};
const quote = { ...target, gives: [pick(2029, 1)] };

it('finds a cheaper pair the Ducks will take for Vatrano at half salary and their seventh', () => {
  const original = saveToJson(st);
  expect(counterFor(st, 'ANA', target)).toEqual(quote.gives[0]);
  const alt = cheaperPickOffer(st, quote)!;
  expect(alt.gets).toEqual(target.gets);
  expect(alt.gives).toEqual([pick(2028, 2), pick(2029, 3)]);
  const cost = (d: Deal) => d.gives.reduce((n, a) => n + val(st, 'SJS', a), 0);
  expect(cost(alt)).toBeLessThan(cost(quote));
  expect(cheaperPickOffer(st, alt)).toBeUndefined();
  expect(saveToJson(st) === original).toBe(true);
  const loaded = loadFromJson(original);
  expect(cheaperPickOffer(loaded, quote)).toEqual(alt);
  const signed = proposeTrade(loaded, alt);
  expect(signed.answer.yes).toBe(true);
  expect(cheaperPickOffer(signed.state, quote)).toBeUndefined();
});

it('does not add payment to salary relief, change single-player asks or endorse invalid offers', () => {
  const free: Deal = { ...target, gets: [{ kind: 'player', id: '8478366' }, pick(2027, 7, 'ANA')] };
  expect(answer(st, 'ANA', free).yes).toBe(true);
  expect(cheaperPickOffer(st, free)).toBeUndefined();
  expect(cheaperPickOffer(st, { ...quote, gets: target.gets.slice(0, 1) })).toBeUndefined();
  expect(cheaperPickOffer(st, { ...quote, gives: [pick(2029, 1, 'ANA')] })).toBeUndefined();
});

it('can price a request even when no individual asset covers it', () => {
  const ask = { ...target, gets: [pick(2027, 1, 'ANA'), pick(2027, 2, 'ANA')] };
  expect(counterFor(st, 'ANA', ask)).toBeUndefined();
  const candidate = cheaperPickOffer(st, ask)!;
  expect(candidate.gives).toEqual([pick(2028, 1), pick(2029, 1)]);
  expect(candidate.gets).toEqual(ask.gets);
  expect(answer(st, 'ANA', candidate, { counter: false }).yes).toBe(true);
});
