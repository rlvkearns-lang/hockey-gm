// node --import tsx apps/game/scripts/check-promise-careers.ts
// Use --spring alone for the same injury with a late, early or skipped promise.
// Use --short-spring for a medical interruption after five or six appearances and matching skips.
// Use --return-spring to promise six in ten again after an excused spring or a skip.
// Use --older-kept for a rookie success and the same deployment without a promise.
// Use --quiet for a rookie who says nothing when the GM delivers, then misses by one next year.
// Use --homecoming to trade the same rookie away and bring him back before the second offer.
// Use --older-miss to compare the same interrupted spring with and without a broken rookie promise.
// Use --topic alone to compare asking about a goal, following up, or skipping straight to character.
// Add --prompt to inspect the second missed commitment without calling a model.
// Add --gap-prompt to inspect replies after a season without a commitment.
// Add --kept-prompt to inspect a later miss after an earlier six of ten.
// Controlled fixture: give NYI the first five picks and promote all five.
// Replay opening night, then fork in years two and three. No edits to memory, dates,
// expiry, or eligibility. Nothing is read from or written to browser storage.
import assert from 'node:assert/strict';
import {
  advanceMarket, askTalk, buyOut, cannotTrade, draftPick, draftSim, enableTrades, interviewFor, interviewTurn, interviewView, loadFromJson, makeTrade,
  marketProblems, marketSim, markRead, minimumHit, moodOf, newLeague, offerResign, openSummer, promiseRole,
  personalityOf, revealLottery, roleOffer, saveToJson, setAutoContracts, setClub, setDraftAuto, simUntil, standingWith,
  startNextSeason, talkResign, TUNING, upperFor, type InterviewTurn, type LeagueState,
} from '@hockey/league';
import { assessGame, newHealth } from '@hockey/league/src/injuries';
import { flatContract } from '@hockey/league/src/labels';
import { arrive, arrivalDev } from '@hockey/league/src/rookies';
import { recap } from '@hockey/league/src/market-gm';
import { simulateQuick } from '@hockey/sim';
import { leagueFile } from '../src/league-file';
import { peoplePrompt, privateLines } from '../src/people-voice';
import { prospectsFile } from '../src/prospects-file';
import { socialPosts } from '../src/social';
import { contractsView } from '../src/views-market';
import { gmFactsOf, gmPromptOf } from '../src/views-trade';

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

