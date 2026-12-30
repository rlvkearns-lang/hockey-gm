// node --import tsx apps/game/scripts/check-promise-careers.ts
// Add --prompt to inspect the second missed commitment without calling a model.
// Controlled fixture: give NYI the first five picks and promote all five.
// Replay opening night, then fork again in year two. No edits to memory, dates,
// expiry, or eligibility. Nothing is read from or written to browser storage.
import assert from 'node:assert/strict';
import {
  advanceMarket, buyOut, draftPick, draftSim, interviewFor, interviewTurn, interviewView, loadFromJson,
  marketProblems, marketSim, markRead, minimumHit, moodOf, newLeague, offerResign, openSummer, promiseRole,
  revealLottery, roleOffer, saveToJson, setAutoContracts, setClub, setDraftAuto, simUntil, standingWith,
  startNextSeason, talkResign, TUNING, upperFor, type LeagueState,
} from '@hockey/league';
import { flatContract } from '@hockey/league/src/labels';
import { arrive, arrivalDev } from '@hockey/league/src/rookies';
import { recap } from '@hockey/league/src/market-gm';
import { simulateQuick } from '@hockey/sim';
import { leagueFile } from '../src/league-file';
import { peoplePrompt, privateLines } from '../src/people-voice';
import { prospectsFile } from '../src/prospects-file';
import { socialPosts } from '../src/social';
import { contractsView } from '../src/views-market';

const team = 'NYI';
const ids = [6, 7, 12, 39, 48].map(i => 'p2027-' + i);
const here = (s: LeagueState) => s.clubs.find(c => c.id === team)!;
const rookie = (s: LeagueState, id: string) => here(s).players.find(p => p.id === id)!;
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
const draft = (s: LeagueState) => revealLottery(openSummer(simUntil(s, simulateQuick, 'end')), 32);
const windowOf = (s: LeagueState) => draftSim(setDraftAuto(s, true), 'end');
const veteranForwards = (s: LeagueState) => here(s).players.filter(p => !ids.includes(p.id) && p.position !== 'G' && !p.position.endsWith('D'));

function roll(s: LeagueState) {
  assert.deepEqual(marketProblems(s), []);
  return reload(setAutoContracts(startNextSeason(s), false));
}

function openingNight() {
  let s = newLeague(leagueFile, team, 7, { growth: true, market: true, talk: true, prospects: prospectsFile });
  for (const id of ids) {
    const prospect = s.prospects!.find(p => p.id === id)!;
    s = interviewTurn(s, id, interviewView(s, prospect).choices[0]!.key);
  }
  s = draft(s);
  const picks = s.draft!.picks.map((p, i) => i < ids.length ? { ...p, club: team } : p);
  s = { ...s, draft: { ...s.draft!, picks } };
  for (const id of ids) s = draftPick(s, id);
  s = reload(marketSim(setAutoContracts(windowOf(s), true)));

  // Make room within the forward limit before the forced promotions.
  const keep = TUNING.rookies.minimum.F + TUNING.prospects.arrive.over.F - ids.length;
  const excess = veteranForwards(s).sort((a, b) => b.overall - a.overall).slice(keep);
  for (const p of excess) s = buyOut(s, p.id);

  // Use the same ELC and arrival functions as summer for those still in juniors.
  const players = [...here(s).players], dev = { ...s.dev };
  const next = s.offseason!.next;
  const rookies = [...s.offseason!.rookies], contractHistory = [...(s.contractHistory ?? [])];
  const entry = TUNING.rookies.contract;
  for (const id of ids) {
    if (rookie(s, id)) continue;
    const prospect = s.prospects!.find(p => p.id === id)!;
    assert.equal(prospect.club, team);
    const p = arrive(prospect, { ...here(s), players }, next, s.seed);
    const capHit = Math.max(entry.capHit, minimumHit(upperFor(s)));
    rookies.push({ id, name: p.name, position: p.position, club: team, age: p.age, overall: p.overall });
    contractHistory.push({ id, team, season: next, years: entry.years, capHit });
    players.push({ ...p, contract: flatContract(next, entry.years, capHit, 'RFA') });
    dev[id] = arrivalDev(p, prospect, s.seed);
  }
  s = recap({ ...s, dev, contractHistory, offseason: { ...s.offseason!, rookies },
    prospects: s.prospects!.filter(p => !ids.includes(p.id)),
    clubs: s.clubs.map(c => c.id === team ? { ...c, players } : c) }, team);
  s = roll(s);
  for (const id of ids) {
    assert.ok(interviewFor(s, id)?.turns.length);
    assert.equal(rookie(s, id).contract!.years.length, 3);
  }
  console.log(s.season, 'cap space', here(s).cap.space);
  return reload(setClub(s, team, { scratches: ids, lineControl: 'manual' }));
}

