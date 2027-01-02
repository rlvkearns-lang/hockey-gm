/**
 * The simulation worker: the only file that imports the stats sim (`simulateQuick`). It holds the
 * LeagueState and answers the messages in protocol.ts (`new`, `load`, `sim`, `setClub`, `get`), posting progress while a
 * sim runs and a trimmed view-model as the reply, so the main thread never holds the simulator or the state.
 *
 * The league file arrives in the first message (`init`): the page bundles it once. `createHandler` is a plain function
 * (the tests drive it directly, and the page's fallback runs it on the main thread when no worker can start, see
 * client.ts); the bottom of the file wires it to the worker's message port when this runs as a Web Worker.
 */
import type { CompsFile } from '@hockey/data';
import { rememberPublicPicks } from './social';
import { keepFront } from './front-page';
import { inboxView, readInbox } from './views-inbox';
import { holdDay } from './today';
import { privateLines } from './people-voice';
import { isRepeatedInterviewReply } from '@hockey/league/src/interviews';
import { isRepeatedRoleReply } from '@hockey/league/src/talk';
import { sendLook, handInLists, setRules, askScoutFor, askScoutMore, peopleOf, setAssistant, talkTo, withPeople, askWaive, toAsk, offersForPick, whatPickTakes, clean, interviewVoice, reviewFilm, askFilm, askCoach, promiseRole, checkInterview, interviewOptions, interviewTurn, lotteryShown, answerOfferTalk, askTalk, bestOffersFor, enableTrades, gmId, movingTalk, offersNow, proposeTalk, setBlock, threadOf, draftVoices, isThinLine, answerLetter, askScoutAbout, keepAi, markRead, withTalk, keepSaid, saidFor, advanceMarket, bid, buyOut, cancelSend, closeSeason, enableMarket, marketProblems, marketSim, offerTo, dealSay, letGo, sayBack, setAutoContracts, setQualify, signFreeAgent, withdrawBid, draftPick, sendScout, setSendFocus, draftSim, loadFromJson, newLeague, onClock, openSummer, revealLottery, saveToJson, setClub, setAutoScout, setDraftAuto, simUntil, nextGameDay, startNextSeason, type GameSlot, type CareersFile, type PicksFile, type ProspectsFile, type RecordsFile, type LeagueFile, type LeagueState } from '@hockey/league';
import { simulateQuick, type GameSimulator } from '@hockey/sim';
import type { FrontReply, TalkAiReply, TalkReply, SaidAiReply, AutoScoutReply, DraftReply, FromWorker, MarketReply, Request, ScratchReply, SendScoutReply, LookReply, SimReply, StarReply, ToWorker, TradeReply, ViewRequest } from './protocol';
import { draftOver, boxView, clubScheduleView, clubTags, dayView, home, standingsView, summary, summerStep, tickersView } from './views';
import { recordsView } from './views-records';
import { draftDayView } from './views-draft';
import { draftBoardView, prospectPanelView, prospectView, prospectsView, toggleStar } from './views-prospects';
import { chatFits } from './chat-voice';
import { loudAlerts, scoutsBack } from './loud';
import { peopleView, boardView, simAlerts, talkListView, talkThreadView } from './views-talk';
import { assetRow, cardOfDeal, dealCheck, saidLine, tradeTargets, tradesView } from './views-trade';
import { staffPageView, staffPickerView } from './views-staff';
import { offseasonView } from './views-growth';
import { buyOutCostView, contractsView, freeAgentsView } from './views-market';
import { linesView, playerCard, playerView, rosterView, scratch, tacticsView } from './views-club';
import { historyView } from './views-history';
import { playoffsView, statsView, teamStatsView } from './views-stats';

/** A line the draft page's band paints, and so marks heard: a scout's own line at the table, or while another team picks. */
const isBandLine = (m: { kind: string; from: string }): boolean => (m.kind === 'draft' || m.kind === 'near' || m.kind === 'gone') && m.from === 'them';

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);

/**
 * The GM on the clock with nobody of the class left to pick has nothing to do: the staff finish the draft and the summer (`closeSeason`), so the page
 * never strands him with an empty board.
 */
