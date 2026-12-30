// node --import tsx apps/game/scripts/check-living-league.ts
// Add --returning-coach for the Islanders spring trial and skip through October.
// Use --moved-coach to trade either skater before the requested game, with and without asking.
// Use --later-coach to follow the disputed spot into a different rookie's season.
// Play a disposable GM career through the real command boundary. No UI caches,
// persisted browser state or hand-built player stats can carry the story.
import { interviewFor, lastGames, loadFromJson, makeTrade, moodOf, saveToJson, say, standingWith, type InterviewVoice } from '@hockey/league';
import assert from 'node:assert/strict';
import { createHandler } from '../src/worker';
import { leagueFile } from '../src/league-file';
import { prospectsFile } from '../src/prospects-file';
import { recordsFile } from '../src/records-file';
import { careersFile } from '../src/careers-file';
import { picksFile } from '../src/picks-file';
import { compsFile } from '../src/comps-file';
import { privateLines } from '../src/people-voice';
import { socialPosts } from '../src/social';
import type { Request, FromWorker, ProspectPanelView, Views, ViewRequest } from '../src/protocol';

const fresh = () => createHandler(undefined, leagueFile, careersFile, recordsFile, prospectsFile, compsFile, picksFile);
let h = fresh(), seq = 0;
const state = () => h.state()!;
function call<T = unknown>(req: Request): T {
  const out: FromWorker[] = [];
  h.handle({ ...req, id: ++seq }, m => { if (m.type === 'reply') out.push(m); });
  const r = out[0];
  if (!r || r.type !== 'reply') throw Error('no response');
  if (!r.ok) throw Error(r.error);
  return r.data as T;
}
function get<V extends ViewRequest>(view: V) { return call<Views[V['kind']]>({ type: 'get', view }); }
const save = () => get({ kind: 'save' });
function reload(json = save()) { h = fresh(); call({ type: 'load', json }); }
const advance = (date: string) => call({ type: 'sim', stop: { date }, archiveSpecialTeams: true });
const laterCoach = process.argv.includes('--later-coach');
const movedCoach = laterCoach || process.argv.includes('--moved-coach');
const returningCoach = movedCoach || process.argv.includes('--returning-coach');
if (!returningCoach) {
call({ type: 'new', seed: 7, club: 'VAN' });
advance('2026-12-14');
const from = save();
const [rank = 1, question = 0] = process.argv.slice(2).filter(arg => arg !== '--prompt').map(Number);
const { id, name } = get({ kind: 'draftBoard' }).rows.filter(p => !p.real)[rank - 1]!;
const panel = () => get({ kind: 'prospectPanel', id });
const ask = (key: string, check = false) => call<ProspectPanelView>({ type: 'interview', prospect: id, key, check });
const messages = () => state().talk!.messages.filter(m => m.prospect?.id === id && m.interviewCheck);
console.log(state().season, 'VAN', name, id, 'rank', rank);
advance('2027-01-15');
assert.equal(messages().length, 0);
assert.ok(!panel().interview?.turns.length);
const skipped = panel().row.seen;
const skipScores = state().records;
const skipFeed = socialPosts(state(), 100);
reload(from);
const social = socialPosts(state(), 30);
const first = ask(panel().interview!.choices[question]!.key);
assert.deepEqual(socialPosts(state(), 30), social);
assert.equal(messages().length, 0);
const afterFirst = save();
reload(afterFirst);
const followUp = panel().interview!.choices[0]!;
const voice = (key: string) => call<InterviewVoice>({ type: 'interviewVoice', prospect: id, key });
const withoutScout = voice(followUp.key);
const after = ask(followUp.key);
const turns = after.interview!.turns;
assert.deepEqual(turns[0], first.interview!.turns[0]);
assert.equal(turns.length, 2);
console.log(turns);

// Same two answers, but the scout leaves before the follow-up or stays home.
// Compare both private prompts and the public feed before resuming the usual trip.
if (rank === 1 && question === 0) {
  const [opening, second] = turns;
  assert.ok(opening && second && withoutScout.facts.followUp);
  assert.equal(withoutScout.facts.games[0]?.date, '2026-11-29');
  assert.equal(withoutScout.facts.question, second.question);
  assert.deepEqual(withoutScout.facts.history, [{ date: opening.date, question: opening.question, reply: opening.reply }]);
  const afterBoth = save();
  const january = () => {
    advance('2027-01-15');
    reload();
    assert.deepEqual(state().records, skipScores);
    assert.deepEqual(socialPosts(state(), 100), skipFeed);
    assert.deepEqual(panel().interview?.turns, turns);
    return voice(panel().interview!.choices[0]!.key);
  };
  const nextWithoutScout = january();
  assert.ok(nextWithoutScout);
  assert.equal(messages().length, 0);
  assert.equal(panel().row.seen, skipped);
  assert.equal(interviewFor(state(), id)?.check, undefined);

  reload(afterFirst);
  const trip = panel().interview!.check!;
  ask(trip.key, true);
  reload();
  assert.ok(state().sent?.includes(id));
  assert.equal(state().sentFor?.[id], opening.focus);
  assert.equal(messages().length, 1);
  assert.equal(messages()[0]!.who, trip.who);
  assert.ok(messages()[0]!.text.includes(opening.subject));
  assert.deepEqual(panel().interview!.choices[0], followUp);
  assert.deepEqual(voice(followUp.key), withoutScout);
  assert.deepEqual(ask(followUp.key).interview?.turns, turns);
  assert.deepEqual(socialPosts(state(), 30), social);
  reload();
  const pending = interviewFor(state(), id)!.check!;
  assert.equal(pending.key, opening.key);
  assert.equal(pending.date, '2026-12-14');
  assert.equal(pending.answered, undefined);
  assert.equal(panel().interview?.check, undefined);
  assert.deepEqual(january(), nextWithoutScout);
  assert.ok(!state().sent?.includes(id));
  assert.ok(interviewFor(state(), id)?.check?.returned);
  assert.equal(messages().length, 2);
  const answer = messages()[1]!;
  const scout = state().scouts!.findIndex(s => s.id === trip.who);
  assert.ok(state().viewings![id]![scout]! > pending.seen);
  assert.ok(panel().row.seen > skipped);
  assert.equal(answer.who, trip.who);
  assert.equal(answer.from, 'them');
  assert.equal(answer.date, '2027-01-01');
  // The log records staff attendance, not who watched a particular game.
  const prospect = state().prospects!.find(p => p.id === id)!;
  const cited = lastGames(state(), prospect, 40).filter(g => answer.text.includes(g.toi));
  assert.deepEqual(cited.map(g => g.date), ['2026-12-30', '2026-12-27']);
  for (const g of cited) {
    assert.ok(g.seen && pending.date < g.date && g.date < answer.date);
    assert.ok(answer.text.includes(`${g.toi} against ${g.opponent}`));
  }
  for (const m of messages()) {
    for (const t of turns) assert.ok(!m.text.includes(t.question) && !m.text.includes(t.reply));
    assert.ok(!JSON.stringify(nextWithoutScout.facts).includes(m.text));
    assert.ok(skipFeed.every(post => !post.text.includes(m.text)));
  }
  console.log('Trip during interview', trip.label, answer.date, answer.text, 'Views', skipped, 'vs', panel().row.seen);
  reload(afterBoth);
}
const check = after.interview!.check!;
console.log(check.label);
ask(check.key, true);
assert.throws(() => ask(check.key, true));
assert.equal(messages().length, 1);
assert.ok(state().sent?.includes(id));
reload();
advance('2027-01-15');
assert.deepEqual(state().records, skipScores);
assert.equal(messages().length, 2);
const reply = messages()[1]!;
assert.equal(reply.who, check.who);
assert.equal(reply.from, 'them');
const thread = get({ kind: 'talkThread', who: check.who });
assert.ok(thread.lines.some(l => l.id === reply.id && l.text === reply.text && l.ai === null));
console.log(thread.name, reply.date, reply.text, 'Views', skipped, 'vs', panel().row.seen);
call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
call({ type: 'lotteryReveal', all: true });
assert.deepEqual(panel().interview?.turns, turns);
assert.ok(panel().interview?.choices.length);
call({ type: 'startDraft' });
reload();
assert.equal(panel().interview?.choices.length, 0);
assert.deepEqual(panel().interview?.turns, turns);
call({ type: 'draftAuto', on: true });
call({ type: 'draftSim', until: 'end' });
const picked = state().draft!.picks.find(p => p.prospect === id)!;
assert.ok(picked);
const publicCall = state().publicPicks?.find(t => t.id === id);
if (picked.overall === 1) assert.ok(publicCall);
console.log('Public call', publicCall?.text);
if (publicCall) assert.ok(socialPosts(state(), 500).some(post => post.text === publicCall.text));
console.log('Pick', picked.overall, picked.club, 'Calls', state().talk!.calls.filter(c => c.prospect === id));
assert.deepEqual(panel().interview?.turns, turns);
call({ type: 'autoContracts', on: true });
call({ type: 'marketSim' });
reload();
call({ type: 'nextSeason' });
advance('2027-11-10');
reload();
const stillJunior = state().prospects?.find(p => p.id === id);
const team = state().clubs.find(c => c.players.some(p => p.id === id))?.id ?? stillJunior?.club;
const notes = stillJunior ? panel().interview?.turns : get({ kind: 'player', id }).interview;
assert.deepEqual(notes, turns);
const later = get({ kind: 'talkThread', who: check.who }).lines.find(l => l.id === reply.id);
assert.equal(later?.text, reply.text);
assert.equal(later?.prospect?.id, id);
const staff = get({ kind: 'staff' });
const record = state().talk!.calls.find(c => c.prospect === id && c.scout === check.who);
if (record?.said) assert.ok(JSON.stringify(staff).includes(JSON.stringify(record.said)));
for (const t of turns) assert.ok(!JSON.stringify(socialPosts(state(), 100)).includes(t.reply));
console.log(state().season, team, stillJunior ? 'junior' : 'NHL', 'GP', (state().stats.regular.skaters[id] ?? state().stats.regular.goalies[id])?.gp ?? 0, 'Notes and private thread verified');
call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
reload();
const publicRecap = socialPosts(state(), 100).find(p => p.id === 'again:2027:1');
if (picked.overall === 1 && state().careers?.[id]?.r.some(l => l[0] === 2027 && l[2] > 0)) {
  assert.ok(publicRecap);
  assert.equal(publicRecap.handle, publicCall?.handle);
  assert.ok(publicRecap.text.includes(name));
  console.log('One year later', publicRecap.handle, publicRecap.text);
}
for (const t of turns) assert.ok(!JSON.stringify(socialPosts(state(), 100)).includes(t.reply));
}