function untilFreeAgency(s: LeagueState) {
  for (let i = 0; i < TUNING.market.resign.days; i++) s = advanceMarket(s);
  assert.equal(s.market!.step, 'fa');
  return reload(s);
}

// Let staff handle all five from the same untouched day one. Staff may choose
// different terms, hold a player's rights, or let him go. They cannot bypass
// a player's refusal to negotiate. A qualification isn't a negotiated deal.
function delegate(s: LeagueState) {
  const delegated = untilFreeAgency(reload(setAutoContracts(s, true)));
  assert.equal(delegated.market!.auto, true);
  for (const id of ids) {
    const signed = delegated.market!.signed.find(p => p.id === id && p.to === team && p.kind === 'resign');
    const p = rookie(delegated, id);
    if (moodOf(s, id) === -2) {
      assert.ok(!signed);
      assert.ok(p?.expiring);
      assert.ok(contractsView(delegated).expiring.find(r => r.id === id)?.canOffer);
    }
    console.log('Staff', rookie(s, id).name, signed ? [signed.years, signed.capHit] : p?.expiring ? 'held rights' : 'released');
  }
}

const night = openingNight();
function replay(promise: boolean) {
  let s = reload(night);
  const regular = veteranForwards(s);
  assert.equal(regular.length, 11);
  for (const id of ids) {
    const key = roleOffer(s, id)!.key;
    if (promise) s = promiseRole(s, id, key);
  }
  // Eleven veteran forwards and an extra defender are available when the five sit.
  for (let i = 0; i < 10; i++) {
    const scratches = i < 3 ? regular.slice(7).map(p => p.id) : ids;
    s = simUntil(setClub(s, team, { scratches }), simulateQuick, 'nextUserGame');
  }
  s = reload(s);
  const first = ids.map(id => {
    const role = s.talk!.roles?.find(r => r.id === id);
    assert.equal(role?.outcome, promise ? 'broken' : undefined);
    assert.equal(s.stats.regular.skaters[id]!.gp, 3);
    if (role) {
      assert.equal(role.played, 10);
      assert.equal(role.dressed, 3);
      assert.deepEqual(role.games.map(g => {
        const box = s.results[g]!;
        return !box.trimmed && box.result.skaters.some(p => p.id === id);
      }), [true, true, true, false, false, false, false, false, false, false]);
    }
    return { name: rookie(s, id).name, trust: standingWith(s, 'player:' + id), mood: moodOf(s, id) };
  });
  const posts = socialPosts(s, 100);
  if (promise) {
    for (const id of ids) {
      const replies = s.talk!.messages.filter(m => m.who === 'player:' + id && m.voice?.event === 'promise-broken');
      assert.equal(replies.length, 1);
      assert.equal(replies[0]!.voice!.facts.dressed, 3);
    }
  }
  s = setClub(s, team, { lineControl: 'coach', scratches: [] });
  const seasons = [];
  let secondOpening = '';
  for (let i = 0; i < 3; i++) {
    s = reload(windowOf(draft(s)));
    assert.equal(s.market!.step, 'resign');
    assert.equal(s.market!.auto, false);
    assert.equal(s.draft!.at, s.draft!.picks.length);
    const games = ids.map(id => s.stats.regular.skaters[id]?.gp ?? 0);
    console.log(s.season, promise ? 'broken' : 'skipped', 'GP', games);
    seasons.push({ records: s.records, games, picks: s.draft!.picks, winner: s.playoffs!.champion, public: socialPosts(s, 100) });
    for (const id of ids) {
      assert.ok(rookie(s, id));
      assert.equal(!!rookie(s, id).expiring, i === 2);
      assert.deepEqual(interviewFor(s, id), interviewFor(night, id));
    }
    if (i !== 2) s = roll(reload(marketSim(s)));
    if (i === 0) secondOpening = saveToJson(s);
  }

  delegate(s);

  // Offer each his own ask on day one. No inference from a projected mood.
  const terms = (id: string) => contractsView(s).expiring.find(row => row.id === id)!;
  const offers = ids.map(id => {
    const { name, mood, ask, status, canOffer, canTalk, closed } = terms(id);
    assert.equal(status, 'RFA');
    assert.equal(canOffer, canTalk);
    if (closed === 'fa') {
      assert.equal(canTalk, false);
      assert.throws(() => talkResign(s, id, 'wants'), /until free agency/);
      assert.throws(() => offerResign(s, id, ask), /until free agency/);
    } else {
      assert.ok(canTalk);
      s = talkResign(s, id, 'wants');
      assert.ok(terms(id).wants?.length);
      s = offerResign(s, id, ask);
      assert.deepEqual(terms(id).signed, ask);
    }
    return { id, name, mood, ask, closed };
  });
  s = reload(s);
  for (const offer of offers) assert.equal(!!rookie(s, offer.id).expiring, offer.closed === 'fa');
  s = untilFreeAgency(s);
  for (const { id, closed, ask } of offers) {
    if (closed === 'fa') {
      assert.ok(terms(id).canOffer);
      s = offerResign(s, id, ask);
    }
  }
  s = reload(s);
  for (const { id, ask } of offers) assert.deepEqual(terms(id).signed, ask);
  return { seasons, posts, first, offers, secondOpening };
}