const unstick = (st: LeagueState): LeagueState => {
  const d = st.draft;
  if (d === undefined || d === null || draftOver(st) || d.at >= d.picks.length) return st;
  if (onClock(st)?.club !== st.userClub || d.auto) return st;
  return (st.prospects ?? []).some((p) => p.year === d.year && p.club === null) ? st : closeSeason(st);
};

/**
 * The scouts speak up when the GM's team is on the clock (`draftVoices`: nothing while auto is on, and it says nothing twice). The league's own draft steps call it; this call covers the steps it does
 * not (the staff's pick for him, which turns auto on and off again; auto turned off; the lottery turned over; a save loaded on the clock). A line counts as read only when the page has painted it in the
 * band (`talkHeard`): one made while he is on another page stays unread in Talk.
 */
const speak = (st: LeagueState): LeagueState => draftVoices(st);

/** A season that has just ended (the final played, growth on) is closed in the same step: the summer happens up to the draft, which stays open for the GM. */
const settle = (st: LeagueState): LeagueState => unstick(st.growth && st.phase === 'done' && st.offseason === null ? openSummer(st) : st);

export function createHandler(sim: GameSimulator = simulateQuick, initial: LeagueFile | null = null, initialCareers?: CareersFile, initialRecords?: RecordsFile, initialProspects?: ProspectsFile, initialComps?: CompsFile, initialPicks?: PicksFile) {
  let state: LeagueState | null = null;
  let file: LeagueFile | null = initial;
  let careers: CareersFile | undefined = initialCareers;
  let records: RecordsFile | undefined = initialRecords;
  let prospects: ProspectsFile | undefined = initialProspects;
  /** The past players for comps: the worker's own variable beside the state; never put into the state or a save. */
  let comps: CompsFile | null = initialComps ?? null;
  /** The traded picks of the next three drafts (a new game and an old save given trades start from them). */
  let picks: PicksFile | undefined = initialPicks;
  /** A save that has the market and no trades gets them (a summer's save without the market waits for the next season). */
  const withTrades = (st: LeagueState): LeagueState => (st.trade === undefined && st.market !== undefined ? enableTrades(st, picks) : st);
  const league = (): LeagueFile => {
    if (file === null) throw new Error('the league file has not arrived');
    return file;
  };
  const recordsOrThrow = (): RecordsFile => {
    if (records === undefined) throw new Error('the records file has not arrived');
    return records;
  };
  /** The lines a big alert has quoted: he has read them, so those stay the man's words when the talk is opened. */
  const quoted = new Set<number>();
  /** The summary after an advance, with what is worth stopping him for. */
  const stopFor = (before: LeagueState): ReturnType<typeof summary> => {
    const loud = loudAlerts(before, need());
    for (const a of loud) if (a.message !== undefined) quoted.add(a.message);
    return { ...summary(need()), ...(loud.length === 0 ? {} : { loud }) };
  };
  const need = (): LeagueState => {
    if (state === null) throw new Error('no game loaded: start a new game or load a save');
    return state;
  };

  function view(v: ViewRequest): unknown {
    switch (v.kind) {
      case 'clubs': return clubTags(league().clubs);
      case 'summary': return summary(need());
      case 'home': return home(need());
      case 'standings': return standingsView(need());
      case 'day': return dayView(need(), v.date);
      case 'clubSchedule': return clubScheduleView(need());
      case 'box': return boxView(need(), v.id);
      case 'save': return saveToJson(need());
      case 'roster': return rosterView(need(), v.club);
      case 'lines': return linesView(need(), v.club);
      case 'tactics': return tacticsView(need());
      case 'player': return playerView(need(), v.id, careers, records);
      case 'records': return recordsView(need(), recordsOrThrow(), careers);
      case 'playerCard': return playerCard(need(), v.id);
      case 'stats': return statsView(need(), v.query);
      case 'teamStats': return teamStatsView(need(), v.playoffs);
      case 'history': return historyView(need(), careers);
      case 'playoffs': return playoffsView(need());
      case 'offseason': return offseasonView(need());
      case 'draftBoard': return draftBoardView(need(), comps?.players);
      case 'draftDay': return draftDayView(need(), comps?.players);
      case 'prospects': return prospectsView(need(), v.club ?? need().userClub, comps?.players);
      case 'prospect': return prospectView(need(), v.id, comps?.players);
      case 'prospectPanel': return prospectPanelView(need(), v.id, comps?.players);
      case 'staff': return staffPageView(need(), comps?.players);
      case 'staffPicker': return staffPickerView(need(), v.scout, comps?.players);
      case 'tickers': return tickersView(need(), careers);
      case 'talkList': return talkListView(need());
      case 'inbox': return inboxView(need());
      case 'people': return peopleView(need());
      case 'board': return boardView(need());
      case 'talkThread': { const t = talkThreadView(need(), v.who, comps?.players); return quoted.size === 0 ? t : { ...t, lines: t.lines.map((l) => (quoted.has(l.id) ? { ...l, ai: null } : l)) }; }
      case 'contracts': return contractsView(need());
      case 'freeAgents': return freeAgentsView(need());
      case 'buyOutCost': return buyOutCostView(need(), v.player);
      case 'trades': return tradesView(need(), v.with);
      case 'tradeTargets': return tradeTargets(need(), v.team, v.assets);
      case 'dealCheck': return dealCheck(need(), v.deal);
    }
  }

  /** His newest message in his thread since `before` (a message said by this command), as the page shows it. */
  function newSaid(before: LeagueState, after: LeagueState, who: string): TradeReply['said'] {
    const from = before.talk?.next ?? 0;
    const m = threadOf(after, who).filter((x) => x.id >= from && x.from === 'them').pop();
    return m === undefined ? undefined : saidLine(after, m);
  }

  /** A week is the same days one at a time (the state is the one a single call gives), stopping after the day that leaves a new offer to the GM or brings a scout back from a look, so an offer is not gone before he sees it. */
  function simWeek(before: LeagueState, progress: (done: number, total: number) => void, archiveSpecialTeams: boolean): LeagueState {
    const first = nextGameDay(before);
    if (first === null) return before;
    const phase = before.phase;
    const known = new Set(offersNow(before).map((o) => o.id));
    // The Week's games, counted up front the way the one-call Week counts them: the unplayed games of the days it covers.
    const total = before.schedule.filter((s) => s.day >= before.day && s.day <= first + 6 && before.results[s.id] === undefined).length;
    let cur = before, done = 0;
    for (;;) {
      const d = nextGameDay(cur);
      if (d === null || d >= first + 7 || cur.phase !== phase) break;
      const base = done;
      const next = simUntil(cur, sim, 'day', (n) => { done = base + n; progress(done, Math.max(done, total)); }, { archiveSpecialTeams });
      if (next === cur) break;
      cur = next;
      if (offersNow(cur).some((o) => !known.has(o.id)) || scoutsBack(before, cur).length > 0) break;
    }
    return cur;
  }

  function run(msg: Request, progress: (done: number, total: number) => void): unknown {
    switch (msg.type) {
      case 'init': file = msg.file; careers = msg.careers; prospects = msg.prospects; records = msg.records; comps = msg.comps ?? null; picks = msg.picks; return null;
      case 'new': {
        quoted.clear();
        const old = msg.keep === true && state !== null ? state.clubs.find((c) => c.id === msg.club) : undefined;
        let next = newLeague(league(), msg.club, msg.seed, { injuries: msg.injuries === true, ...(msg.rules === undefined ? {} : { rules: msg.rules }), growth: true, careers, prospects, market: true, talk: true, people: true, trades: true, picks });
        if (old !== undefined) {
          // A later season's roster holds men the league file does not (rookies) and lacks men who retired: a slot naming a man the new league has is left to the coach, a scratch of him is dropped.
          const here = new Set(next.clubs.find((c) => c.id === msg.club)!.players.map((p) => p.id));
          const known = <T,>(x: T): T => (typeof x === 'string' ? ((here.has(x) ? x : '') as unknown as T) : Array.isArray(x) ? (x.map(known) as unknown as T) : x !== null && typeof x === 'object' ? (Object.fromEntries(Object.entries(x).map(([k, v]) => [k, known(v)])) as T) : x);
          next = setClub(next, msg.club, {
            lines: known(old.lines), units: known(old.units), goalie: old.goalie !== null && here.has(old.goalie) ? old.goalie : null,
            scratches: old.scratches.filter((id) => here.has(id)), tactics: old.tactics,
          });
          // Locks carry over as they were, never checked again: one the coach cannot honour (a scratched man) is kept and skipped, as mid-season.
          if (old.locks !== undefined && old.locks !== null) {
            const locks = Object.fromEntries(Object.entries(old.locks).filter(([, id]) => here.has(id)));
            next = { ...next, clubs: next.clubs.map((c) => (c.id === msg.club ? { ...c, locks } : c)) };
          }
        }
        state = next;
        return summary(state);
      }
      // A save made before the market gets it at once outside a summer (it opens with the market if the season has just ended); inside a summer, when the next season starts.
      case 'load': {
        quoted.clear();
        // An old save with scouts gets an empty `talk` (the league does not add it on loading); one that has it keeps it.
        state = speak(settle(handInLists(withTrades(enableMarket(withPeople(withTalk(loadFromJson(msg.json, file ?? undefined, careers, prospects))))))));
        return summary(state);
      }
      case 'nextSeason': {
        if (need().offseason === null) throw new Error('not the off-season: the season is still being played');
        const at = summerStep(need());
        if (at !== 'ready') throw new Error(at === 'resign' || at === 'fa' ? 'the summer is not finished' : 'the draft is not finished');
        // A team that cannot start the season is told why (the league's own check, in the page's words).
        if (need().market !== undefined) {
          const problems = marketProblems(need());
          if (problems.length > 0) throw new Error(problems.join(' · '));
        }
        state = withTrades(enableMarket(startNextSeason(need())));
        return summary(state);
      }
      case 'setClub': state = setClub(need(), msg.club, msg.patch); return summary(state);
      case 'scratch': {
        const r = scratch(need(), msg.player, msg.scratched);
        state = r.state;
        const reply: ScratchReply = { summary: summary(state), freed: r.freed, dressed: r.dressed };
        return reply;
      }
      case 'reviewFilm':
      case 'askFilm': {
        const st = need();
        const next = msg.type === 'askFilm' ? askFilm(st, msg.player, msg.key) : reviewFilm(st, msg.player, msg.key);
        if (next === st) throw new Error('Shift review unavailable');
        state = next;
        return summary(state);
      }
      case 'askCoach': {
        const st = need();
        const next = askCoach(st, msg.player, msg.key);
        if (next === st) throw new Error('The lineup has changed');
        state = next;
        return summary(state);
      }
      case 'promiseRole': {
        const st = need();
        const next = promiseRole(st, msg.player, msg.key);
        if (next === st) throw new Error('The lineup has changed');
        state = next;
        return;
      }
      case 'startDraft': {
        const st = need(), d = st.draft;
        if (d && !d.interviewsClosed && !d.done && d.at === 0 && lotteryShown(d) === d.lottery.length) {
          state = { ...st, draft: { ...d, interviewsClosed: true } };
        }
        return summary(state!);
      }
      case 'privateLines': return privateLines(need(), msg.who, msg.skip);
      case 'interviewVoice': return interviewVoice(need(), msg.prospect, msg.key);
      case 'interviewRepeat': return isRepeatedInterviewReply(need(), msg.prospect, msg.key, msg.k, msg.text);
      case 'interviewOptions': return interviewOptions(need(), msg.prospect, msg.key);
      case 'interview': {
        const st = need();
        if (st.draft?.interviewsClosed || st.draft?.done || (st.draft?.at ?? 0) > 0) throw new Error('Draft underway');
        const next = msg.check ? checkInterview(st, msg.prospect, msg.key)
          : interviewTurn(st, msg.prospect, msg.key, msg.choice, msg.generated);
        if (next === st) throw new Error('Question no longer available');
        const panel = prospectPanelView(next, msg.prospect, comps?.players);
        state = next;
        return panel;
      }
      case 'star': {
        state = toggleStar(need(), msg.prospect);
        const reply: StarReply = { starred: state.starred?.includes(msg.prospect) === true };
        return reply;
      }
      case 'sendScout': {
        const held = need();
        // A man already on the list stays there; any other refusal (no such prospect) is a real error.
        try { state = sendScout(held, msg.prospect, msg.focus); } catch (e) { if (!(e instanceof Error) || e.message !== 'already sent') throw e; }
        const reply: SendScoutReply = { sent: state!.sent?.includes(msg.prospect) === true };
        return reply;
      }
      case 'look': {
        let refused: string | undefined;
        try { state = speak(sendLook(need(), msg.prospect)); } catch (e) { refused = e instanceof Error ? e.message : 'Not done'; }
        const reply: LookReply = { summary: summary(need()), ...(refused === undefined ? {} : { refused }) };
        return reply;
      }
      case 'setSendFocus': case 'cancelSend': {
        // Not on the list (no trip to change) is a real error: the league says `not sent`.
        state = msg.type === 'cancelSend' ? cancelSend(need(), msg.prospect) : setSendFocus(need(), msg.prospect, msg.focus);
        const reply: SendScoutReply = { sent: state.sent?.includes(msg.prospect) === true };
        return reply;
      }
      case 'rules': { state = setRules(need(), msg.change); return summary(state); }
      case 'autoScout': {
        state = setAutoScout(need(), msg.on);
        const reply: AutoScoutReply = { auto: state.autoScout !== false };
        return reply;
      }
      case 'saidAi': {
        const before = need();
        state = keepSaid(before, msg.prospect, msg.k, msg.text);
        // The panel's note is his letter when the letter was written from these facts: the words are kept on it too (silently refused when they were not).
        const letter = (state.talk?.messages ?? []).filter((m) => m.from === 'them' && m.prospect?.id === msg.prospect && m.k === msg.k && (m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply')).pop();
        // A scout's "not much to tell you" stays as he said it.
        if (letter !== undefined && !isThinLine(letter.text)) state = keepAi(state, letter.id, msg.k, msg.text);
        const reply: SaidAiReply = { kept: saidFor(state, msg.prospect, msg.k) !== null };
        return reply;
      }
      case 'talkRead': {
        state = markRead(need(), msg.who);
        const reply: TalkReply = { summary: summary(state) };
        return reply;
      }
      case 'inboxRead': {
        let next = need();
        if (msg.all === true) for (const t of inboxView(next).items) if (t.who !== undefined && t.unread) next = markRead(next, t.who);
        state = readInbox(next, msg.all === true ? inboxView(next).items.map((i) => i.id) : msg.ids);
        const reply: TalkReply = { summary: summary(state) };
        return reply;
      }
      case 'front': {
        const before = need();
        state = keepFront(before, msg.key, clean(msg.head), clean(msg.deck));
        const reply: FrontReply = { kept: state !== before };
        return reply;
      }
      case 'talkHeard': {
        // The band painted these lines: they are read (only the scouts' own `draft`, `near` and `gone` lines, only those not read yet).
        const held = need(), t = held.talk, ids = new Set(msg.ids);
        if (t !== undefined && t.messages.some((m) => ids.has(m.id) && isBandLine(m) && m.read !== true)) {
          state = { ...held, talk: { ...t, messages: t.messages.map((m) => (ids.has(m.id) && isBandLine(m) && m.read !== true ? { ...m, read: true as const } : m)) } };
        }
        const reply: TalkReply = { summary: summary(need()) };
        return reply;
      }
      case 'talkAi': {
        const held = need();
        const line = held.talk?.messages.find((m) => m.id === msg.msg);
        state = quoted.has(msg.msg) || (line?.kind === 'chat' && !chatFits(line, clean(msg.text))) ? held : keepAi(held, msg.msg, msg.k, msg.text);
        const reply: TalkAiReply = { kept: state !== held };
        if (!reply.kept && isRepeatedRoleReply(held, msg.msg, msg.k, msg.text)) reply.repeated = true;
        return reply;
      }
      case 'talkAuto': state = setAssistant(need(), msg.on); return { summary: summary(state) } satisfies TalkReply;
      case 'talkAnswer': case 'talkAsk': case 'talkSay': {
        const before = need();
        let refused: string | undefined, who: string | undefined;
        try {
          if (msg.type === 'talkAnswer') state = answerLetter(before, msg.msg, msg.key as 'again' | 'noted');
          else if (msg.type === 'talkSay') state = msg.who.startsWith('gm:') ? sayBack(before, msg.who, msg.key) : msg.who.startsWith('player:') || msg.who.startsWith('coach:') ? talkTo(before, msg.who, msg.key) : askScoutMore(before, msg.who, msg.key);
          else if (peopleOf(before) !== undefined) { const r = askScoutFor(before, msg.prospect); state = r.st; who = r.who; }
          else { state = askScoutAbout(before, msg.prospect); who = state.talk!.messages[state.talk!.messages.length - 1]!.who; }
        } catch (e) {
          // The league says no in a few plain words (a plain `Error`); nothing changed. Anything else is a bug and goes up.
          if (!(e instanceof Error) || Object.getPrototypeOf(e) !== Error.prototype) throw e;
          refused = e.message;
          state = before;
        }
        const reply: TalkReply = { summary: summary(state!), ...(refused === undefined ? {} : { refused }), ...(who === undefined ? {} : { who }) };
        return reply;
      }
      case 'draftPick': case 'draftSim': case 'draftAuto': case 'draftStaffPick': case 'lotteryReveal': {
        const before = need();
        if (before.draft === undefined || before.draft === null) throw new Error('there is no draft');
        let st = revealLottery(before, before.draft.lottery.length);
        let refused: string | undefined;
        let staffPick: string | undefined;
        if (msg.type === 'lotteryReveal') st = revealLottery(before, msg.all === true ? before.draft.lottery.length : (before.draft.shown ?? 0) + 1);
        else if (msg.type === 'draftAuto') st = setDraftAuto(st, msg.on);
        else if (msg.type === 'draftSim') st = unstick(draftSim(st, msg.until));
        else if (msg.type === 'draftStaffPick') {
          // The clock ran out: one pick by the staff for his team, the way auto draft makes it (auto goes on for that one pick and back to what it was).
          const d = st.draft!;
          if (draftOver(st) || onClock(st)?.club !== st.userClub || d.auto) refused = 'his team is not on the clock';
          else {
            const at = d.at;
            st = unstick(setDraftAuto(draftSim(setDraftAuto(st, true), 'next'), false));
            const k = draftDayView(st, comps?.players)?.picks[at];
            staffPick = k?.prospect?.name;
          }
        }
        else {
          // A pick the league refuses (not his turn, the man is gone) changes nothing; a draft already over shows the board as it is; any other error is a real one.
          try { st = unstick(draftPick(st, msg.prospect)); } catch (e) {
            const why = e instanceof Error ? e.message : String(e);
            if (/ are on the clock, not |is not available$/.test(why)) refused = why;
            else if (why !== 'the draft is over') throw e;
            st = before;
          }
        }
        // The GM on the clock: his scouts speak (after the staff's own pick has put auto back, and after he turns it off).
        state = speak((st.draft?.at ?? 0) > before.draft.at ? rememberPublicPicks(st, before) : st);
        const reply: DraftReply = { summary: summary(state), board: draftBoardView(state, comps?.players), ...(refused === undefined ? {} : { refused }), ...(staffPick === undefined ? {} : { staffPick }) };
        return reply;
      }
      case 'offerResign': case 'talkResign': case 'letGo': case 'qualify': case 'buyOut': case 'bid': case 'withdrawBid': case 'autoContracts': case 'marketNext': case 'marketSim': case 'signFreeAgent': {
        const before = need();
        let refused: string | undefined;
        try {
          switch (msg.type) {
            case 'offerResign': state = offerTo(before, msg.player, msg.terms, msg.clause); break;
            case 'talkResign': state = dealSay(before, msg.player, msg.say); break;
            case 'letGo': state = letGo(before, msg.player); break;
            case 'qualify': state = setQualify(before, msg.player, msg.on); break;
            case 'buyOut': state = buyOut(before, msg.player); break;
            case 'bid': state = bid(before, msg.player, msg.terms, msg.clause); break;
            case 'withdrawBid': state = withdrawBid(before, msg.player); break;
            case 'autoContracts': state = setAutoContracts(before, msg.on); break;
            case 'signFreeAgent': state = signFreeAgent(before, msg.player); break;
            case 'marketNext': case 'marketSim': {
              // Only a summer with the re-signing window or free agency open has anything to advance.
              const step = before.market?.step;
              if (before.offseason === null || (step !== 'resign' && step !== 'fa')) throw new Error('Nothing to advance');
              // One press is one day (the last day of the re-signing window closes it); `marketSim` plays the whole summer.
              state = msg.type === 'marketNext' ? advanceMarket(before) : marketSim(before);
              break;
            }
          }
        } catch (e) {
          // The league says no in plain words (a plain `Error`); nothing changed. Anything else (a `TypeError`, a `RangeError`) is a bug, not a refusal: it goes up.
          if (!(e instanceof Error) || Object.getPrototypeOf(e) !== Error.prototype) throw e;
          refused = e.message;
          state = before;
        }
        const reply: MarketReply = { summary: msg.type === 'marketNext' || msg.type === 'marketSim' ? stopFor(before) : summary(state!), contracts: contractsView(state!), freeAgents: freeAgentsView(state!), ...(refused === undefined ? {} : { refused }) };
        return reply;
      }
      case 'pickDeals': case 'proposeTrade': case 'whatItTakes': case 'askWaive': case 'whoMoving': case 'findTrade': case 'answerOffer': case 'tradeBlock': {
        const before = need();
        let withTeam: string | null = null;
        const extra: Partial<TradeReply> = {};
        try {
          switch (msg.type) {
            case 'proposeTrade': {
              withTeam = msg.deal.to;
              if (toAsk(before, msg.deal).length > 0) throw new Error('Ask him first');
              const r = proposeTalk(before, msg.deal);
              state = r.state;
              extra.yes = r.answer.yes;
              const said = newSaid(before, state, gmId(msg.deal.to));
              if (said !== undefined) extra.said = said;
              if (!r.answer.yes) {
                if (r.answer.counter !== undefined) extra.counter = assetRow(before, r.answer.counter, before.userClub);
                // A rule's no, or a no he did not say in words: the reason is all there is to show.
                if (said === undefined) extra.refused = r.answer.reason;
              }
              break;
            }
            case 'whatItTakes': {
              withTeam = before.clubs.find((c) => c.players.some((p) => p.id === msg.player))?.id ?? null;
              const r = askTalk(before, msg.player, msg.keep);
              state = r.state;
              extra.yes = Array.isArray(r.packages);
              const said = newSaid(before, state, withTeam === null ? '' : gmId(withTeam));
              if (said !== undefined) extra.said = said;
              if (Array.isArray(r.packages)) extra.packages = r.packages.map((d) => cardOfDeal(before, d));
              else if (said === undefined) extra.refused = r.packages;
              break;
            }
            case 'askWaive': {
              withTeam = msg.to;
              const r = askWaive(before, msg.player, msg.to);
              state = r.state;
              const man = before.clubs.find((c) => c.id === before.userClub)?.players.find((p) => p.id === msg.player);
              const last = threadOf(state, 'player:' + msg.player).filter((m) => m.from === 'them').pop();
              extra.waive = { id: msg.player, name: man?.name ?? '', yes: r.yes, text: last?.ai ?? last?.text ?? '' };
              break;
            }
            case 'pickDeals': {
              state = before;
              const pick = { kind: 'pick' as const, ...msg.pick };
              const his = before.trade?.picks.some((k) => k.owner === before.userClub && k.year === pick.year && k.round === pick.round && k.original === pick.original) === true;
              const r = his ? offersForPick(before, pick) : whatPickTakes(before, pick);
              if (Array.isArray(r)) extra.packages = r.map((d) => cardOfDeal(before, d)); else extra.refused = r;
              break;
            }
            case 'whoMoving': {
              withTeam = msg.team;
              state = movingTalk(before, msg.team);
              const said = newSaid(before, state, gmId(msg.team));
              if (said !== undefined) {
                extra.said = said;
                const men = threadOf(state, gmId(msg.team)).find((x) => x.id === said.id)?.men;
                if (men !== undefined) extra.men = men.map((x) => ({ ...x }));
              }
              break;
            }
            case 'findTrade': {
              state = before;
              extra.found = bestOffersFor(before, msg.assets).map((o) => ({ team: o.club, teamName: before.clubs.find((c) => c.id === o.club)?.name ?? o.club, card: cardOfDeal(before, o.deal) }));
              break;
            }
            case 'answerOffer': {
              const offer = offersNow(before).find((o) => o.id === msg.offer);
              withTeam = offer?.from ?? null;
              if (msg.accept && offer !== undefined && toAsk(before, offer.deal).length > 0) throw new Error('Ask him first');
              state = answerOfferTalk(before, msg.offer, msg.accept);
              const said = msg.accept && withTeam !== null ? newSaid(before, state, gmId(withTeam)) : undefined;
              if (said !== undefined) extra.said = said;
              break;
            }
            case 'tradeBlock': state = setBlock(before, msg.player, msg.on); break;
          }
        } catch (e) {
          // The league says no in plain words (a rule, a stale offer, a team that is not there); nothing changed. Anything else is a bug and goes up.
          if (!(e instanceof Error) || Object.getPrototypeOf(e) !== Error.prototype) throw e;
          delete extra.said; delete extra.yes; delete extra.waive; delete extra.counter; delete extra.packages;
          extra.refused = e.message;
          state = before;
        }
        // A trade at the draft may put his team on the clock: his scouts speak.
        if (state !== before && state!.draft?.interviewsClosed) state = speak(state!);
        const now = state!;
        const open = withTeam !== null && withTeam !== now.userClub && now.clubs.some((c) => c.id === withTeam) ? withTeam : null;
        const reply: TradeReply = { summary: summary(now), trades: tradesView(now, open), ...extra };
        return reply;
      }
      case 'get': return view(msg.view);
      case 'sim': {
        const before = need();
        if (before.offseason !== null) throw new Error('off-season: start the next season first');
        const t0 = now();
        const played0 = Object.keys(before.results).length;
        const archiveSpecialTeams = msg.archiveSpecialTeams === true;
        state = settle(msg.stop === 'week' ? simWeek(before, progress, archiveSpecialTeams) : simUntil(before, sim, msg.stop, progress, { archiveSpecialTeams }));
        const reply: SimReply = { summary: stopFor(before), played: Object.keys(state.results).length - played0, ms: Math.round(now() - t0) };
        const alerts = simAlerts(before, state);
        if (alerts.injuries?.length || alerts.offers.length || alerts.talks.length) reply.alerts = alerts;
        if (msg.stop === 'nextUserGame') {
          // The user's game this stop played: the latest of his that has a result now and had none before.
          let game: GameSlot | undefined;
          for (const s of state.schedule) {
            if ((s.home !== state.userClub && s.away !== state.userClub) || state.results[s.id] === undefined || before.results[s.id] !== undefined) continue;
            if (game === undefined || s.day >= game.day) game = s;
          }
          if (game !== undefined) {
            reply.game = game.id;
            // His game was the day's last: the league has moved to the next day, the page stays on the day of his game.
            if (state.day > game.day) { holdDay(state, game.day); reply.summary = summary(state); }
          }
        }
        return reply;
      }
    }
  }

  return {
    /** The current state (tests only; never posted). */
    state: (): LeagueState | null => state,
    /** The past players file the worker holds (tests only; nothing reads it yet). */
    comps: (): CompsFile | null => comps,
    handle(msg: ToWorker, post: (m: FromWorker) => void): void {
      try {
        const data = run(msg, (done, total) => post({ type: 'progress', id: msg.id, done, total }));
        post({ type: 'reply', id: msg.id, ok: true, data });
      } catch (e) {
        post({ type: 'reply', id: msg.id, ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    },
  };
}

// Running as a Web Worker: answer messages from the page.
type Port = { postMessage(m: unknown): void; addEventListener(t: 'message', f: (e: MessageEvent<ToWorker>) => void): void };
const scope = globalThis as unknown as Partial<Port> & { document?: unknown; importScripts?: unknown };
if (scope.document === undefined && typeof scope.importScripts === 'function' && typeof scope.postMessage === 'function') {
  const port = scope as Port;
  const handler = createHandler();
  port.addEventListener('message', (e) => handler.handle(e.data, (m) => port.postMessage(m)));
}