// A second GM meets the same defenceman and another player from his class.
call({ type: 'new', seed: 7, club: 'NYI' });
advance('2026-12-14');
const reserve = 'p2027-7';
const meetings = ['p2027-19', 'p2027-199'];
if (laterCoach) meetings.push(reserve);
for (const prospect of meetings) {
  const key = get({ kind: 'prospectPanel', id: prospect }).interview!.choices[0]!.key;
  call({ type: 'interview', prospect, key });
  if (prospect === 'p2027-199') call({ type: 'interview', prospect, key: key + '.next' });
}
call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
call({ type: 'lotteryReveal', all: true });
call({ type: 'startDraft' });
call({ type: 'draftSim', until: 'mine' });
call({ type: 'draftPick', prospect: 'p2027-19' });
call({ type: 'draftAuto', on: true });
call({ type: 'draftSim', until: 'end' });
call({ type: 'autoContracts', on: true });
call({ type: 'marketSim' });
reload();
call({ type: 'nextSeason' });
advance('2027-11-10');
const rookie = 'p2027-199';
const person = 'player:' + rookie;
const profile = () => get({ kind: 'player', id: rookie });
assert.ok(profile().interview?.length);
assert.equal(profile().name, 'Joel Lindgren');
const offer = profile().roleOffer!;
assert.ok(offer);
assert.equal(get({ kind: 'player', id: 'p2027-19' }).roleOffer, undefined);
const autumn = save();
if (returningCoach) {
  const coach = 'coach:NYI';
  const messages = () => state().talk!.messages.filter(m => m.who === coach && m.prospect?.id === rookie);
  const ask = () => call({ type: 'askCoach', player: rookie, key: get({ kind: 'talkThread', who: person }).coachOffer!.key });
  const promise = () => call({ type: 'promiseRole', player: rookie, key: profile().roleOffer!.key });
  advance('2028-02-28');
  // Finish Washington first. Utah is the next fixture after the horn.
  call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
  promise();
  const beforeAsk = save();
  const rollover = () => {
    call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
    call({ type: 'lotteryReveal', all: true });
    call({ type: 'startDraft' });
    call({ type: 'draftAuto', on: true });
    call({ type: 'draftSim', until: 'end' });
    call({ type: 'autoContracts', on: true });
    call({ type: 'marketSim' });
    call({ type: 'nextSeason' });
    reload();
  };
  const autumnRequest = (waitGames = 0) => {
    assert.equal(profile().club, 'NYI');
    // Lindgren normally makes the team in October. In both forks give
    // Prokhorov a fixed spot and ask the coach about the open fourth line.
    call({ type: 'setClub', club: 'NYI', patch: { scratches: [rookie] } });
    promise();
    for (let i = 0; i < waitGames; i++) {
      call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
      reload();
    }
    call({ type: 'setClub', club: 'NYI', patch: { scratches: [], locks: { 'forwards:2:0': '8485448' } } });
    ask();
    reload();
    return privateLines(state(), coach)[0]!.context;
  };
  if (movedCoach) {
    const incumbent = '8481732'; // Andre Lee
    const career = (moved: 'player' | 'incumbent', requested: boolean) => {
      reload(beforeAsk);
      if (requested) {
        ask();
        call({ type: 'talkRead', who: coach });
      }
      const role = state().talk!.roles!.at(-1)!;
      const game = role.games[0]!;
      assert.deepEqual(role.coach, requested ? { game, out: incumbent, accepted: true } : undefined);
      const spring = messages();
      assert.equal(spring.length, requested ? 2 : 0);
      const sent = moved === 'player' ? rookie : incumbent;
      const stayed = sent === rookie ? incumbent : rookie;
      // Controlled legal trades, not AI appraisals. Finish the day first so
      // a player who dressed against Washington cannot play twice that night.
      call({ type: 'sim', stop: 'day' });
      reload(saveToJson(makeTrade(state(), { from: 'NYI', to: 'VAN', gives: [{ kind: 'player', id: sent }],
        gets: [{ kind: 'pick', year: 2028, round: 2, original: 'VAN' }] })));
      const trade = state().trade!.done.at(-1)!;
      assert.equal(trade.date, '2028-02-29');
      call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
      reload();
      const box = state().results[game]!;
      assert.ok(!box.trimmed);
      const line = box.result.skaters.find(p => p.id === stayed);
      assert.ok(line && line.toi > 0);
      assert.ok(!box.result.skaters.some(p => p.id === sent));
      const run = state().talk!.roles!.at(-1)!;
      assert.equal(run.dressed, sent === rookie ? 0 : 1);
      assert.equal(run.outcome, sent === rookie ? 'traded' : undefined);
      assert.deepEqual(messages(), spring);
      assert.deepEqual(state().talk!.memory[coach]?.filter(m => m.about === rookie).map(m => m.what) ?? [],
        requested ? ['asked'] : []);
      const posts = socialPosts(state(), 100);
      rollover();
      assert.deepEqual(messages(), spring);
      if (sent === rookie) {
        assert.equal(profile().club, 'VAN');
        // A straight pick for Lindgren leaves NYI over the cap. Send Taylor Makar instead.
        reload(saveToJson(makeTrade(state(), { from: 'NYI', to: 'VAN',
          gives: [{ kind: 'player', id: '8482953' }], gets: [{ kind: 'player', id: rookie }] })));
      }
      // A second path for each trade. Wait four or six team games
      // before asking. No change to the game seed or the box.
      const delayedTrial = () => {
        const october = save();
        const returned = sent === rookie;
        const decision = autumnRequest(returned ? 4 : 6);
        assert.equal(decision.facts.gameDate, returned ? '2028-10-15' : '2028-10-20');
        assert.equal(decision.facts.accepted, true);
        const fixture = state().talk!.roles!.at(-1)!.coach!.game;
        call({ type: 'talkRead', who: coach });
        call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
        reload();
        const trialBox = state().results[fixture]!;
        assert.ok(trialBox && !trialBox.trimmed);
        const skater = trialBox.result.skaters.find(p => p.id === rookie)!;
        if (returned) {
          assert.equal(skater.giveaways, 2);
          assert.equal(skater.takeaways, 0);
        } else assert.equal(skater.assists, 1);
        const review = privateLines(state(), coach)[0]!.context;
        assert.equal(review.event, 'coachReview');
        assert.equal(review.history.length, 2);
        assert.equal(review.facts.opponent, returned ? 'the Edmonton Oilers' : 'the Vegas Golden Knights');
        assert.equal(review.facts.play, returned ? 'giveaways' : 'assist');
        if (returned) assert.equal(review.facts.giveaways, skater.giveaways);
        else assert.equal(review.facts.assists, skater.assists);
        assert.equal(review.facts.priorPlanMoved, requested ? moved : undefined);
        for (const t of profile().interview!) assert.ok(!JSON.stringify(review).includes(t.reply));
        const result = { trialBox, records: state().records, feed: socialPosts(state(), 100) };
        reload(october);
        return result;
      };
      const delayed = delayedTrial();
      const october = save();
      const next = autumnRequest();
      assert.equal(next.event, 'coachRequest');
      assert.equal(next.date, '2028-10-07');
      assert.equal(next.facts.gameDate, '2028-10-08');
      assert.equal(next.facts.opponent, 'the Colorado Avalanche');
      const plan = (facts: typeof next.facts) => Object.fromEntries(Object.entries(facts).filter(([k]) => k.startsWith('priorPlan')));
      const expected = requested ? { priorPlanDate: '2028-02-28', priorPlanGameDate: '2028-03-02',
        priorPlanOpponent: 'the Utah Mammoth', priorPlanMoved: moved } : {};
      assert.deepEqual(plan(next.facts), expected);
      assert.equal(next.facts.priorTrialDate, undefined);
      assert.equal(next.facts.priorOverrideDate, undefined);
      assert.deepEqual(next.history, [...spring, messages().at(-2)!].map(m => ({
        date: m.date, from: m.from === 'me' ? 'GM' : 'you', text: m.ai ?? m.text,
      })));
      const withoutTrade = (source = state()) => {
        // An older file may no longer have either copy of the transaction.
        // Keep the inbox intact, but withhold the unsupported spring reference.
        const partial = loadFromJson(saveToJson(source));
        partial.trade!.done = partial.trade!.done.filter(d => d.id !== trade.id);
        for (const year of partial.history) {
          if (year.moves) year.moves.trades = year.moves.trades.filter(d => d.date !== trade.date ||
            d.from !== trade.from || d.to !== trade.to || !d.gives.some(a => a.id === sent));
        }
        const restored = loadFromJson(saveToJson(partial));
        assert.deepEqual(restored.talk!.messages, source.talk!.messages);
        return privateLines(restored, coach)[0]!.context;
      };
      // Leave the fourth line to the coach. With both middle-six wings
      // set, he wants to keep Eklund on the right. Compare each lineup
      // against the identical lineup chosen without asking him first.
      const afterColoradoAsk = save();
      reload(october);
      call({ type: 'setClub', club: 'NYI', patch: { scratches: [rookie] } });
      promise();
      const locks: Record<string, string> = {
        'forwards:1:0': '8482476', 'forwards:2:0': '8478115', 'forwards:2:2': '8485448',
        ...(sent === rookie ? { 'forwards:1:2': '8480281' }
          : { 'forwards:1:2': '8484807', 'forwards:2:1': '8483553' }),
      };
      call({ type: 'setClub', club: 'NYI', patch: { scratches: [], locks } });
      const open = save();
      const play = (consult: boolean, override: boolean) => {
        reload(open);
        if (consult) {
          ask();
          reload();
          const refusal = privateLines(state(), coach)[0]!.context;
          assert.equal(refusal.event, 'coachRequest');
          assert.equal(refusal.facts.accepted, false);
          assert.equal(refusal.facts.incumbent, 'Victor Eklund');
          assert.deepEqual(plan(refusal.facts), expected);
          if (requested) assert.deepEqual(plan(withoutTrade().facts), {});
          call({ type: 'talkRead', who: coach });
        }
        if (override) call({ type: 'setClub', club: 'NYI', patch: { locks: { ...locks, 'forwards:3:2': rookie } } });
        call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
        reload();
        const role = state().talk!.roles!.at(-1)!;
        const sheet = state().results[role.games[0]!]!;
        assert.ok(sheet && !sheet.trimmed);
        const kid = sheet.result.skaters.find(p => p.id === rookie);
        const other = sheet.result.skaters.find(p => p.id === '8485388');
        assert.ok(other && other.toi > 0);
        assert.equal(!!kid, override);
        assert.equal(role.played, 1);
        assert.equal(role.dressed, override ? 1 : 0);
        assert.equal(role.outcome, undefined);
        const memos = (state().talk!.memory[coach] ?? []).filter(m => m.about === rookie && m.date >= '2028-10-07');
        assert.deepEqual(memos.map(m => m.what), consult ? (override ? ['asked', 'overruled'] : ['asked']) : []);
        const pending = privateLines(state(), coach);
        assert.equal(pending.length, consult && override ? 1 : 0);
        if (consult && override) {
          assert.ok(kid && kid.toi > 0);
          const response = pending[0]!.context;
          assert.equal(response.event, 'coachOverride');
          assert.equal(response.date, '2028-10-08');
          assert.equal(response.facts.opponent, 'the Colorado Avalanche');
          assert.equal(response.facts.incumbentPlayed, true);
          assert.equal(response.facts.iceTime, sent === rookie ? '11:25' : '13:06');
          const [minutes, seconds] = response.facts.iceTime.split(':').map(Number);
          assert.equal(minutes! * 60 + seconds!, Math.round(kid.toi));
          for (const stat of ['shots', 'goals', 'assists', 'giveaways', 'takeaways'] as const) assert.equal(response.facts[stat], kid[stat]);
          assert.deepEqual(plan(response.facts), expected);
          assert.deepEqual(response.history, messages().slice(-3, -1).map(m => ({
            date: m.date, from: m.from === 'me' ? 'GM' : 'you', text: m.ai ?? m.text,
          })));
          for (const t of profile().interview!) assert.ok(!JSON.stringify(response).includes(t.reply));
          if (requested) {
            const partial = withoutTrade();
            assert.deepEqual(partial.history, []);
            assert.deepEqual(plan(partial.facts), {});
            assert.deepEqual(partial.facts, messages().at(-1)!.voice!.facts);
          }
          console.log('Colorado override', moved, requested, response.facts);
        }
        const feed = socialPosts(state(), 100);
        for (const m of messages()) assert.ok(!JSON.stringify(feed).includes(m.text));
        return { sheet, feed, records: state().records, dressed: role.dressed, mood: moodOf(state(), rookie) };
      };
      if (laterCoach) {
        // Same fourth line in both careers. Only one GM asked before
        // taking the decision away from the coach against Colorado.
        const nextAutumn = (consulted: boolean) => {
          const colorado = play(consulted, true);
          call({ type: 'talkRead', who: coach });
          call({ type: 'setClub', club: 'NYI', patch: { scratches: [rookie], locks: {} } });
          rollover();
          assert.equal(state().season, '2029-30');
          call({ type: 'setClub', club: 'NYI', patch: { scratches: [], locks: {} } });
          const nextGame = () => call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
          for (let i = 0; i < 11; i++) nextGame();
          reload();
          // Lindgren made the automatic lineup. Mironov is still waiting.
          assert.ok(state().stats.regular.skaters[rookie]!.gp > 0);
          const candidate = get({ kind: 'player', id: reserve });
          const interview = candidate.interview![0]!;
          const standing = standingWith(state(), coach);
          const same = { colorado, records: state().records, feed: socialPosts(state(), 100),
            players: state().clubs.find(c => c.id === 'NYI')!.players };
          call({ type: 'promiseRole', player: reserve, key: candidate.roleOffer!.key });
          const who = 'player:' + reserve;
          const offer = privateLines(state(), who)[0]!.context;
          assert.equal(offer.draftConversation?.reply, interview.reply);
          const key = get({ kind: 'talkThread', who }).coachOffer!.key;
          call({ type: 'askCoach', player: reserve, key });
          reload();
          const answer = privateLines(state(), coach)[0]!.context;
          assert.equal(answer.event, 'coachRequest');
          assert.equal(answer.date, '2029-10-28');
          assert.deepEqual(answer.facts, {
            player: 'Vladislav Mironov', incumbent: 'Andre Lee', opponent: 'the Pittsburgh Penguins',
            gameDate: '2029-10-30', unit: 'line', accepted: !consulted, requestedPosition: 'LW',
            incumbentPosition: 'LW', recentFiveOnFiveAttemptsFor: 40, recentFiveOnFiveAttemptsAgainst: 52,
            recentFiveOnFiveGames: 5, recentFiveOnFiveTOI: '48:03',
          });
          assert.equal(answer.history.length, 1);
          assert.equal(answer.history[0]!.from, 'GM');
          assert.ok(!JSON.stringify(answer).includes(interview.reply));
          assert.doesNotMatch(JSON.stringify(answer), /Lindgren|Eklund|override|overruled/i);
          assert.deepEqual(privateLines(state(), who)[0]!.context, offer);
          const role = () => state().talk!.roles!.at(-1)!;
          const fixture = role().games[0]!;
          nextGame();
          reload();
          const box = state().results[fixture]!;
          assert.ok(!box.trimmed);
          const shift = box.result.skaters.find(p => p.id === reserve);
          assert.equal(!!shift && shift.toi > 0, !consulted);
          assert.equal(box.result.skaters.some(p => p.id === incumbent && p.toi > 0), consulted);
          for (let i = 1; i < 10; i++) nextGame();
          reload();
          assert.equal(role().settled, '2029-11-16');
          assert.equal(role().outcome, 'broken');
          assert.equal(role().played, 10);
          assert.equal(role().dressed, consulted ? 0 : 1);
          // A single start is not a promise kept. He can know his usage
          // and his interview, never the coach's reasoning or the dispute.
          const first = privateLines(state(), who)[0]!;
          assert.deepEqual(first.context, offer);
          const result = privateLines(state(), who, [first.msg])[0]?.context;
          assert.ok(result);
          assert.equal(result.event, 'promise-broken');
          assert.equal(result.facts.dressed, role().dressed);
          assert.equal(result.facts.playedOpener, !consulted);
          assert.equal(result.facts.playedLast, false);
          assert.equal(result.facts.healthyGamesOutSince, consulted ? 10 : 9);
          assert.equal(result.draftConversation?.reply, interview.reply);
          assert.doesNotMatch(JSON.stringify(result), /Lindgren|Eklund|override|overruled|coachRequest|priorBenchExperience|recentFiveOnFive/i);
          if (consulted) {
            assert.equal(result.facts.lastAppearanceTOI, undefined);
            assert.equal(result.facts.lastAppearanceShots, undefined);
          } else {
            assert.ok(shift);
            assert.equal(shift.shots, 1);
            assert.equal(result.facts.lastAppearanceShots, shift.shots);
            assert.equal(result.facts.lastAppearanceDate, answer.facts.gameDate);
            assert.equal(result.facts.lastAppearanceTOI, '11:39');
            const [minutes, seconds] = result.facts.lastAppearanceTOI.split(':').map(Number);
            assert.equal(minutes! * 60 + seconds!, Math.round(shift.toi));
          }
          const feed = JSON.stringify(socialPosts(state(), 100));
          for (const m of state().talk!.messages) {
            if (m.who === coach || m.who === who) assert.ok(!feed.includes(m.ai ?? m.text));
          }
          const trust = standingWith(state(), who), mood = moodOf(state(), reserve);
          console.log('Pittsburgh', { consulted, standing, accepted: answer.facts.accepted,
            seconds: shift?.toi ?? 0, dressed: role().dressed, outcome: role().outcome,
            player: result.facts, trust, mood });
          return { standing, trust, mood, beforeDecision: { ...same, offer, question: answer.history } };
        };
        const disputed = nextAutumn(true), skipped = nextAutumn(false);
        assert.deepEqual(disputed.beforeDecision, skipped.beforeDecision);
        assert.ok(disputed.standing < skipped.standing);
        assert.ok(disputed.trust < skipped.trust);
        assert.equal(disputed.mood, skipped.mood);
        process.exit(0);
      }
      const decisions = [false, true].map(force => {
        const consulted = play(true, force);
        assert.deepEqual(consulted, play(false, force));
        return consulted;
      });
      reload(afterColoradoAsk);
      if (requested) {
        const mixed = loadFromJson(save());
        const latest = mixed.talk!.roles!.at(-1)!;
        mixed.talk!.roles!.push({ ...latest, coach: { ...latest.coach!, accepted: false } });
        const conflicting = privateLines(loadFromJson(saveToJson(mixed)), coach)[0]!.context;
        assert.equal(conflicting.facts.priorPlanDate, undefined);
        assert.deepEqual(conflicting.history, next.history.slice(-1));
        const uncertain = withoutTrade();
        assert.deepEqual(uncertain.history, next.history.slice(-1));
        assert.ok(!Object.keys(uncertain.facts).some(k => k.startsWith('priorPlan')));
        assert.equal(uncertain.facts.accepted, next.facts.accepted);
      }
      for (const m of spring) assert.ok(!JSON.stringify(posts).includes(m.text));
      for (const t of profile().interview!) assert.ok(!JSON.stringify(next).includes(t.reply));

      const beforeColorado = { records: state().records, autumnPosts: socialPosts(state(), 100), accepted: next.facts.accepted };
      const fixture = state().talk!.roles!.at(-1)!.coach!.game;
      const exchange = messages().slice(-2);
      call({ type: 'talkRead', who: coach });
      call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
      reload();
      const colorado = state().results[fixture]!;
      assert.ok(colorado && !colorado.trimmed);
      const dressed = colorado.result.skaters.find(p => p.id === rookie);
      const after = messages().filter(m => m.id > exchange[1]!.id);
      const pending = privateLines(state(), coach);
      assert.deepEqual(pending.map(p => p.msg), after.map(m => m.id));
      assert.ok(after.length <= 1);
      const checkReview = (source: ReturnType<typeof state>, review: typeof next, gameFacts: typeof next.facts) => {
        assert.equal(review.event, next.facts.accepted ? 'coachReview' : 'coachOverride');
        assert.equal(review.date, next.facts.gameDate);
        assert.equal(review.facts.opponent, next.facts.opponent);
        assert.deepEqual(plan(review.facts), expected);
        assert.deepEqual(review.history, exchange.map(m => ({
          date: m.date, from: m.from === 'me' ? 'GM' : 'you', text: m.ai ?? m.text,
        })));
        for (const t of profile().interview!) assert.ok(!JSON.stringify(review).includes(t.reply));
        if (requested) {
          const uncertain = withoutTrade(source);
          assert.deepEqual(uncertain.history, []);
          assert.deepEqual(plan(uncertain.facts), {});
          assert.deepEqual(uncertain.facts, gameFacts);
        }
      };
      if (after.length) {
        assert.ok(dressed && dressed.toi > 0);
        checkReview(state(), pending[0]!.context, after[0]!.voice!.facts);
      }

      // Synthetic context check only. The actual Colorado game draws no review.
      // Discard this copy without loading it in the worker or changing a box.
      {
        const copy = loadFromJson(save());
        const facts = { player: 'Joel Lindgren', opponent: 'the Colorado Avalanche', play: 'assist', assists: 1 };
        const hypothetical = say(copy, { who: coach, from: 'them', kind: 'role', prospect: { id: rookie, name: facts.player },
          text: 'Hypothetical assist.', voice: { event: 'coachReview', facts, intent: 'Review the assist.' } });
        const restored = loadFromJson(saveToJson(hypothetical));
        const synthetic = privateLines(restored, coach).find(p => p.msg === copy.talk!.next);
        assert.ok(synthetic);
        assert.deepEqual(synthetic.context.facts, { ...facts, ...expected });
        checkReview(restored, synthetic.context, facts);
        assert.deepEqual(state().talk, copy.talk);
      }
      const feed = socialPosts(state(), 100);
      for (const m of messages()) assert.ok(!JSON.stringify(feed).includes(m.text));
      console.log(trade.gives[0]!.text, 'moved', trade.date, 'remaining skater seconds', line.toi,
        'October recall', next.facts.priorPlanMoved, 'new decision', next.facts.accepted,
        'Colorado seconds', dressed?.toi ?? 0, after[0]?.voice?.event ?? 'no review', after[0]?.voice?.facts.play ?? '');
      return { trade, box, posts, delayed, decisions, beforeColorado, colorado, records: state().records, feed };
    };
    for (const moved of ['player', 'incumbent'] as const) {
      assert.deepEqual(career(moved, true), career(moved, false));
    }
    process.exit(0);
  }
  for (const trial of [true, false]) {
    reload(beforeAsk);
    if (trial) ask();
    const role = state().talk!.roles!.at(-1)!;
    assert.equal(role.coach?.accepted, trial ? true : undefined);
    call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
    reload();
    const box = state().results[role.games[0]!]!;
    assert.ok(!box.trimmed);
    const line = box.result.skaters.find(p => p.id === rookie);
    const spring = messages();
    if (trial) {
      assert.ok(line);
      assert.equal(line.giveaways, 3);
      assert.equal(spring.length, 3);
      assert.equal(spring[1]!.date, '2028-02-28');
      assert.equal(spring[2]!.date, '2028-03-02');
      assert.equal(spring[2]!.voice?.facts.giveaways, line.giveaways);
      assert.equal(spring[2]!.voice?.facts.opponent, 'the Utah Mammoth');
      call({ type: 'talkRead', who: coach });
    } else {
      assert.equal(line, undefined);
      assert.equal(spring.length, 0);
    }
    rollover();
    const next = autumnRequest();
    console.log('Returning coach', trial, next.facts, next.history);
    assert.equal(next.event, 'coachRequest');
    assert.equal(next.date, '2028-10-07');
    assert.equal(next.facts.gameDate, '2028-10-08');
    assert.equal(next.facts.opponent, 'the Colorado Avalanche');
    assert.equal(next.facts.accepted, true);
    assert.equal(next.facts.priorTrialDate, trial ? '2028-03-02' : undefined);
    assert.equal(next.facts.priorTrialOpponent, trial ? 'the Utah Mammoth' : undefined);
    assert.equal(next.facts.priorTrialPlay, trial ? 'giveaways' : undefined);
    assert.equal(next.facts.priorTrialGiveaways, line?.giveaways);
    assert.equal(next.facts.priorOverrideDate, undefined);
    const current = messages().at(-2)!;
    assert.deepEqual(next.history, [...spring, current].map(m => ({
      date: m.date, from: m.from === 'me' ? 'GM' : 'you', text: m.ai ?? m.text,
    })));
    for (const m of spring) assert.ok(!JSON.stringify(socialPosts(state(), 100)).includes(m.text));
    for (const t of profile().interview!) assert.ok(!JSON.stringify(next).includes(t.reply));
  }
  process.exit(0);
}
const base = moodOf(state(), rookie);
const promise = () => call({ type: 'promiseRole', player: rookie, key: offer.key });
console.log(profile().name, profile().interview, offer.label);
advance('2027-12-10');
assert.equal(moodOf(state(), rookie), base);
assert.throws(promise);
const normal = state().records;
// Ask, don't pin him. The coach uses his actual fourth line's last five
// games. Only the next game belongs to the request, not the ten-game promise.
reload(autumn);
promise();
const coach = 'coach:NYI';
const coachAsk = get({ kind: 'talkThread', who: person }).coachOffer!;
assert.ok(coachAsk);
const request = () => call({ type: 'askCoach', player: rookie, key: coachAsk.key });
// A choice left open while the GM takes charge cannot cost trust.
const pending = save();
call({ type: 'setClub', club: 'NYI', patch: { lineControl: 'manual' } });
reload();
assert.equal(get({ kind: 'lines' }).control, 'manual');
assert.equal(get({ kind: 'talkThread', who: person }).coachOffer, undefined);
assert.throws(request);
assert.equal(state().talk!.memory[coach], undefined);
reload(pending);
request();
assert.throws(request);
reload();
const talk = () => get({ kind: 'talkThread', who: coach });
assert.ok(state().talk!.roles!.at(-1)!.coach?.accepted);
const draftAnswers = profile().interview!;
assert.equal(draftAnswers.length, 2);
const promiseBrief = privateLines(state(), person)[0]!.context;
assert.equal(promiseBrief.draftConversation?.opening?.reply, draftAnswers[0]!.reply);
assert.equal(promiseBrief.draftConversation?.reply, draftAnswers[1]!.reply);
const requestBrief = privateLines(state(), coach)[0]!;
assert.equal(requestBrief.context.draftConversation, undefined);
assert.equal(requestBrief.context.facts.recentFiveOnFiveAttemptsFor, 28);
assert.equal(requestBrief.context.facts.recentFiveOnFiveAttemptsAgainst, 45);
assert.ok(requestBrief.context.facts.recentFiveOnFiveTOI);
assert.ok(!JSON.stringify(requestBrief.context).includes(draftAnswers[0]!.reply));
assert.equal(profile().deployment?.label, 'Line 4');
assert.ok(get({ kind: 'lines' }).groups[0]!.units.some(u => u.slots.some(s => s.playing === rookie)));
call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
reload();
const trialRole = state().talk!.roles!.at(-1)!;
const game = state().results[trialRole.coach!.game]!;
assert.ok(!game.trimmed);
const boxLine = game.result.skaters.find(p => p.id === rookie)!;
assert.equal(trialRole.dressed, 1);
assert.equal(boxLine.giveaways, 2);
const trialBrief = privateLines(state(), coach, [requestBrief.msg])[0]!.context;
assert.equal(trialBrief.event, 'coachReview');
assert.equal(trialBrief.history.at(-1)?.text, talk().lines[1]!.text);
assert.equal(trialBrief.facts.playedOpener, undefined);
assert.equal(trialBrief.facts.previousPromise, undefined);
assert.equal(trialBrief.draftConversation, undefined);
if (process.argv.includes('--prompt')) console.log(JSON.stringify(trialBrief));
assert.equal(trialBrief.facts.shots, boxLine.shots);
assert.equal(trialBrief.facts.giveaways, boxLine.giveaways);
assert.equal(trialBrief.facts.iceTime, new Date(Math.round(boxLine.toi) * 1000).toISOString().slice(14, 19).replace(/^0/, ''));
console.log('Coach evidence', requestBrief.context.facts, trialBrief.facts);
assert.equal(talk().lines.length, 3);
assert.match(talk().lines[2]!.text, /2 giveaways/);
assert.ok(talk().lines.every(m => m.ai === null && !JSON.stringify(socialPosts(state(), 100)).includes(m.text)));
console.log('Coach', talk().lines.map(m => m.text));
advance('2027-12-10');
reload();
assert.equal(state().talk!.roles!.at(-1)!.dressed, 1);
const playerBrief = privateLines(state(), person, [privateLines(state(), person)[0]!.msg])[0]!.context;
assert.equal(playerBrief.facts.openingOpponent, 'Flyers');
assert.equal(playerBrief.facts.openingOpponent, promiseBrief.facts.opponent);
assert.equal(playerBrief.facts.playedOpener, true);
assert.equal(playerBrief.facts.playedLast, false);
assert.equal(playerBrief.facts.longestRunDressed, 1);
assert.equal(playerBrief.facts.gamesBeforeFirstAppearance, 0);
assert.equal(playerBrief.facts.healthyGamesOutSince, 9);
assert.ok(!JSON.stringify(playerBrief).includes('giveaways'));
assert.equal(state().talk!.roles!.at(-1)!.outcome, 'broken');
assert.equal(moodOf(state(), rookie), base - 1);
assert.equal(talk().lines.length, 3);
assert.equal(state().talk!.memory[coach]!.filter(m => m.what === 'trial').length, 1);
assert.ok(get({ kind: 'talkThread', who: person }).lines.every(m => !m.text.includes('giveaways')));
// Same reserve, same season, wait one game. It is a new decision,
// not a fixed speech triggered by identifying a particular prospect.
reload(autumn);
call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
const laterOffer = profile().roleOffer!;
call({ type: 'promiseRole', player: rookie, key: laterOffer.key });
assert.throws(request);
const laterAsk = get({ kind: 'talkThread', who: person }).coachOffer!;
call({ type: 'askCoach', player: rookie, key: laterAsk.key });
reload();
call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
reload();
const laterGame = state().results[state().talk!.roles!.at(-1)!.coach!.game]!;
assert.ok(!laterGame.trimmed);
assert.equal(laterGame.result.skaters.find(p => p.id === rookie)?.assists, 1);
assert.match(talk().lines.at(-1)!.text, /set one up against the Seattle Kraken/);
assert.ok(state().talk!.memory[coach]!.some(m => m.what === 'trial' && m.weight > 0));
console.log('Waiting a game', talk().lines.at(-1)!.text);
for (const deliver of [false, true]) {
  reload(autumn);
  promise();
  assert.throws(promise);
  reload();
  if (deliver) call({ type: 'setClub', club: 'NYI', patch: { locks: { 'forwards:3:2': rookie } } });
  advance('2027-11-17');
  reload();
  const interim = profile().roleStatus;
  assert.ok(interim);
  assert.equal(get({ kind: 'lines' }).skaters.find(p => p.id === rookie)?.roleStatus, interim);
  advance('2027-12-10');
  reload();
  const done = state().talk!.roles!.at(-1)!;
  const thread = get({ kind: 'talkThread', who: person });
  console.log(interim, done.dressed, done.outcome, thread.name, thread.lines.map(m => m.text), 'Mood', base, moodOf(state(), rookie));
  assert.equal(thread.name, profile().name);
  assert.equal(thread.job, 'Player');
  assert.equal(done.outcome, deliver ? 'kept' : 'broken');
  const requestText = thread.lines.at(-1)!.text;
  if (deliver) {
    // Verify the player's reference independently against the ten boxes.
    for (const id of done.games) {
      const box = state().results[id]!;
      assert.ok(!box.trimmed);
      assert.ok(box.result.units?.some(u => u.seconds > 0 && u.ids.includes(rookie) && u.ids.includes('8478115')));
    }
    assert.match(requestText, /Pierre Engvall in all ten games/);
    const skip = save();
    const film = thread.filmOffer!;
    assert.equal(film.veteran, '8478115');
    const ask = () => call({ type: 'askFilm', player: rookie, key: film.key });
    ask();
    reload();
    assert.throws(ask);
    assert.equal(get({ kind: 'talkThread', who: person }).filmOffer, undefined);
    const veteran = get({ kind: 'talkThread', who: 'player:' + film.veteran });
    assert.equal(veteran.name, 'Pierre Engvall');
    const reply = veteran.lines.at(-1)!;
    assert.equal(reply.mine, false);
    assert.ok(veteran.lines.every(m => m.ai === null && !m.text.includes(requestText)));
    assert.ok(!JSON.stringify(socialPosts(state(), 100)).includes(reply.text));
    const answer = state().talk!.roles!.at(-1)!.partner!.asked!;
    assert.equal(typeof answer.yes, 'boolean');
    console.log('Shift review', veteran.name, answer, reply.text);
    const asked = save();
    reload(skip);
    assert.equal(state().talk!.roles!.at(-1)!.partner!.asked, undefined);
    assert.equal(get({ kind: 'talkThread', who: person }).filmOffer?.key, film.key);
    advance('2028-01-08');
    reload();
    const skipped = state();
    assert.equal(profile().film, undefined);
    reload(asked);
    const trial = profile().film!;
    assert.equal(trial.veteran, film.veteran);
    assert.equal(trial.run.games, 10);
    assert.equal(trial.since, undefined);
    advance('2028-01-08');
    reload();
    const later = profile().film!;
    assert.deepEqual(later.run, trial.run);
    assert.ok(later.since && later.since.games > 0);
    assert.deepEqual(state().stats, skipped.stats);
    assert.deepEqual(state().records, skipped.records);
    console.log('Shared ice', later);
    assert.equal(later.review, undefined); // An invitation alone never becomes a meeting.
    const choices = veteran.filmOptions!;
    assert.equal(choices.length, 2);
    const review = (player: string, key: string) => call({ type: 'reviewFilm', player, key });
    assert.throws(() => review(film.veteran, choices[0]!.key));
    for (const option of choices.slice().reverse()) {
      reload(asked);
      assert.equal(option.destination, rookie);
      const feed = socialPosts(state(), 100);
      review(film.veteran, option.key);
      assert.deepEqual(socialPosts(state(), 100), feed);
      reload();
      assert.throws(() => review(film.veteran, option.key));
      const meeting = profile().film!.review!;
      assert.ok(done.games.includes(meeting.game));
      assert.equal(meeting.after, undefined);
      const view = (who: string) => get({ kind: 'talkThread', who: 'player:' + who });
      assert.ok(view(rookie).lines.every(l => l.ai === null));
      assert.equal(view(rookie).filmOptions, undefined);
      console.log('Reviewed', option.label, view(rookie).lines.at(-1)!.text);
      advance('2028-01-08');
      reload();
      const compared = profile().film!.review!;
      assert.deepEqual(compared.after, later.since);
      assert.ok(compared.ready);
      const question = view(rookie).filmOptions![0]!;
      assert.equal(question.destination, film.veteran);
      review(rookie, question.key);
      reload();
      assert.throws(() => review(rookie, question.key));
      assert.ok(profile().film!.review!.checked);
      assert.ok(!profile().film!.review!.ready);
      assert.equal(view(rookie).filmOptions, undefined);
      for (const who of [rookie, film.veteran]) {
        const message = view(who).lines.at(-1)!;
        console.log(who, message.text);
        assert.ok(!message.mine && !message.ai && !JSON.stringify(socialPosts(state(), 100)).includes(message.text));
      }
      assert.deepEqual(state().stats, skipped.stats);
      assert.deepEqual(state().records, skipped.records);
    }
  } else assert.doesNotMatch(requestText, /Engvall/);
  assert.equal(moodOf(state(), rookie), base + (deliver ? 1 : -1));
  if (!deliver) assert.deepEqual(state().records, normal);
  assert.ok(thread.lines.every(m => m.ai === null && !JSON.stringify(socialPosts(state(), 100)).includes(m.text)));
  assert.equal(profile().roleOffer, undefined);

  // Follow him to the first year in which he can negotiate an extension.
  for (let summer = 0; summer < 2; summer++) {
    call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
    call({ type: 'lotteryReveal', all: true });
    call({ type: 'startDraft' });
    call({ type: 'draftAuto', on: true });
    call({ type: 'draftSim', until: 'end' });
    call({ type: 'autoContracts', on: true });
    call({ type: 'marketSim' });
    call({ type: 'nextSeason' });
    reload();
  }
  // His contract is in its last year. Talks open after this year's draft.
  assert.equal(profile().club, 'NYI');
  call({ type: 'autoContracts', on: false });
  call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
  call({ type: 'lotteryReveal', all: true });
  call({ type: 'startDraft' });
  call({ type: 'draftAuto', on: true });
  call({ type: 'draftSim', until: 'end' });
  reload();
  const row = get({ kind: 'contracts' }).expiring.find(p => p.id === rookie);
  console.log(state().season, done.outcome, row?.name, row?.mood);
  assert.ok(row);
  assert.equal(!!state().talk!.roles!.find(r => r.id === rookie && r.season === '2027-28')?.partner?.asked, deliver);
  const reviewed = state().talk!.roles!.find(r => r.id === rookie && r.season === '2027-28')?.partner?.review;
  assert.equal(Boolean(reviewed?.checked), deliver);
  assert.equal(row.mood, deliver ? 'Warm' : 'Cool');
  assert.equal(moodOf(state(), rookie), base + (deliver ? 1 : -1));
}