const skip = replay(false), broken = replay(true);
assert.deepEqual(broken.posts, skip.posts);
assert.deepEqual(broken.seasons, skip.seasons);
for (const [i, a] of broken.offers.entries()) {
  const b = skip.offers[i]!, early = broken.first[i]!, base = skip.first[i]!;
  assert.deepEqual(a.ask, b.ask);
  assert.ok(early.trust < base.trust);
  assert.equal(b.closed, null);
  console.log(a.name, 'trust', early.trust.toFixed(2), 'fall mood', base.mood, 'vs', early.mood,
    'renewal', b.mood, 'vs', a.mood, a.ask, a.closed === 'fa' ? 'delayed until FA' : 'signed both');
}
assert.equal(new Set(broken.first.map(p => p.trust)).size, ids.length);
assert.deepEqual(broken.first.map((p, i) => p.mood < skip.first[i]!.mood), [true, false, true, true, true]);
assert.deepEqual(broken.offers.map((o, i) => o.mood !== skip.offers[i]!.mood), [true, false, true, true, false]);
assert.deepEqual(broken.offers.filter(o => o.closed).map(o => o.id), ['p2027-12']);

const tessier = 'p2027-12', who = 'player:' + tessier;

// Check the stored decision and the facts actually offered to the writer after
// loading it. An equally short season without a promise supplies no verdict.
function checkReply(s: LeagueState, missed: boolean, event: string, dressed?: number) {
  const reply = s.talk!.messages.filter(m => m.who === who).at(-1)!;
  assert.equal(reply.voice?.event, event);
  const facts = reply.voice!.facts;
  assert.equal(facts.previousPromise, missed ? 'broken' : undefined);
  assert.equal(facts.previousSeason, missed ? '2027-28' : undefined);
  assert.equal(facts.previousDressed, missed ? 3 : undefined);
  assert.equal(facts.promised, 6);
  assert.equal(facts.games, 10);
  assert.equal(facts.dressed, dressed);
  if (dressed !== undefined) {
    const offer = s.talk!.messages.filter(m => m.who === who && m.voice?.event === 'promise-made').at(-1)!;
    assert.ok(offer.voice!.facts.opponent);
    assert.equal(facts.openingOpponent, offer.voice!.facts.opponent);
    assert.equal(facts.playedOpener, false);
    assert.equal(facts.gamesBeforeFirstAppearance, 4);
    assert.equal(facts.playedLast, dressed === 6);
  }
  const [line] = privateLines(s, who);
  assert.equal(line?.msg, reply.id);
  const input = peoplePrompt(line!.context);
  const prompt = JSON.parse(input.split('\n').at(-1)!);
  assert.equal(prompt.speaker, rookie(s, tessier).name);
  assert.equal(prompt.event, event);
  assert.deepEqual(prompt.facts, facts);
  if (missed && dressed === 5 && process.argv.includes('--prompt')) console.log(input);
}