type Topic = 'both' | 'follow' | 'character';
function openingNight(topic?: Topic) {
  let s = newLeague(leagueFile, team, 7, { growth: true, market: true, talk: true, prospects: prospectsFile });
  for (const id of ids) {
    if (topic && id === ids[0]) {
      const questions = topic === 'character' ? ['character'] : topic === 'both'
        ? ['game', 'character'] : ['game', 'follow', 'character'];
      for (const focus of questions) {
        const p = s.prospects!.find(x => x.id === id)!;
        const { turns, choices } = interviewView(s, p);
        const ask = choices.find(q => focus === 'follow'
          ? q.key === turns[0]!.key + '.next' : q.key.startsWith(focus + '.0.'));
        assert.ok(ask);
        s = reload(interviewTurn(s, id, ask.key));
      }
      continue;
    }
    const prospect = s.prospects!.find(p => p.id === id)!;
    s = interviewTurn(s, id, interviewView(s, prospect).choices[0]!.key);
  }
  const original = topic && interviewFor(s, ids[0]!)!.turns;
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
  if (original) assert.deepEqual(interviewFor(s, ids[0]!)!.turns, original);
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

if (process.argv.includes('--topic')) {
  const id = ids[0]!;
  const exchange = ({ question, reply, date }: InterviewTurn) => ({ question, reply, date });
  const compare = (topic: Topic) => {
    const s = openingNight(topic);
    const turns = interviewFor(s, id)!.turns;
    assert.equal(turns.length, topic === 'follow' ? 3 : topic === 'both' ? 2 : 1);
    const current = turns.at(-1)!;
    const after = reload(promiseRole(s, id, roleOffer(s, id)!.key));
    const { context } = privateLines(after, 'player:' + id)[0]!;
    assert.equal(context.event, 'promise-made');
    assert.equal(context.speaker, rookie(s, id).name);
    assert.deepEqual(context.draftConversation, { question: current.question, reply: current.reply });
    const goal = topic === 'character' ? undefined : {
      ...exchange(turns[0]!), ...(topic === 'follow' && { followUp: exchange(turns[1]!) }),
    };
    assert.deepEqual(context.earlierGoal, goal);
    const payload = JSON.parse(peoplePrompt(context).split('\n').at(-1)!);
    assert.deepEqual(payload.earlierGoal, goal);
    assert.deepEqual(payload.draftConversation, context.draftConversation);
    console.log(context.speaker, topic, context.earlierGoal, context.draftConversation);
    return { facts: context.facts, records: s.records, posts: socialPosts(after, 100) };
  };
  const both = compare('both');
  assert.deepEqual(both, compare('character'));
  assert.deepEqual(both, compare('follow'));
  process.exit(0);
}
const night = openingNight();
const tessier = 'p2027-12', gill = 'p2027-48', who = 'player:' + tessier;

// Match each promise to a skip with the same lineup. Seed 69 controls the
// injury draw on Tessier’s first actual contact in the final ten, or in
// game seven for the short spring. The sim owns the play and withdrawal.
// Normal league health takes over after that. This is not a rate sample.
function spring(start: LeagueState, when: 'early' | 'late' | 'skip', short?: 5 | 6,
    older?: { outcome: 'kept' | 'broken'; dressed: number; reply: { date: string; text: string } }) {
  const games = start.schedule.filter(g => g.home === team || g.away === team).slice(-10);
  const contact = short ? 6 : 1;
  const firstDressed = short ? contact + 1 - short : 0;
  let s = reload(start);
  const offer = () => promiseRole(s, tessier, roleOffer(s, tessier)!.key);
  if (when === 'early') s = offer();
  s = simUntil(s, simulateQuick, { date: games[0]!.date });
  if (when === 'late') s = offer();
  if (short) s = simUntil(s, simulateQuick, { date: games[firstDressed]!.date });
  s = setClub(s, team, { scratches: [], locks: { 'forwards:3:2': tessier } });
  if (short) s = simUntil(s, simulateQuick, { date: games[contact]!.date });
  assert.ok(!s.health);
  const health = newHealth();
  for (const slot of games.slice(short ? contact : 0, contact + 1)) {
    s = simUntil(s, setup => {
      if (setup.home.abbr !== team && setup.away.abbr !== team) return simulateQuick(setup);
      const check = assessGame({ ...s, health }, slot, 69, setup.home, setup.away);
      const result = simulateQuick({ ...setup, withdrawals: check.withdrawals,
        onContact: play => { if (play.id === tessier) check.observe(play); } });
      check.finish();
      return result;
    }, 'nextUserGame');
    if (health.cases.length) break;
  }
  const hit = health.cases[0]!;
  assert.ok(hit?.exit);
  assert.equal(hit.game, games[contact]!.id);
  s = reload(simUntil(reload({ ...s, health }), simulateQuick, 'nextUserGame'));
  const absence = s.health!.cases[0]!;
  assert.equal(absence.id, tessier);
  assert.deepEqual(absence.missed, [games[contact + 1]!.id]);
  if (short) {
    assert.equal(hit.kind, 'hit');
    const played = games.slice(0, contact + 2);
    const usage = played.map(g => {
      const box = s.results[g.id]!;
      assert.ok(!box.trimmed);
      return box.result.skaters.some(p => p.id === tessier && g[p.side] === team);
    });
    assert.deepEqual(usage, played.map((_, i) => i >= firstDressed && i <= contact));
  }
  const role = s.talk!.roles?.find(r => r.id === tessier && r.season === s.season);
  if (when === 'skip') assert.equal(role, undefined);
  const outcome = when === 'late' ? (short === 6 ? 'kept' : 'excused') : when === 'early' ? 'broken' : undefined;
  assert.equal(role?.outcome, outcome);
  if (role) {
    assert.equal(role.played, short ? 7 : when === 'late' ? 2 : 10);
    assert.equal(role.dressed, short ?? (when === 'late' ? 2 : 0));
  }
  const trust = standingWith(s, who);
  console.log(when, games[contact]!.date, hit.kind, hit.exit, games[contact + 1]!.date, role?.outcome, role?.settled, trust);
  s = reload(windowOf(draft(setClub(s, team, { lineControl: 'coach', scratches: [], locks: {} }))));
  const season = s.season;
  s = roll(reload(marketSim(s)));
  assert.equal(s.season, '2029-30');
  assert.deepEqual(s.talk!.roles?.find(r => r.id === tessier && r.season === season), role);
  s = setClub(markRead(s, who), team, { lineControl: 'manual', scratches: [tessier] });
  const mood = moodOf(s, tessier);
  const again = reload(offer());
  const [line] = privateLines(again, who);
  assert.equal(line?.context.event, 'promise-made');
  const { facts } = line.context;
  const prompt = peoplePrompt(line.context);
  const payload = JSON.parse(prompt.split('\n').at(-1)!);
  assert.deepEqual(payload.facts, facts);
  assert.equal(payload.speaker, rookie(s, tessier).name);
  assert.equal(facts.previousDressed, when === 'early' ? 0 : older?.dressed);
  assert.equal(facts.unfinishedSeason, outcome === 'excused' ? season : undefined);
  assert.equal(facts.previousSeason, when === 'early' ? season : older ? night.season : undefined);
  function checkMemory(context: NonNullable<typeof line>['context']) {
    const remembered = context.history.filter(h => h.from === 'you' && h.date === '2027-10-25');
    assert.deepEqual(remembered.map(h => h.text), older ? [older.reply.text] : []);
    assert.deepEqual(context.priorUsage, older?.outcome === 'kept' ? {
      openingRunDressed: 0, longestRunDressed: 6, gamesBeforeFirstAppearance: 4, healthyGamesOutSince: 0,
    } : undefined);
  }
  checkMemory(line.context);
  if (older) {
    assert.equal(facts.interveningSeason, season);
    assert.equal(facts.interveningGP, 5);
  }
  if (role) {
    const original = s.talk!.messages.find(m => m.who === who && m.date === role.date && m.voice?.event === 'promise-made')!;
    assert.ok(line.context.history.some(h => h.date === original.date && h.text === original.text));
  }
  console.log(when, season, mood, facts);
  assert.equal(facts.previousPromise, older?.outcome ?? (outcome === 'excused' ? undefined : outcome));
  assert.equal(moodOf(again, tessier), mood);
  assert.ok(!prompt.includes(hit.diagnosis) && !prompt.includes(hit.region));

  // Follow through on the October offer. Compare an interrupted spring
  // with a skip, then check the effect of a genuine miss two seasons ago.
  if ((process.argv.includes('--return-spring') || process.argv.includes('--older-miss') || process.argv.includes('--older-kept')) && short === 5) {
    s = markRead(again, who);
    for (let i = 0; i < 10; i++) {
      if (i === 5) s = setClub(s, team, { scratches: [], locks: { 'forwards:3:2': tessier } });
      s = simUntil(s, simulateQuick, 'nextUserGame');
    }
    s = reload(s);
    const current = s.talk!.roles!.find(r => r.id === tessier && r.season === s.season)!;
    assert.equal(current.previousPromise, older?.outcome);
    assert.equal(current.outcome, 'broken');
    assert.equal(current.dressed, 5);
    assert.equal(current.played, 10);
    const [answer] = privateLines(s, who);
    assert.equal(answer?.context.event, 'promise-broken');
    const record = answer.context.facts;
    assert.equal(record.previousPromise, older?.outcome);
    assert.equal(record.previousSeason, facts.previousSeason);
    assert.equal(record.previousDressed, facts.previousDressed);
    assert.equal(record.interveningGP, facts.interveningGP);
    assert.equal(record.interveningSeason, facts.interveningSeason);
    checkMemory(answer.context);
    assert.equal(record.unfinishedSeason, facts.unfinishedSeason);
    assert.equal(record.dressed, 5);
    assert.ok(!peoplePrompt(answer.context).includes(hit.diagnosis));
    assert.ok(!peoplePrompt(answer.context).includes(hit.region));
    const reaction = standingWith(s, who);
    const october = { records: s.records, posts: socialPosts(s, 100) };
    s = reload(windowOf(draft(setClub(s, team, { lineControl: 'coach', scratches: [], locks: {} }))));
    const terms = contractsView(s).expiring.find(row => row.id === tessier)!;
    console.log('October miss after', older ? older.outcome + ' then excused' : outcome ?? 'skip', reaction, terms.mood, terms.closed, terms.ask);
    if (terms.closed === 'fa') assert.throws(() => offerResign(s, tessier, terms.ask), /until free agency/);
    return { trust: reaction, mood: moodOf(s, tessier), terms, control: { absence, october, records: s.records, posts: socialPosts(s, 100) } };
  }

  // Leave the fresh offer unsaid for the contract control.
  s = reload(windowOf(draft(setClub(s, team, { lineControl: 'coach', scratches: [] }))));
  const terms = contractsView(s).expiring.find(row => row.id === tessier)!;
  const control = { absence, records: s.records, posts: socialPosts(s, 100) };
  console.log(when, terms.mood, terms.ask, terms.closed);
  assert.equal(terms.closed, when === 'early' ? 'fa' : null);
  if (terms.closed === 'fa') assert.throws(() => offerResign(s, tessier, terms.ask), /until free agency/);
  else {
    s = reload(offerResign(s, tessier, terms.ask));
    assert.deepEqual(contractsView(s).expiring.find(row => row.id === tessier)!.signed, terms.ask);
  }
  return { trust, mood, terms, control };
}

function lastTwenty(first: LeagueState) {
  const opening = roll(reload(marketSim(windowOf(draft(first)))));
  const games = opening.schedule.filter(g => g.home === team || g.away === team);
  return simUntil(setClub(opening, team, { lineControl: 'manual', scratches: [tessier] }),
    simulateQuick, { date: games.at(-20)!.date });
}

if (process.argv.includes('--older-miss') || process.argv.includes('--older-kept')) {
  const delivered = process.argv.includes('--older-kept');
  const expected = delivered ? 'kept' : 'broken';
  const replayFirst = (promise: boolean) => {
    let s = promise ? promiseRole(night, tessier, roleOffer(night, tessier)!.key) : night;
    s = setClub(s, team, delivered ? { lineControl: 'manual', scratches: [tessier] } : { lineControl: 'coach', scratches: [] });
    const fixtures = s.schedule.filter(g => g.home === team || g.away === team).slice(0, 10);
    for (const [i, g] of fixtures.entries()) {
      if (delivered && i === 4) s = setClub(s, team, { scratches: [], locks: { 'forwards:3:2': tessier } });
      s = simUntil(s, simulateQuick, 'nextUserGame');
      const box = s.results[g.id]!;
      assert.ok(box && !box.trimmed);
      assert.equal(box.result.skaters.some(p => p.id === tessier), delivered && i >= 4);
    }
    s = reload(s);
    const role = s.talk!.roles?.find(r => r.id === tessier);
    const reply = s.talk!.messages.find(m => m.who === who && m.voice?.event === 'promise-' + expected);
    assert.equal(role?.outcome, promise ? expected : undefined);
    assert.equal(reply?.date, promise ? fixtures[9]!.date : undefined);
    if (promise) {
      assert.deepEqual(role!.games, fixtures.map(g => g.id));
      assert.equal(role!.dressed, delivered ? 6 : 0);
      assert.equal(role!.played, 10);
      assert.equal(role!.settled, '2027-10-25');
      console.log('Rookie', expected, role!.settled, reply!.text);
    }
    s = setClub(markRead(s, who), team, { lineControl: 'coach', scratches: [], locks: {} });
    return spring(lastTwenty(s), 'late', 5, role ? { outcome: expected, dressed: role.dressed, reply: reply! } : undefined);
  };
  const prior = replayFirst(true), skip = replayFirst(false);
  assert.deepEqual(prior.control, skip.control);
  assert.deepEqual(prior.terms.ask, skip.terms.ask);
  if (delivered) assert.ok(prior.trust > skip.trust && skip.trust < 0);
  else assert.ok(prior.trust < skip.trust && skip.trust < 0);
  assert.equal(prior.terms.closed, 'fa');
  assert.equal(skip.terms.closed, 'fa');
  process.exit(0);
}

if (process.argv.includes('--spring') || process.argv.includes('--short-spring') || process.argv.includes('--return-spring')) {
  const start = lastTwenty(setClub(night, team, { lineControl: 'coach', scratches: [] }));
  if (process.argv.includes('--return-spring')) {
    const late = spring(start, 'late', 5), skip = spring(start, 'skip', 5);
    assert.ok(late.trust < 0);
    assert.deepEqual(late, skip);
    process.exit(0);
  }
  if (process.argv.includes('--short-spring')) {
    for (const dressed of [6, 5] as const) {
      const late = spring(start, 'late', dressed), skip = spring(start, 'skip', dressed);
      assert.deepEqual(late.control, skip.control);
      assert.deepEqual(late.terms.ask, skip.terms.ask);
      if (dressed === 6) {
        assert.ok(late.trust > skip.trust && late.mood > skip.mood);
        assert.notEqual(late.terms.mood, skip.terms.mood);
      } else assert.deepEqual(late, skip);
    }
    process.exit(0);
  }
  const late = spring(start, 'late'), early = spring(start, 'early'), skip = spring(start, 'skip');
  assert.deepEqual(late, skip);
  assert.ok(early.trust < late.trust && early.mood < late.mood);
  assert.deepEqual(early.terms.ask, late.terms.ask);
  assert.deepEqual(early.control, late.control);
  process.exit(0);
}

// Porter gets identical shifts in both careers. Only the commitment differs.
// His answer to the initial offer isn't a thank-you after the tenth game.
const homecoming = process.argv.includes('--homecoming');
if (homecoming || process.argv.includes('--quiet')) {
  const id = ids[0]!, thread = 'player:' + id;
  const person = personalityOf(night.seed, id);
  assert.ok(person.quiet > person.loyal);
  const career = (promise: boolean) => {
    let s = reload(night);
    const runs = [], publicRecord = [], prompts = [], moves = [];
    let rival;
    const original: { date: string; from: string; text: string }[] = [];
    const messages = () => s.talk!.messages.filter(m => m.who === thread && m.kind === 'role');
    for (const first of [true, false]) {
      s = markRead(s, thread);
      if (homecoming && !first) {
        // One completed NYI game while away cannot count as a scratch.
        s = simUntil(simUntil(s, simulateQuick, 'nextUserGame'), simulateQuick, 'day');
        assert.ok(s.clubs.find(c => c.id === 'VAN')!.players.some(p => p.id === id));
        assert.equal(roleOffer(s, id), undefined);
        // Ask on a disposable copy, so the controlled trade does not
        // imply that Vancouver accepted a particular price in negotiation.
        const { state, packages } = askTalk(reload(s), id);
        const answer = state.talk!.messages.at(-1)!;
        assert.equal(answer.who, 'gm:VAN');
        assert.equal(answer.kind, 'packages');
        const prompt = gmPromptOf(state, answer)?.prompt;
        assert.ok(prompt);
        for (const { text } of original) assert.ok(!prompt.includes(text));
        for (const { question, reply } of interviewFor(s, id)!.turns) {
          assert.ok(!prompt.includes(question) && !prompt.includes(reply));
        }
        assert.doesNotMatch(prompt, /returnedSincePromise|silentKept|priorUsage|previousPromise|keptRole/);
        const facts = gmFactsOf(state, answer);
        assert.ok(facts);
        // The fallback wording varies with message ID. Compare the actual
        // offers and knowledge, checking his dialogue against his own thread.
        const { meant, before, ...knowledge } = facts;
        assert.equal(meant, answer.text);
        assert.deepEqual(before, state.talk!.messages.filter(m => m.who === answer.who && m.id < answer.id && m.text !== '')
          .slice(-6).map(m => ({ him: m.from === 'them', text: m.ai ?? m.text })));
        rival = { packages, knowledge };
        s = reload(makeTrade(s, { from: team, to: 'VAN', gives: [{ kind: 'pick', year: 2029, round: 2, original: team }],
          gets: [{ kind: 'player', id }] }));
        moves.push(s.trade!.done.at(-1)!);
        assert.deepEqual(interviewFor(s, id), interviewFor(night, id));
      }
      s = setClub(s, team, { lineControl: 'manual', scratches: [id] });
      if (homecoming && !first) for (let i = 0; i < 3; i++) s = simUntil(s, simulateQuick, 'nextUserGame');
      const games = s.schedule.filter(g => (g.home === team || g.away === team) && !s.results[g.id]).slice(0, 10);
      if (promise || !first) {
        s = reload(promiseRole(s, id, roleOffer(s, id)!.key));
        const [offer] = privateLines(s, thread);
        assert.equal(offer?.context.event, 'promise-made');
        if (!first) {
          if (homecoming) {
            console.log('return', moves.map(m => m.date), offer.context.facts);
            assert.equal(offer.context.facts.recentGames, 3);
            assert.equal(offer.context.facts.recentDressed, 0);
            assert.equal(offer.context.facts.returnedSincePromise, promise ? true : undefined);
            const incomplete = reload(s);
            delete incomplete.trade!.got[id];
            const [uncertain] = privateLines(reload(incomplete), thread);
            assert.equal(uncertain?.context.event, 'promise-made');
            assert.equal(uncertain.context.facts.returnedSincePromise, undefined);
            assert.deepEqual(uncertain.context.history, offer.context.history);
            assert.deepEqual(uncertain.context.priorUsage, offer.context.priorUsage);
          }
          prompts.push(offer.context);
          if (promise) {
            // Old careers saved the verdict and tally, but not the order of appearances.
            const legacy = reload(s);
            const prior = legacy.talk!.roles!.find(r => r.id === id && r.season === night.season)!;
            assert.ok(prior.silent);
            delete prior.silent;
            const [old] = privateLines(reload(legacy), thread);
            assert.equal(old?.context.event, 'promise-made');
            assert.deepEqual(old.context.facts, offer.context.facts);
            assert.deepEqual(old.context.history, offer.context.history);
            assert.equal(old.context.priorUsage, undefined);
            assert.equal(old.context.silentKept, undefined);
          }
        }
        s = markRead(s, thread);
      }
      const before = messages();
      for (let i = 0; i < 10; i++) {
        if (i === 4) s = setClub(s, team, { scratches: [], locks: { 'forwards:3:2': id } });
        if (!first && i === 9) s = setClub(s, team, { scratches: [id], locks: {} });
        s = simUntil(s, simulateQuick, 'nextUserGame');
      }
      s = reload(s);
      const boxes = games.map(g => {
        const box = s.results[g.id]!;
        assert.ok(!box.trimmed);
        return box.result.skaters.find(p => p.id === id && g[p.side] === team);
      });
      assert.deepEqual(boxes.map(Boolean), [false, false, false, false, true, true, true, true, true, first]);
      const role = s.talk!.roles?.find(r => r.id === id && r.season === s.season);
      assert.equal(role?.outcome, first ? (promise ? 'kept' : undefined) : 'broken');
      if (first) {
        assert.deepEqual(messages(), before);
        assert.deepEqual(privateLines(s, thread), []);
        assert.equal(s.talk!.memory[thread]?.some(m => m.what === 'keptRole') ?? false, promise);
        for (const m of before) original.push({ date: m.date, from: m.from === 'me' ? 'GM' : 'you', text: m.ai ?? m.text });
        assert.equal(original.length, promise ? 2 : 0);
      } else {
        const [complaint] = privateLines(s, thread);
        assert.equal(complaint?.context.event, 'promise-broken');
        assert.equal(complaint.context.facts.dressed, 5);
        if (homecoming) {
          assert.equal(complaint.context.facts.returnedSincePromise, promise ? true : undefined);
          const incomplete = reload(s);
          delete incomplete.trade!.got[id];
          const [uncertain] = privateLines(reload(incomplete), thread);
          assert.equal(uncertain?.context.event, 'promise-broken');
          assert.equal(uncertain.context.facts.returnedSincePromise, undefined);
          assert.deepEqual(uncertain.context.history, promise ? original : complaint.context.history);
        }
        prompts.push(complaint.context);
      }
      runs.push({ trust: standingWith(s, thread), mood: moodOf(s, id) });
      if (first && homecoming) {
        // Close the tenth game day before moving him. Both legs use the
        // league's trade checks and records. Neither side tests AI pricing.
        s = enableTrades(simUntil(s, simulateQuick, 'day'));
        const deal = { from: team, to: 'VAN', gives: [{ kind: 'player' as const, id }],
          gets: [{ kind: 'pick' as const, year: 2028, round: 2, original: 'VAN' }] };
        s = reload(makeTrade(s, deal));
        moves.push(s.trade!.done.at(-1)!);
        assert.equal(cannotTrade(s, { ...deal, gets: deal.gives, gives: deal.gets }), 'Cannot go straight back');
        assert.equal(roleOffer(s, id), undefined);
        assert.deepEqual(messages(), before);
      }
      s = reload(windowOf(draft(setClub(s, team, { lineControl: 'coach', scratches: [], locks: {} }))));
      publicRecord.push({ boxes, records: s.records, picks: s.draft!.picks, posts: socialPosts(s, 100) });
      s = roll(reload(marketSim(s)));
    }
    s = reload(windowOf(draft(s)));
    assert.equal(s.season, '2029-30');
    publicRecord.push({ records: s.records, picks: s.draft!.picks, posts: socialPosts(s, 100) });
    const terms = () => contractsView(s).expiring.find(r => r.id === id)!;
    const { name, ask, mood } = terms();
    console.log(name, promise ? 'silent success' : 'skip', runs, 'renewal', mood, ask);
    s = reload(offerResign(s, id, ask));
    assert.deepEqual(terms().signed, ask);
    return { promise, original, runs, publicRecord, prompts, mood, ask, moves, rival };
  };
  const kept = career(true), skipped = career(false);
  assert.deepEqual(kept.moves, skipped.moves);
  assert.equal(kept.moves.length, homecoming ? 2 : 0);
  assert.deepEqual(kept.rival, skipped.rival);
  assert.deepEqual(kept.publicRecord, skipped.publicRecord);
  assert.deepEqual(kept.ask, skipped.ask);
  assert.ok(kept.runs[0]!.trust > skipped.runs[0]!.trust);
  assert.ok(kept.runs[1]!.trust > skipped.runs[1]!.trust);
  assert.ok(kept.runs[1]!.mood > skipped.runs[1]!.mood);
  assert.notEqual(kept.mood, skipped.mood);
  for (const { promise: promised, original, prompts } of [kept, skipped]) {
    for (const context of prompts) {
      const record = JSON.parse(peoplePrompt(context).split('\n').at(-1)!);
      assert.equal(record.facts.previousPromise, promised ? 'kept' : undefined);
      assert.equal(record.facts.previousDressed, promised ? 6 : undefined);
      assert.equal(record.facts.returnedSincePromise, homecoming && promised ? true : undefined);
      assert.equal(record.silentKept, promised ? true : undefined);
      assert.deepEqual(record.priorUsage, promised ? {
        openingRunDressed: 0, longestRunDressed: 6, gamesBeforeFirstAppearance: 4, healthyGamesOutSince: 0,
      } : undefined);
      assert.deepEqual(context.history.filter(h => h.date < '2028-07-01'), original);
    }
  }
  process.exit(0);
}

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
  let secondOpening = '', thirdOpening = '';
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
    if (i === 1) thirdOpening = saveToJson(s);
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
  return { seasons, posts, first, offers, secondOpening, thirdOpening };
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

// Check the stored decision and the facts actually offered to the writer after
// loading it. An equally short season without a promise supplies no verdict.
function checkReply(s: LeagueState, id: string, missed: boolean, event: string, dressed?: number) {
  const who = 'player:' + id;
  const reply = s.talk!.messages.filter(m => m.who === who).at(-1)!;
  assert.equal(reply.voice?.event, event);
  const facts = reply.voice!.facts;
  assert.equal(facts.previousPromise, missed ? 'broken' : undefined);
  assert.equal(facts.previousSeason, missed ? '2027-28' : undefined);
  assert.equal(facts.previousDressed, missed ? 3 : undefined);
  const gap = s.season === '2029-30';
  const playedBetween = gap && missed && id === gill;
  assert.equal(facts.interveningSeason, playedBetween ? '2028-29' : undefined);
  assert.equal(facts.interveningGP, playedBetween ? 84 : undefined);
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
  assert.equal(prompt.speaker, rookie(s, id).name);
  assert.equal(prompt.event, event);
  assert.deepEqual(prompt.facts, facts);
  assert.deepEqual(prompt.priorUsage, missed ? {
    openingRunDressed: 3, longestRunDressed: 3, gamesBeforeFirstAppearance: 0, healthyGamesOutSince: 7,
  } : undefined);
  if (!gap && missed && dressed === 5 && process.argv.includes('--prompt')) console.log(input);
  if (gap && missed && process.argv.includes('--gap-prompt')) console.log(input);
}

function gameTen(opening: string, missed: boolean, id = tessier, season = '2028-29') {
  let s = loadFromJson(opening);
  assert.equal(s.season, season);
  const who = 'player:' + id;
  if (season === '2029-30') {
    assert.ok(!s.talk!.roles?.some(r => r.id === id && r.season === '2028-29'));
    // The archive records Gill's six playoff games separately. Tessier has
    // no row at all for that season, so his reply cannot claim zero games.
    const book = s.careers![id]!;
    const regular = book.r.filter(row => row[0] === 2028);
    assert.deepEqual(regular.map(row => row.slice(1, 3)), id === gill ? [[team, 84]] : []);
    assert.ok(!s.careerSplits?.[id]?.some(row => row[0] === 2028));
    if (id === gill) assert.deepEqual(book.p.find(row => row[0] === 2028)?.slice(1, 3), [team, 6]);
  }
  s = setClub(markRead(s, who), team, { lineControl: 'manual', scratches: [id] });
  const offer = roleOffer(s, id)!;
  s = reload(promiseRole(s, id, offer.key));
  checkReply(s, id, missed, 'promise-made');
  s = markRead(s, who);
  for (let i = 0; i < 9; i++) {
    if (i === 4) s = setClub(s, team, { scratches: [], locks: { 'forwards:3:2': id } });
    s = simUntil(s, simulateQuick, 'nextUserGame');
  }
  const role = s.talk!.roles!.at(-1)!;
  assert.equal(role.played, 9);
  assert.equal(role.dressed, 5);
  assert.equal(role.outcome, undefined);
  return saveToJson(s);
}

function settle(before: string, missed: boolean, dress: boolean, id = tessier) {
  let s = loadFromJson(before);
  if (!dress) s = setClub(s, team, { locks: {}, scratches: [id] });
  s = reload(simUntil(s, simulateQuick, 'nextUserGame'));
  const role = s.talk!.roles!.at(-1)!;
  assert.equal(role.id, id);
  assert.equal(role.season, s.season);
  assert.equal(role.previousPromise, missed ? 'broken' : undefined);
  assert.equal(role.outcome, dress ? 'kept' : 'broken');
  assert.equal(role.played, 10);
  assert.equal(role.dressed, dress ? 6 : 5);
  assert.equal(s.stats.regular.skaters[id]!.gp, role.dressed);
  assert.deepEqual(role.games.map(g => {
    const box = s.results[g]!;
    assert.ok(!box.trimmed);
    return box.result.skaters.some(p => p.id === id);
  }), [false, false, false, false, true, true, true, true, true, dress]);
  if (id === gill && dress) {
    // Gill lets the kept promise stand without another message.
    assert.deepEqual(privateLines(s, 'player:' + id), []);
    assert.equal(s.talk!.messages.filter(m => m.who === 'player:' + id).at(-1)!.voice?.event, 'promise-made');
  } else checkReply(s, id, missed, 'promise-' + role.outcome, role.dressed);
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

// Fork the original career before either 2028-29 offer. Repeat the same
// lineup decisions with and without a broken promise two seasons earlier.
for (const id of [gill, tessier]) {
  const first = gameTen(skip.thirdOpening, false, id, '2029-30');
  const again = gameTen(broken.thirdOpening, true, id, '2029-30');
  const player = 'player:' + id;
  for (const dress of [false, true]) {
    const fresh = settle(first, false, dress, id);
    const renewed = settle(again, true, dress, id);
    assert.deepEqual(renewed.records, fresh.records);
    assert.deepEqual(socialPosts(renewed, 100), socialPosts(fresh, 100));
    assert.ok(standingWith(renewed, player) < standingWith(fresh, player));
    console.log(renewed.season, rookie(renewed, id).name, dress ? 'six of ten' : 'five of ten',
      'trust', standingWith(fresh, player).toFixed(2), 'vs', standingWith(renewed, player).toFixed(2));
  }
}

// Columbus closes both windows. Colorado goes from the opening scratch
// to his last appearance. Skipping the earlier offer still gives him six
// games. A broken offer with only five is a separate sporting outcome.
function afterRun(prior: 'kept' | 'skipped' | 'broken') {
  let s = loadFromJson(skip.secondOpening);
  const outcomes = [];
  for (const first of [true, false]) {
    if (!first) s = simUntil(s, simulateQuick, { date: '2029-11-04' });
    const promised = !first || prior !== 'skipped';
    const dressLast = first && prior !== 'broken';
    const games = s.schedule.filter(g => (g.home === team || g.away === team) && g.round === undefined && !s.results[g.id])
      .sort((a, b) => a.day - b.day).slice(0, 10);
    assert.deepEqual([games[0]!.date, games[8]!.date, games[9]!.date], first
      ? ['2028-10-08', '2028-10-23', '2028-10-25'] : ['2029-11-04', '2029-11-20', '2029-11-23']);
    s = setClub(markRead(s, who), team, { lineControl: 'manual', scratches: [tessier] });
    const offer = roleOffer(s, tessier);
    assert.ok(offer);
    const previous = first || prior === 'skipped' ? undefined : prior;
    if (promised) {
      s = reload(promiseRole(s, tessier, offer.key));
      const [line] = privateLines(s, who);
      assert.equal(line?.context.event, 'promise-made');
      assert.equal(line.context.facts.previousPromise, previous);
    }
    s = markRead(s, who);
    for (let i = 0; i < games.length; i++) {
      if (i === 4) s = setClub(s, team, { scratches: [], locks: { 'forwards:3:2': tessier } });
      if (i === 9 && !dressLast) s = setClub(s, team, { scratches: [tessier], locks: {} });
      s = simUntil(s, simulateQuick, 'nextUserGame');
    }
    s = reload(s);
    const boxes = games.map(g => {
      const box = s.results[g.id]!;
      assert.ok(!box.trimmed);
      return box.result.skaters.find(p => p.id === tessier && g[p.side] === team);
    });
    assert.deepEqual(boxes.map(Boolean), [false, false, false, false, true, true, true, true, true, dressLast]);
    const role = s.talk!.roles?.find(r => r.id === tessier && r.season === s.season);
    if (!promised) {
      assert.equal(role, undefined);
      assert.deepEqual(privateLines(s, who), []);
    } else {
      assert.ok(role);
      assert.equal(role.outcome, dressLast ? 'kept' : 'broken');
      assert.deepEqual(role.games, games.map(g => g.id));
      assert.equal(role.played, 10);
      assert.equal(role.dressed, boxes.filter(Boolean).length);
      assert.equal(role.previousPromise, previous);
      const [line] = privateLines(s, who);
      assert.ok(line);
      const input = peoplePrompt(line.context);
      const { speaker, event, facts, date } = JSON.parse(input.split('\n').at(-1)!);
      assert.equal(speaker, rookie(s, tessier).name);
      assert.equal(event, 'promise-' + role.outcome);
      assert.equal(date, games[9]!.date);
      assert.equal(facts.previousPromise, previous);
      assert.equal(facts.previousSeason, previous && '2028-29');
      assert.equal(facts.previousDressed, previous && (previous === 'kept' ? 6 : 5));
      assert.equal(facts.dressed, role.dressed);
      assert.equal(facts.playedLast, dressLast);
      assert.equal(facts.playedOpener, false);
      assert.equal(facts.openingDate, games[0]!.date);
      assert.equal(facts.openingOpponent, first ? 'Avalanche' : 'Mammoth');
      assert.equal(facts.opponent, 'Blue Jackets');
      if (!first) {
        assert.equal(facts.lastAppearanceOpponent, 'Avalanche');
        if (prior === 'kept' && process.argv.includes('--kept-prompt')) console.log(input);
      }
      const last = dressLast ? 9 : 8;
      assert.equal(facts.lastAppearanceDate, games[last]!.date);
      assert.equal(facts.lastAppearanceGame, last + 1);
      assert.equal(facts.lastAppearanceShots, boxes[last]!.shots);
      assert.equal(facts.lastAppearanceGoals, boxes[last]!.goals);
      assert.equal(facts.lastAppearanceAssists, boxes[last]!.assists);
    }
    const trust = standingWith(s, who), mood = moodOf(s, tessier);
    s = reload(windowOf(draft(setClub(s, team, { lineControl: 'coach', locks: {}, scratches: [] }))));
    outcomes.push({ trust, mood, boxes, records: s.records, posts: socialPosts(s, 100), gp: s.stats.regular.skaters[tessier]!.gp });
    if (first) s = roll(reload(marketSim(s)));
  }
  assert.equal(s.season, '2029-30');
  assert.equal(s.market!.step, 'resign');
  const terms = () => contractsView(s).expiring.find(r => r.id === tessier)!;
  const { mood, ask, closed } = terms();
  console.log('Tessier', prior, 'then five', outcomes.map(o => [o.trust.toFixed(2), o.mood, o.gp]), 'renewal', mood, ask, closed);
  assert.equal(closed, 'fa');
  assert.throws(() => talkResign(s, tessier, 'wants'), /until free agency/);
  assert.throws(() => offerResign(s, tessier, ask), /until free agency/);
  s = untilFreeAgency(s);
  assert.ok(terms().canOffer);
  s = reload(offerResign(s, tessier, ask));
  assert.deepEqual(terms().signed, ask);
  return { outcomes, ask };
}

const delivered = afterRun('kept'), unstated = afterRun('skipped'), short = afterRun('broken');
assert.deepEqual(delivered.ask, unstated.ask);
assert.ok(delivered.outcomes[0]!.mood > unstated.outcomes[0]!.mood);
assert.ok(delivered.outcomes[1]!.trust < 0);
for (const [i, result] of delivered.outcomes.entries()) {
  const control = unstated.outcomes[i]!;
  assert.deepEqual(result.records, control.records);
  assert.deepEqual(result.posts, control.posts);
  assert.deepEqual(result.boxes, control.boxes);
  assert.equal(result.gp, control.gp);
  assert.ok(result.trust > control.trust && control.trust > short.outcomes[i]!.trust);
}