function gameTen(opening: string, missed: boolean) {
  let s = loadFromJson(opening);
  assert.equal(s.season, '2028-29');
  s = setClub(markRead(s, who), team, { lineControl: 'manual', scratches: [tessier] });
  const offer = roleOffer(s, tessier)!;
  s = reload(promiseRole(s, tessier, offer.key));
  checkReply(s, missed, 'promise-made');
  s = markRead(s, who);
  for (let i = 0; i < 9; i++) {
    if (i === 4) s = setClub(s, team, { scratches: [], locks: { 'forwards:3:2': tessier } });
    s = simUntil(s, simulateQuick, 'nextUserGame');
  }
  const role = s.talk!.roles!.at(-1)!;
  assert.equal(role.played, 9);
  assert.equal(role.dressed, 5);
  assert.equal(role.outcome, undefined);
  return saveToJson(s);
}

function settle(before: string, missed: boolean, dress: boolean) {
  let s = loadFromJson(before);
  if (!dress) s = setClub(s, team, { locks: {}, scratches: [tessier] });
  s = reload(simUntil(s, simulateQuick, 'nextUserGame'));
  const role = s.talk!.roles!.at(-1)!;
  assert.equal(role.id, tessier);
  assert.equal(role.season, s.season);
  assert.equal(role.previousPromise, missed ? 'broken' : undefined);
  assert.equal(role.outcome, dress ? 'kept' : 'broken');
  assert.equal(role.played, 10);
  assert.equal(role.dressed, dress ? 6 : 5);
  assert.equal(s.stats.regular.skaters[tessier]!.gp, role.dressed);
  assert.deepEqual(role.games.map(g => {
    const box = s.results[g]!;
    assert.ok(!box.trimmed);
    return box.result.skaters.some(p => p.id === tessier);
  }), [false, false, false, false, true, true, true, true, true, dress]);
  checkReply(s, missed, 'promise-' + role.outcome, role.dressed);
  return s;
}

// Give the lineup back to the coach and follow both outcomes to the end
// of the entry deal. The extra game can change subsequent results and pay.
function renewal(s: LeagueState, kept: boolean) {
  const trust = standingWith(s, who);
  s = setClub(s, team, { lineControl: 'coach', locks: {}, scratches: [] });
  s = roll(reload(marketSim(windowOf(draft(s)))));
  s = reload(windowOf(draft(s)));
  assert.equal(s.season, '2029-30');
  assert.equal(s.market!.step, 'resign');
  const row = contractsView(s).expiring.find(r => r.id === tessier)!;
  console.log(row.name, kept ? 'six of ten' : 'five of ten', 'trust', trust.toFixed(2), 'renewal', row.mood, row.ask, row.closed);
  assert.equal(row.canTalk, kept);
  assert.equal(row.canOffer, kept);
  if (kept) {
    s = reload(offerResign(s, tessier, row.ask));
    assert.deepEqual(contractsView(s).expiring.find(r => r.id === tessier)!.signed, row.ask);
  } else {
    assert.equal(row.closed, 'fa');
    assert.throws(() => offerResign(s, tessier, row.ask), /until free agency/);
  }
  return trust;
}

const firstOffer = gameTen(skip.secondOpening, false);
const secondOffer = gameTen(broken.secondOpening, true);
function compare(dress: boolean) {
  const first = settle(firstOffer, false, dress);
  const again = settle(secondOffer, true, dress);
  assert.deepEqual(again.records, first.records);
  assert.deepEqual(socialPosts(again, 100), socialPosts(first, 100));
  assert.ok(standingWith(again, who) < standingWith(first, who));
  return renewal(again, dress);
}
const shortAgain = compare(false), kept = compare(true);
assert.ok(kept > shortAgain);
