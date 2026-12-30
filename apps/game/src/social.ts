/**
 * The social ticker's posts: a pure function from the save (its news list, game records and, in the summer, the
 * off-season summary) to short posts by eight invented accounts. A post states what happened in the sim and reacts to
 * it; it never puts words in a real person's mouth. Which account speaks, and which of its wordings, comes from a seeded
 * stream on the item's id and the save's seed. A few draft-night predictions stay on the record across seasons.
 */
import { calendarDate, careerBaseFrom, draftYear, isRealProspect, publicRank, TUNING, type CareersFile, type GameSlot, type LeagueState, type NewsItem } from '@hockey/league';
import { listOf } from '@hockey/league/src/trade';
import { gamesOf } from '@hockey/league/src/potential';
import { addDays, splitClub } from './format';
import { fightCount } from './penalty-words';
import type { SocialPost } from './protocol';
import { draftLines } from './views-draft';

export type Kind =
  | 'win' | 'otWin' | 'blowoutWin' | 'loss' | 'otLoss' | 'blowoutLoss' | 'pWin' | 'pLoss' | 'pOtWin' | 'pOtLoss' | 'pAdvance' | 'pOut'
  | 'star' | 'hatTrick' | 'bigNight' | 'shutout' | 'winStreak' | 'loseStreak'
  | 'fight' | 'brawl' | 'ejection' | 'penaltyShot' | 'pimMark'
  | 'milestone' | 'clinch' | 'eliminated' | 'seriesWon' | 'seriesLost' | 'champion' | 'retire' | 'rookie'
  | 'lotteryFirst' | 'lotteryUp' | 'pick' | 'trade';

/**
 * An account: a handle, a temperament and, for each kind it speaks about, at least four wordings ({tokens} are filled in;
 * a wording whose token the record cannot supply, such as {sv}, is skipped). The p- kinds are playoff games: no points,
 * no standings, no season to come; pAdvance and pOut are the game that ended a series (the winner moves on, the loser is out).
 */
export type Voice = { handle: string; temperament: string; says: Partial<Record<Kind, string[]>> };

export const VOICES: Voice[] = [
  { handle: '@BlueLineBanter', temperament: 'analyst, dry', says: {
    lotteryFirst: ['The {t} win the lottery. First pick of the draft is theirs.', 'Lottery: the {t} move to the first pick.', 'The {t} will select first overall.', 'First overall belongs to the {t} after the lottery.'],
    pick: ['{n} overall: the {t} select {p}, {pos}.', 'The {t} choose {p} ({pos}) with the {n} pick.', '{p}, {pos}, goes {n} to the {t}.', 'Selection: {p} to the {t}, {n} overall.'],
    win: ['{t} {w}, {o} {l}. Two points, no complaints.', 'The {t} beat the {o} {w}-{l}. Competent, as advertised.', '{w}-{l} over the {o}. The {t} did what was expected.', 'Win for the {t}, {w}-{l}. Nothing to fix.'],
    loss: ['The {t} lost {w}-{l} to the {o}. A routine defeat.', 'The {t} were beaten {w}-{l} by the {o}. Not their night.', '{w}-{l} to the {o}. The standings will notice.', 'No points for the {t}. {o} {w}, {t} {l}.'],
    otLoss: ['{t} lose {w}-{l} to the {o} in {how}. One point, a consolation.', '{o} {w}, {t} {l} in {how}. A point is a point.', 'Lost in {how}, {w}-{l}. The {t} take one point from the {o} game.', 'A {w}-{l} loss in {how} for the {t}. Half a result.'],
    pWin: ['Round {r}, game {gm}: the {t} beat the {o} {w}-{l}.', '{t} {w}, {o} {l}. A solid playoff night.', 'The {t} take game {gm} {w}-{l}. Round {r} goes on.', 'Playoff win over the {o}, {w}-{l}. Clean enough.'],
    pOtWin: ['Game {gm} to the {t} in {how}, {w}-{l}.', '{t} {w}, {o} {l} in {how}. Tight playoff hockey.', 'The {t} win in {how}, {w}-{l}. Round {r} goes on.', 'A {w}-{l} win in {how} over the {o}. Narrow margins.'],
    pAdvance: ['The {t} beat the {o} {w}-{l}{ot} and take round {r}.', '{t} {w}, {o} {l}{ot}. Round {r} is theirs.', 'Game {gm} to the {t}, {w}-{l}{ot}. The series is won.', 'A {w}-{l} win{ot} closes it out. The {t} advance.'],
    pOtLoss: ['{o} {w}, {t} {l} in {how}. Narrow margins.', 'The {t} lose game {gm} in {how}, {w}-{l}.', 'Game {gm} goes to the {o} in {how}, {w}-{l}.', 'A {w}-{l} loss in {how}. Round {r} is not easy.'],
    shutout: ['{p} shuts out the {o}. The {c} defence helped.', 'Shutout for {p} and the {c}. The {o} did not score.', '{p}: shutout against the {o}. Plain and simple.', 'The {o} score none. {p} and the {c} take it.'],
    clinch: ['The {t} clinch a playoff place. Planned for, then delivered.', 'Clinched: the {t} are in. The rest is seeding.', 'The {t} are in the playoffs. The question is where.', 'A playoff place for the {t}, now official.'],
  } },
  { handle: '@SinBinSally', temperament: 'fan, loud', says: {
    fight: ['{p} drops the gloves!! The {t} and the {o} are going at it!', 'FIGHT! {p} is in one, and the {t} game against the {o} just got loud!', 'Gloves off! {p} fights in the {t} game!!', '{p} drops them! This game just got a lot more fun!'],
    brawl: ['{n} FIGHTS in the {t} game against the {o}!! Absolute chaos!', '{n} fights in one game!! The {t} and the {o} hate each other!', 'Fight after fight! {n} of them in the {t} game!!', '{n} fights tonight!! What a game!'],
    ejection: ['{p} is thrown out of the game!! The {t} and the {o} are heated!', 'EJECTED! {p} is sent off in the {t} game against the {o}!!', '{p} is gone for the night!! Ejected!', '{p} gets tossed from the {t} game!!'],
    penaltyShot: ['{p} SCORES on a penalty shot for the {c}!!', 'PENALTY SHOT GOAL! {p} puts it away for the {c}!!', '{p} beats the goalie one-on-one on a penalty shot!!', 'Penalty shot, and {p} buries it for the {c}!!'],
    pimMark: ['{p} hits 100 penalty minutes!! Pure grit!', '100 minutes in the box for {p}!! Respect!', '{p} has spent 100 minutes in the box!! Legend!', '{p} reaches 100 penalty minutes!! Every team needs one!'],
    win: ['{t} WIN {w}-{l}!! Take that, {o}!', '{w}-{l} over the {o}!! Loudest building in the league!', 'WHAT A WIN! {t} {w}, {o} {l}! Two more points!', 'That is how you beat the {o}! {w}-{l} {t}!'],
    otWin: ['The {t} beat the {o} {w}-{l} in {how}!! My heart!', 'WON IN {how}!! {t} {w}, {o} {l}!', 'The {t} steal it from the {o} in {how}, {w}-{l}! Unreal!', 'Huge win. {t} {w}, {o} {l} in {how}!'],
    blowoutWin: ['{t} {w}, {o} {l}!!! Absolute demolition!', '{w}-{l}! The {t} ran the {o} out of the building!', 'Not even close. {t} {w}, {o} {l}!', 'A beatdown! {w}-{l} over the {o}!'],
    pWin: ['{t} WIN game {gm}!! {w}-{l} over the {o}!', 'PLAYOFF WIN! {t} {w}, {o} {l}!!', 'Take that, {o}! {t} win game {gm}, {w}-{l}!', 'Game {gm} belongs to the {t}! {w}-{l}!'],
    pAdvance: ['{t} WIN {w}-{l}{ot} and the {o} are DONE!! On to the next round!', 'Game {gm} belongs to the {t}!! {w}-{l}{ot} and they ADVANCE!', 'That is the series! {t} {w}, {o} {l}{ot}!!', 'The {t} close out the {o}, {w}-{l}{ot}! Round {r} is ours!'],
    pOtWin: ['The {t} win game {gm} in {how}!! {w}-{l}!', '{w}-{l} in {how}! The {t} beat the {o}!', 'Game {gm} to the {t} in {how}, {w}-{l}! My heart!', '{t} {w}, {o} {l} in {how}! Unreal!'],
    hatTrick: ['{p} with a hat trick for the {c}!! Hats everywhere!', 'A hat trick for {p} against the {o}!! Legend!', '{p}!! Three goals! The {c} have a star on their hands!', 'Hats off to {p}. Three goals against the {o}.'],
    bigNight: ['{p} scores {g} against the {o}!! Absurd!', '{g} in one game for {p}!! Absolutely nuts!', '{p} with {g} for the {c}. The {o} had no answer.', '{g}!! {p} will not forget this one!'],
    winStreak: ['{n} STRAIGHT for the {t}!! Do not stop now!', 'The {t} have won {n} in a row!! Believe!', '{n} wins on the bounce! The {t} fever is real!', 'Nobody beats the {t} right now. {n} straight!'],
    champion: ['The {c} ARE CHAMPIONS!!! What a season!', 'The {c} win the title!! I am crying!!', 'CHAMPIONS! The {c} take the title!!', 'The {c} win it all! Best night of the year!'],
  } },
  { handle: '@FourthLineGrind', temperament: 'fan, loves depth players', says: {
    lotteryUp: ['The {t} move up to {n} in the lottery.', 'Lottery: the {t} now hold the {n} pick.', 'Up to {n}: the {t} gain places in the draft order.', 'The {t} climb to {n} in the order.'],
    pick: ['The {t} take {p}, {pos}, with the {n} pick.', '{p} is picked {n} overall by the {t}.', 'Another name for the {t}: {p}, {pos}, {n} overall.', 'Round {r}: {p}, {pos}, to the {t}.'],
    fight: ['{p} dropped the gloves tonight. Somebody has to do it.', '{p} fights in the game against the {o}. Respect to the men who do it.', 'A fight in the {t} game: {p}. The room will like that.', 'Fight night for {p} in the {t} game against the {o}.'],
    pimMark: ['{p} reaches 100 penalty minutes. Pays the price every night.', '100 penalty minutes for {p}. Somebody has to stand up for the room.', '{p}: 100 penalty minutes. The work nobody counts.', '{p} is at 100 penalty minutes. The room knows what that means.'],
    star: ['{p} was the first star for the {c} against the {o}.', 'First star: {p}. Give the {c} their due.', '{p} led the night for the {c}. First star, and earned.', 'Top spot in the three stars goes to {p} of the {c}.'],
    milestone: ['{p} reaches {f}. Good for him, good for the room.', '{p}: {f}. A quiet season of work pays off.', '{f} for {p}. The guys who do it every night.', '{p} reaches {f}. Give him a hand.'],
    retire: ['{p} is done at {a}. Thank you for the shifts.', '{p} retires at {a}. A career built on showing up.', 'Hanging them up: {p}, {a}. The room will miss him.', '{p} calls it a career at {a}. Well played.'],
    rookie: ['New man on the roster: {p}, {a}. Ready to earn it.', '{p} joins the {t} at {a}. Show him the ropes.', 'Welcome {p}, {a}, to the {t}.', 'The {t} sign {p}, {a}. Every roster needs new legs.'],
  } },
  { handle: '@PuckOverGlass', temperament: 'pessimist', says: {
    trade: [
      '{kept} to the {b} for {back}. Why did the {a} have to keep salary too?',
      'The {a} gave up {sent} for {back} from the {b}? I would have held out.',
      'The {b} get {sent}. The {a} get {back}. I like the {b} side better.',
      'The {a} sent {sent} to the {b}. Would you settle for {back}?',
      '{sent} to the {b}, {back} to the {a}. I have my doubts.',
    ],
    fight: ['{p} fights in the {t} game against the {o}. That cannot end well.', 'A fight in the {t}-{o} game, {p} in the middle of it. Of course.', '{p} drops the gloves. The game is already a mess.', 'Fighting major for {p}. The {t} game is getting ugly.'],
    ejection: ['{p} is ejected. The {c} will miss him, and so will the bench.', '{p} gets thrown out. That will not help the {c}.', 'Ejected: {p}. The {c} do themselves no favours.', 'The {c} lose {p} to an ejection. Of course.'],
    loss: ['The {t} lose {w}-{l} to the {o}. Of course they do.', '{o} {w}, {t} {l}. I saw that coming.', 'Lost to the {o}, {w}-{l}. The wheels are never far off.', '{w}-{l} loss. The {t} found a new way to disappoint.'],
    blowoutLoss: ['{o} {w}, {t} {l}. Embarrassing.', 'Lost by {m} to the {o}. Nobody is surprised.', '{w}-{l}. This is what the {t} look like when it goes wrong.', 'A {m}-goal loss to the {o}. Pack it in.'],
    pLoss: ['The {t} lose game {gm} {w}-{l}. Of course they do.', '{o} {w}, {t} {l}. Round {r} is not going well.', 'Lost game {gm} to the {o}, {w}-{l}. I saw that coming.', 'The {t} fall {w}-{l}. Another game, another loss.'],
    pOut: ['The {t} lose game {gm} {w}-{l}{ot} and the series. That is that.', '{o} {w}, {t} {l}{ot}. Season over.', 'Out in round {r}: lost {w}-{l}{ot} to the {o}.', 'The {t} are done. {o} {w}, {t} {l}{ot}.'],
    pOtLoss: ['{o} {w}, {t} {l} in {how}. Of course.', 'Lost game {gm} in {how}, {w}-{l}. That one stings.', 'The {t} lose in {how}, {w}-{l}. Always the way.', 'Lost to the {o} in {how}, {w}-{l}. Painful.'],
    winStreak: ['{n} wins in a row for the {t}. The fall comes next.', 'The {t} have won {n} straight. It cannot last.', '{n} straight wins. Enjoy it, the regression is coming.', 'A {n}-game winning run. I will believe it when it survives a bad week.'],
    loseStreak: ['The {t} are winless in {n}. It is what it is.', '{n} games without a win. Grim.', 'Winless in {n} for the {t}. Brace yourselves.', '{n} straight without a win. The season is slipping.'],
    eliminated: ['The {t} are out of playoff contention. As predicted.', 'Eliminated. The {t} season is over in all but name.', 'No playoffs for the {t}. Surprises nobody.', 'Out of contention. The {t} have time to rest.'],
    seriesLost: ['The {t} lose the series {sc} to the {o}. Predictable.', 'Out in round {r}, {sc} to the {o}. That is that.', 'The {o} take the series {sc}. The {t} fall short again.', 'The season ends in round {r}. The {t} lose {sc}.'],
  } },
  { handle: '@RinkRatRadio', temperament: 'radio host', says: {
    trade: [
      'The {b} get {sent} for a {pick}. Would you take the pick if you ran the {a}?',
      'The {a} trade {sent} to the {b} for {back}. Who wins that one?',
      '{sent} to the {b}, {back} to the {a}. Which side are you taking?',
      'The {b} get {sent} from the {a} for {back}. Would you pay that?',
      'Would you trade {sent} for {back}? The {a} just did it with the {b}.',
    ],
    lotteryFirst: ['The {t} win the draft lottery and the first pick.', 'Lottery result: the {t} pick first.', 'First pick of the draft goes to the {t}.', 'The {t} come out of the lottery with the first pick.'],
    lotteryUp: ['The {t} move up to {n} in the draft lottery.', 'Lottery result: the {t} now pick {n}.', 'Up to {n} for the {t} after the lottery.', 'The {t} jump to {n} in the order.'],
    pick: ['With the {n} pick, the {t} select {p}, {pos}.', 'The {t} take {p}, {pos}, {n} overall.', '{n} overall: the {t} select {p}.', 'Round {r}: the {t} select {p}, {pos}.'],
    brawl: ['Final from the {t} game against the {o}: {n} fights and a lot of penalty minutes.', '{n} fights in the {t}-{o} game. The referees had a busy night.', 'The {t} and the {o} fought {n} times tonight.', 'A rough one: {n} fights in the {t} game against the {o}.'],
    penaltyShot: ['A penalty shot, and {p} puts it away for the {c}.', 'Penalty shot goal for {p} of the {c} against the {o}.', '{p} scores on the penalty shot. The {c} take the goal.', 'The penalty shot goes to {p}, and it goes in. {c} goal.'],
    star: ['Your first star tonight: {p}, {c}.', 'And the first star goes to {p} of the {c}.', '{p} takes first star honours in the {c} game against the {o}.', 'Star of the night against the {o}: {p}, {c}.'],
    pWin: ['Playoff hockey: the {t} win game {gm} against the {o}, {w}-{l}.', 'Final from round {r}: {t} {w}, {o} {l}.', 'The {t} take game {gm}, {w}-{l}.', 'Game {gm} goes to the {t}, {w}-{l} over the {o}.'],
    pLoss: ['The {o} take game {gm}, {w}-{l} over the {t}.', 'Final from round {r}: {o} {w}, {t} {l}.', 'Game {gm} goes the wrong way for the {t}, {w}-{l}.', 'The {t} fall {w}-{l} to the {o} in game {gm}.'],
    pAdvance: ['Final from game {gm}: {t} {w}, {o} {l}{ot}. The {t} advance.', 'The {t} close it out, {w}-{l}{ot}, and move on from round {r}.', 'Game {gm} goes to the {t}, {w}-{l}{ot}, and the series with it.', 'The {o} are out. {t} {w}, {o} {l}{ot}.'],
    pOut: ['Final from game {gm}: {o} {w}, {t} {l}{ot}. The {t} are eliminated.', 'The {o} close it out, {w}-{l}{ot}, and the {t} go home.', 'Game {gm} goes to the {o}, {w}-{l}{ot}, and the series with it.', 'Round {r} ends for the {t}, {w}-{l}{ot}.'],
    seriesWon: ['The {t} beat the {o} in {g} games. On to the next round!', 'Series over: {t} {sc} past the {o} in round {r}.', 'Round {r} belongs to the {t}. {sc} over the {o}.', 'It is done. The {t} take the series {sc} against the {o}.'],
    seriesLost: ['The {t} fall to the {o} {sc}. Season over.', 'That is the series. {o} {sc} over the {t} in round {r}.', 'Round {r} ends for the {t}, {sc} to the {o}.', 'The {o} advance, {sc}. The {t} go home.'],
    retire: ['News from the team: {p} has retired at {a}.', '{p}, {a}, has retired. A good run.', 'End of an era for {p}, retired at {a}.', '{p} retires. {a} years old and done.'],
    blowoutWin: ['The {t} win {w}-{l}. A statement against the {o}.', 'Final: {t} {w}, {o} {l}. It was never close.', 'A big night for the {t}: {w}-{l} over the {o}.', 'The {o} are routed {w}-{l}. Quite a night.'],
  } },
  { handle: '@CreaseCrasher', temperament: 'goalie fan', says: {
    penaltyShot: ['{p} beats the goalie on a penalty shot for the {c}. One on none is tough.', 'A penalty shot goes in: {p}, {c}. The goalie had no help.', 'The {o} goalie is beaten on a penalty shot by {p}.', 'Penalty shot, {p} scores. Nothing the goalie could do but guess.'],
    otWin: ['{sv} saves and the {t} win in {how}, {w}-{l}.', 'The {t} goalie made {sv} saves and won it in {how}, {w}-{l}.', '{t} {w}, {o} {l} in {how}. {sv} saves in the win.', 'Won in {how}, {w}-{l}, with {sv} saves on the night.'],
    pOtWin: ['{sv} saves and the {t} win game {gm} in {how}.', 'Won in {how}, {w}-{l}, with {sv} saves from the {t} goalie.', '{sv} saves on the night and the {t} take game {gm} in {how}.', 'The {t} goalie made {sv} saves and won it in {how}, {w}-{l}.'],
    blowoutLoss: ['{w}-{l} to the {o}. A bad night to be in net.', 'Lost by {m} to the {o}. Someone check the defence.', 'Lost {w}-{l} to the {o}. A night to forget in the crease.', 'Rough one for the crease: {o} {w}, {t} {l}.'],
    shutout: ['{p} shut out the {o} for the {c}. Perfect crease work.', 'Zero goals against: {p} blanks the {o}.', '{p} with the shutout for the {c}. Pure goalie joy.', 'A clean sheet for {p} against the {o}. Textbook.'],
    seriesWon: ['The {t} win the series {sc}. The {o} could not get past the crease.', '{sc} against the {o} and the {t} move on.', 'Round {r} won, {sc}. The net held.', 'The {o} are done. The {t} take it in {g}.'],
    champion: ['The {c} are champions. Somebody hug the goalie.', 'The {c} win the title. It starts in the crease.', 'Champions: the {c}. Goalies win this thing.', 'The {c} take it all. Net-first hockey wins again.'],
  } },
  { handle: '@NeutralZoneNed', temperament: 'stats', says: {
    fight: ['A fighting major for {p} in the {t} game against the {o}. Five minutes.', 'One fight in the {t} game against the {o}: {p} took part.', '{p} takes a fighting major in the {t} game.', 'Fight count in the {t}-{o} game: one, with {p} in it.'],
    brawl: ['{n} fights in the {t} game against the {o}. Rare for one night.', 'Fight count for the {t}-{o} game: {n}.', '{n} fights in one game: the {t} and the {o}.', 'Count it: {n} fights in the {t} game against the {o}.'],
    ejection: ['{p} of the {c} is ejected from the {t} game against the {o}.', 'Ejection: {p}, {c}. The game carries on without him.', '{p} is out of the game: an ejection for the {c}.', 'One ejection in the {t}-{o} game: {p} of the {c}.'],
    penaltyShot: ['Penalty-shot goal for {p} of the {c} against the {o}.', '{p} scores on a penalty shot. Rare for one night.', 'A goal on a penalty shot: {p}, {c}.', '{p} converts a penalty shot for the {c}. Count it.'],
    pimMark: ['{p} of the {c} reaches 100 penalty minutes.', '{p} is past 100 penalty minutes this season. Count it.', 'Milestone: {p}, 100 penalty minutes.', '100 penalty minutes for {p}. The tally keeps growing.'],
    win: ['{t} {w}, {o} {l}. Two points in the bank.', 'The {t} win by {m}, {w}-{l}, over the {o}.', 'Final: {t} {w}, {o} {l}. A {m}-goal win.', '{w}-{l} for the {t}, {m} goals clear of the {o}.'],
    blowoutWin: ['{t} {w}, {o} {l}. A {m}-goal margin.', 'A margin of {m} goals for the {t} over the {o}. Final {w}-{l}.', '{w}-{l}: the {t} win by {m}. Rare air.', 'A {m}-goal blowout. The {t} {w}, the {o} {l}.'],
    hatTrick: ['{p} of the {c} scores a hat trick against the {o}.', 'Three goals for {p} against the {o}. Hat trick for the {c}.', '{p} gets a hat trick versus the {o}. Count it.', 'Hat trick for {p} of the {c}. Rare for one night.'],
    bigNight: ['{p} of the {c} scores {g} against the {o}.', '{g} for {p}. A big night for the {c}.', '{p}: {g} versus the {o}. Very rare.', 'Rare night: {p} scores {g} for the {c}.'],
    milestone: ['Milestone: {p} reaches {f}.', '{f} for {p}. Pace noted.', '{p} now at {f}. The tally keeps growing.', '{p} gets to {f}. Worth a note.'],
    shutout: ['{p} blanks the {o} for the {c}. Zero goals against.', 'Shutout: {p} stops everything the {o} send.', 'A clean sheet for {p} and the {c} against the {o}.', '{p} keeps the {o} off the board.'],
  } },
  { handle: '@LateChangeLou', temperament: 'optimist', says: {
    lotteryFirst: ['The {t} win the lottery! First pick of the draft!', 'First overall for the {t}! Great news from the lottery!', 'The {t} will pick first. The future looks bright!', 'Lottery luck for the {t}: the first pick!'],
    lotteryUp: ['The {t} move up to {n} in the lottery! Good news!', 'Up to {n} for the {t}! A fine night in the lottery.', 'The {t} jump to {n}! A better pick is coming.', 'The lottery treats the {t} well: {n} pick.'],
    pick: ['The {t} get {p}, {pos}, {n} overall! Welcome!', '{p} joins the {t}, {n} overall! Great pick!', 'Welcome to the {t}, {p}! {n} overall.', 'The {t} select {p}, {pos}. The future looks bright!'],
    loss: ['The {t} lose {w}-{l}, but the {o} had to work for it. Next one is ours!', 'Tough one, {w}-{l} to the {o}. Plenty of season left!', 'One bad night. {o} {w}, {t} {l}. Back at it next game!', 'Lost {w}-{l}. The {t} will bounce back, I can feel it.'],
    otLoss: ['Lost in {how}, {w}-{l}, but we got a point!', 'So close! The {o} win it in {how}, {w}-{l}. Positives everywhere.', 'A point against the {o} in {how}. We take it.', '{w}-{l} in {how}. The {t} showed real fight.'],
    pLoss: ['Game {gm} goes to the {o}, {w}-{l}. The {t} can answer in the next one!', 'One loss, {w}-{l}. Round {r} is far from over!', 'Tough one, {o} {w}, {t} {l}. Back at it for the next game!', 'Lost game {gm}, {w}-{l}. The {t} can bounce back!'],
    pOut: ['Lost {w}-{l}{ot} and the series ends, but what a run for the {t}!', 'The {t} are out in round {r}, {w}-{l}{ot}. Proud of this team!', 'Game {gm} to the {o}, {w}-{l}{ot}. Thank you, {t}, for a great year.', 'The {o} close it out {w}-{l}{ot}. The {t} gave everything.'],
    pOtLoss: ['Lost in {how}, {w}-{l}, and it could have gone either way!', 'So close in game {gm}! The {o} win in {how}, {w}-{l}.', '{w}-{l} in {how}. The {t} showed real fight in round {r}.', 'Game {gm} to the {o} in {how}, {w}-{l}. Back at it!'],
    loseStreak: ['Winless in {n}, sure, but the turn is coming!', '{n} without a win. The {t} are due, I just know it!', 'Rough {n}-game patch for the {t}. Better days ahead.', 'No wins in {n}, but the effort has been there.'],
    clinch: ['The {t} are IN! Playoffs, here we come!', 'Clinched! Cannot wait for the playoffs with the {t}!', 'Playoffs for the {t}! This team has more to give!', 'We are in! The {t} have a place in the playoffs!'],
    eliminated: ['Out of contention, but the {t} can build from here.', 'The {t} are out this year. Next season looks brighter!', 'Tough news on the playoffs, but the future is bright.', 'No playoffs for the {t}. We go again!'],
    champion: ['The {c} are champions. A fine ending to a fine year.', 'The {c} take the title! Everyone had a part in it!', 'Champions: the {c}. Great hockey all spring!', 'Congratulations to the {c}, champions of the league.'],
    rookie: ['{p} is here! {a} years old and full of promise!', 'New face for the {t}: {p}. Great pickup!', 'Rookie {p} joins the {t}. The future looks bright!', 'Welcome to the team, {p}!'],
  } },
];

type Ev = { id: string; kind: Kind; date: string; mine: boolean; ctx: Record<string, string | number>; /** League news that is never held back to one post in three about other teams (the draft). */ open?: true };

/** FNV-1a of a string, mixed (the same stream the league uses for its own seeds). */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

const MAX = 120;
type Take = NonNullable<LeagueState['publicPicks']>[number];

/** Keep only bets made while the pick was announced. Never fill gaps from a loaded draft. */
export function rememberPublicPicks(st: LeagueState, before: LeagueState): LeagueState {
  const d = st.draft, old = before.draft;
  if (!d || !old || d.year !== old.year || d.at <= old.at) return st;
  const picks = d.picks.slice(old.at, d.at).filter(k => k.prospect && (k.round === 1 || k.club === st.userClub));
  if (!picks.length) return st;
  const year = d.year, date = calendarDate(before);
  const past = (st.publicPicks ?? []).filter(t => year >= t.year && year - t.year <= 3);
  const ranks = publicRank(before, year);
  const made = past.filter(t => t.year === year);
  let changed = past.length !== (st.publicPicks?.length ?? 0);
  for (const { prospect, overall, club: team } of picks) {
    if (made.some(t => t.overall === overall)) continue;
    const p = before.prospects?.find(m => m.id === prospect);
    if (!p || p.club !== null || p.year !== year || isRealProspect(p)) continue;
    const { id, name, position } = p;
    const rank = ranks.indexOf(id) + 1;
    if (!rank) continue;
    const angle = overall === 1 ? '@LateChangeLou' : rank - overall >= 8 ? '@PuckOverGlass'
      : overall - rank >= 8 ? '@NeutralZoneNed' : undefined;
    const handle = angle && !made.some(t => t.handle === angle) ? angle
      : team === st.userClub && !made.some(t => t.team === team) ? '@FourthLineGrind' : undefined;
    if (!handle) continue;
    const text = prediction(handle, name, team, position, overall, rank);
    if (text.length > MAX) continue;
    const take = { year, overall, team, id, name, position, date, handle, text, rank };
    past.push(take);
    made.push(take);
    changed = true;
  }
  return changed ? { ...st, publicPicks: past } : st;
}

const scoring = (position: string) => position === 'G' ? { target: 15, stat: 'wins', unit: 'win' }
  : position.endsWith('D') ? { target: 30, stat: 'points', unit: 'point' } : { target: 20, stat: 'goals', unit: 'goal' };
const workload = (position: string) => position === 'G' ? 20 : 50;

function prediction(handle: string, name: string, team: string, position: string, overall: number, rank: number): string {
  const { target, stat, unit } = scoring(position);
  switch (handle) {
    case '@LateChangeLou': return rank === 1
      ? `${team} takes ${name} first, right off the top of the board! Put me down for ${target} ${stat} next season.`
      : `${team} takes ${name} first overall! Ranked ${rank}? I bet he puts up ${target} ${stat} next season.`;
    case '@FourthLineGrind': return `${name} to ${team} at ${overall}, ranked ${rank}. Give him three years. I'll bet he plays ${workload(position)} NHL games in a season.`;
    case '@PuckOverGlass': return `${team} took ${name} at ${overall}? Ranked ${rank}. I doubt he plays ${workload(position)} NHL games in the next three years.`;
    default: return `Ranked ${rank}, down to ${team} at ${overall}. I'll take ${name} for a 10-${unit} season within three years.`;
  }
}

/** On draft day one account may revisit a call. Compare only completed NHL regular seasons.
 * One combined line per year includes every team he played for, even after a trade. */
function lookBack(st: LeagueState): SocialPost | undefined {
  const draft = st.draft;
  if (!draft || !st.publicPicks) return;
  let other: SocialPost | undefined;
  for (const t of st.publicPicks) {
    const { year, name, team, handle, position } = t;
    if (draft.year - year !== (handle === '@LateChangeLou' ? 1 : 3)) continue;
    const lines = st.careers?.[t.id]?.r.filter(l => l[0] >= year && l[0] < draft.year && l[2] > 0);
    if (!lines?.length) continue;
    // A changed template or a partial old record must never turn into a different prediction.
    if (prediction(handle, name, team, position, t.overall, t.rank) !== t.text) continue;
    const { target, stat, unit } = scoring(position);
    const total = lines.reduce((n, l) => n + l[2], 0);
    const played = total === 1 ? 'one game' : `${total} games`;
    const best = Math.max(...lines.map(l => l[3] + (stat === 'points' ? l[4] : 0)));
    const games = workload(position);
    let text: string;
    switch (handle) {
      case '@LateChangeLou':
        text = `I had ${name} down for ${target} ${stat} when ${team} took him first. ${best} in ${played}. ${best >= target ? 'How about that!' : 'Got ahead of myself.'}`;
        break;
      case '@FourthLineGrind': {
        const peak = Math.max(...lines.map(l => l[2]));
        text = peak >= games
          ? `${name} played ${peak} games in a season. I wanted ${games} when ${team} took him at ${t.overall}. I'll take that.`
          : `I thought ${name} would get a ${games}-game season by now. Three years since ${team} took him and his best is ${peak}.`;
        break;
      }
      case '@PuckOverGlass':
        text = total >= games
          ? `I doubted ${name} would play ${games} games in three years. He's played ${total}. I owe ${team} an apology.`
          : `${name} has played ${played} in three years. Short of ${games}. I still wouldn't take him at ${t.overall}.`;
        break;
      case '@NeutralZoneNed':
        text = `I called a 10-${unit} season for ${name} at pick ${t.overall}. His best was ${best}. ${best >= 10 ? 'Worth the wait.' : 'I aimed too high.'}`;
        break;
      default: continue;
    }
    if (text.length > MAX) continue;
    const post = { id: `again:${year}:${t.overall}`, handle, text, date: calendarDate(st), mine: team === st.userClub };
    if (post.mine) return post;
    other ??= post;
  }
  return other;
}

const fill = (t: string, ctx: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (_, k: string) => String(ctx[k] ?? ''));

// News carries no trade ID. Match the whole public announcement, including
// the summer clock. Two different picks can have the same public wording.
const tradeKey = (n: Pick<NewsItem, 'day' | 'date' | 'stamp' | 'step' | 'club' | 'text'>) =>
  JSON.stringify([n.day, n.date, n.stamp, n.step, n.club, n.text]);

function publicTrades(st: LeagueState): Map<string, Ev | null> {
  const index = new Map<string, Ev | null>();
  const teams = new Map(st.clubs.map(c => [c.id, c.name]));
  for (const r of st.trade?.done ?? []) {
    if (r.season !== st.season || !Number.isSafeInteger(r.id) || r.id < 1 || !Number.isSafeInteger(r.stamp) || !r.step) continue;
    if (!Number.isInteger(r.day) || r.day < 0 || r.day > st.day || typeof r.date !== 'string') continue;
    // A summer's trade carries the date of its step, after the season's last day.
    if (r.step === 'season' ? r.date !== addDays(st.start, r.day) : r.date < addDays(st.start, r.day)) continue;
    const from = teams.get(r.from), to = teams.get(r.to);
    if (!from || !to || r.from === r.to || !Array.isArray(r.gives) || !Array.isArray(r.gets)) continue;
    if (!r.gives.length && !r.gets.length) continue;
    if ([...r.gives, ...r.gets].some(m => typeof m?.text !== 'string' || !m.text.trim())) continue;
    const sent = listOf(r.gives), back = listOf(r.gets);
    const club = r.to === st.userClub ? r.to : r.from;
    const key = tradeKey({ ...r, club, text: `${from} trade ${sent} to ${to} for ${back}` });
    // Describe a one-sided deal from the team that actually moved an asset.
    const reverse = r.gives.length === 0;
    const outgoing = reverse ? r.gets : r.gives, incoming = reverse ? r.gives : r.gets;
    const give = reverse ? back : sent, receive = reverse ? sent : back;
    index.set(key, index.has(key) ? null : {
      id: `trade:${r.id}`, kind: 'trade', date: r.date, mine: club === st.userClub,
      ctx: {
        a: splitClub(reverse ? to : from).nick, b: splitClub(reverse ? from : to).nick, sent: give, back: receive,
        ...(outgoing.some(m => m.kind === 'player' && (m.keep ?? 0) > 0) ? { kept: give } : {}),
        ...(incoming.length === 1 && incoming[0]!.kind === 'pick' ? { pick: receive } : {}),
      },
    });
  }
  return index;
}

// A career total can cross a mark without finishing exactly on it. Check
// the saved crossing against the night's sheet and the archived lines.
function milestone(st: LeagueState, n: NewsItem, slot: GameSlot | undefined, real?: CareersFile): string | undefined {
  if (n.careerMark === undefined) {
    // Older news shares the same wording for season and career wins.
    // Never read the leading 1 of "1,000th" as a season count.
    const win = /wins his (\d{1,2})th game$/.exec(n.text);
    if (win) return win[1] + ' wins this season';
    const scoring = /reaches ((\d+) (goals|points))$/.exec(n.text);
    if (scoring && TUNING.milestones[scoring[3] === 'goals' ? 'goals' : 'points'].some(x => x === Number(scoring[2]))) return scoring[1];
    return;
  }
  const id = n.player;
  if (!id || !slot || slot.round !== undefined || slot.day !== n.day || slot.date !== n.date || !n.careerMark) return;
  const box = st.results[slot.id], base = st.careerBase?.[id];
  if (!box || box.trimmed || !base) return;
  const { stat, target, prior, thisSeason } = n.careerMark;
  if (![prior, thisSeason, target].every(x => Number.isSafeInteger(x) && x >= 0)) return;
  const player = st.clubs.flatMap(c => c.players).find(p => p.id === id);
  if (!player || (player.real && !real?.players[id]?.r.length)) return;
  const archived = careerBaseFrom([{ players: [player] }], real, st.careers)[id]!;
  if (archived.some((v, i) => v !== base[i])) return;
  // A migrated save may have credited appearances but lost the scoring
  // lines. gamesBefore includes playoff games, which never count here.
  const sim = st.careers?.[id];
  const recorded = [...(sim?.r ?? []), ...(sim?.p ?? [])].reduce((sum, l) => sum + l[2], 0);
  // The archive closes on opening the summer, gamesBefore on closing it.
  const between = st.offseason && (st.market ? st.market.step !== 'done' : st.draft && !st.draft.done);
  const credited = between ? gamesOf(player, st.stats, st.gamesBefore[id]) : st.gamesBefore[id] ?? 0;
  if (credited - (player.real?.gp ?? 0) > recorded) return;
  const sheet = box.result, book = st.stats.regular;
  let opening: number, now: number, delta: number;
  if (player.position === 'G') {
    const line = sheet.goalies.find(g => g.id === id && slot[g.side] === n.club), row = book.goalies[id];
    if (!line || !row) return;
    if (stat === 'wins') {
      if (line.decision !== 'W' || sheet.winner !== line.side) return;
      opening = base[1]!; now = row.w; delta = 1;
    } else if (stat === 'shutouts' && line.shutout) {
      opening = base[2]!; now = row.so; delta = 1;
    } else if (stat === 'games') {
      opening = base[0]!; now = row.gp; delta = 1;
    } else return;
  } else {
    const line = sheet.skaters.find(s => s.id === id && slot[s.side] === n.club), row = book.skaters[id];
    if (!line || !row) return;
    if (stat === 'goals') {
      opening = base[1]!; now = row.g; delta = line.goals;
    } else if (stat === 'points') {
      opening = base[1]! + base[2]!; now = row.g + row.a; delta = line.goals + line.assists;
    } else if (stat === 'games') {
      opening = base[0]!; now = row.gp; delta = 1;
    } else return;
  }
  // openSummer already folded this year's regular book into careerBase.
  if (opening !== prior + (st.offseason ? now : 0) || now < thisSeason || delta > thisSeason) return;
  const total = prior + thisSeason;
  if (total - delta < target && target <= total) return target.toLocaleString('en-US') + ' career ' + stat;
}

function events(st: LeagueState, real?: CareersFile): Ev[] {
  const me = st.userClub;
  const nick = new Map(st.clubs.map((c) => [c.id, splitClub(c.name).nick]));
  const nickOf = (id: string) => nick.get(id) ?? id;
  const slots = new Map(st.schedule.map((s) => [s.id, s]));
  const who = new Map<string, { name: string; club: string }>();
  for (const c of st.clubs) for (const p of c.players) who.set(p.id, { name: p.name, club: c.id });
  const gone = new Map((st.offseason?.retired ?? []).map((r) => [r.id, { name: r.name, club: r.club }]));
  const find = (id: string | undefined) => (id === undefined ? undefined : who.get(id) ?? gone.get(id));
  // A returned call-up is still in the season's pool. Only resolve that
  // identity for a public game credit, never as a general roster lookup.
  function gamePlayer(n: NewsItem, id: string | undefined, eventSide?: 'home' | 'away'): { name: string; club: string; goals?: number } | undefined {
    const player = find(id);
    if (player) return player;
    if (!id || !st.health || !n.game) return;
    const slot = slots.get(n.game), box = st.results[n.game];
    if (!slot || !box || slot.day !== n.day || slot.date !== n.date) return;
    for (const side of ['home', 'away'] as const) {
      const club = slot[side];
      if (n.kind !== 'result' && n.club !== club) continue;
      const p = st.health.reserves[club]?.find(player => player.id === id);
      if (!p) continue;
      if (n.kind === 'result') {
        if (n.club !== me || (slot.home !== me && slot.away !== me)) continue;
        // Only the first star survives trimming. A goal or a penalty needs
        // the participant on the same side of that night's full sheet.
        if (eventSide ? box.trimmed || eventSide !== side : box.result.stars[0] !== id) continue;
        if (!box.trimmed && !(p.position === 'G' ? box.result.goalies : box.result.skaters)
          .some(line => line.side === side && line.id === id)) continue;
      } else if (n.kind === 'hatTrick') {
        const goals = box.result.goals.filter(g => g.side === side && g.scorer === id).length;
        if (p.position !== 'G' && goals >= 3) return { name: p.name, club, goals };
        continue;
      } else if (n.kind === 'shutout') {
        if (p.position !== 'G' || box.result.winner !== side || box.result.goals.some(g => g.side !== side)) continue;
        if (box.trimmed) {
          if (box.relief !== undefined && (!Array.isArray(box.relief) || box.relief.some(pair =>
            !Array.isArray(pair) || pair.length !== 2 || pair.some(pid => typeof pid !== 'string') || pair.includes(id)))) continue;
        } else if (!box.result.goalies.some(g => g.side === side && g.id === id && g.shutout)) continue;
      } else continue;
      return { name: p.name, club };
    }
  }
  const against = (game: string | undefined, club: string): string => {
    const s = game === undefined ? undefined : slots.get(game);
    return s === undefined ? 'league' : nickOf(s.home === club ? s.away : s.home);
  };
  // The games that ended a series (the series item carries its last game).
  const ends = new Set((st.news as NewsItem[]).filter((n) => n.kind === 'series' && n.game !== undefined).map((n) => n.game!));
  const finalRound = st.schedule.reduce((m, g) => Math.max(m, g.round ?? 0), 0);
  // The user's skaters passing 100 penalty minutes in the regular season: the game that took him past it, to his names.
  const hundred = new Map<string, string[]>();
  {
    const total = new Map<string, number>();
    const mineSlots = st.schedule.filter((x) => x.round === undefined && (x.home === me || x.away === me) && st.results[x.id] !== undefined).sort((a, b) => a.day - b.day);
    for (const x of mineSlots) {
      const rec = st.results[x.id]!;
      if (rec.trimmed === true) continue;
      const side = x.home === me ? 'home' : 'away';
      for (const l of rec.result.skaters) {
        if (l.side !== side || l.pim <= 0) continue;
        const before = total.get(l.id) ?? 0;
        total.set(l.id, before + l.pim);
        if (before < 100 && before + l.pim >= 100) hundred.set(x.id, [...(hundred.get(x.id) ?? []), l.id]);
      }
    }
  }
  const out: Ev[] = [];
  const today = addDays(st.start, st.day);

  // The draft: the lottery places turned over and the picks made, newest first (nothing not yet turned over).
  const posOf = (p: string): string => ({ C: 'centre', LW: 'left wing', RW: 'right wing', LD: 'defenceman', RD: 'defenceman', G: 'goalie' })[p] ?? p;
  // The first round's trades, and his own, stand where they were made: before the pick they were made for.
  const all = publicTrades(st);
  const floor = (st.draft ? st.trade?.done ?? [] : []).filter(r => r.season === st.season && r.kind === 'draft' && r.pick !== undefined
    && ((st.draft!.picks[r.pick - 1]?.round ?? 9) === 1 || r.from === me || r.to === me)).reverse();
  const deals = new Map([...all.values()].filter((e): e is Ev => e !== null).map(e => [e.id, e]));
  const tradesDownTo = (pick: number): void => {
    while (floor.length > 0 && floor[0]!.pick! > pick) { const e = deals.get(`trade:${floor.shift()!.id}`); if (e) out.push({ ...e, open: true }); }
  };
  for (const l of draftLines(st)) {
    tradesDownTo(l.kind === 'pick' ? Number(l.id.split(':')[2]) : 0);
    const ctx: Record<string, string | number> = { ...l.ctx, t: nickOf(l.club) };
    if (typeof ctx.pos === 'string') ctx.pos = posOf(ctx.pos);
    out.push({ id: l.id, kind: l.kind, date: l.date, mine: l.club === me, ctx, open: true });
  }
  tradesDownTo(0);

  // The summer: the user's team's retirements and new players.
  if (st.offseason !== null) {
    for (const r of st.offseason.retired) if (r.club === me) out.push({ id: `retire:${r.id}`, kind: 'retire', date: today, mine: true, ctx: { p: r.name, a: r.age, t: nickOf(me) } });
    for (const r of st.offseason.rookies) if (r.club === me) out.push({ id: `rookie:${r.id}`, kind: 'rookie', date: today, mine: true, ctx: { p: r.name, a: r.age, t: nickOf(me) } });
  }

  for (const n of st.news as NewsItem[]) {
    const mine = n.club === me;
    const t = nickOf(me);
    const base = { date: n.date, mine };
    switch (n.kind) {
      case 'trade': {
        const deal = all.get(tradeKey(n));
        if (deal) out.push(deal);
        break;
      }
      case 'result': {
        const slot = n.game === undefined ? undefined : slots.get(n.game);
        const rec = n.game === undefined ? undefined : st.results[n.game];
        if (slot === undefined || rec === undefined) break;
        const r = rec.result;
        const side = slot.home === me ? 'home' : 'away';
        const other = side === 'home' ? 'away' : 'home';
        const us = r.score[side], them = r.score[other];
        const won = r.winner === side, ot = r.decidedIn !== 'regulation', m = Math.abs(us - them);
        const playoff = slot.round !== undefined;
        const ended = playoff && n.game !== undefined && ends.has(n.game);
        // The game that wins the Final is the title: the champion post tells it, not a round to move on from.
        if (ended && won && slot.round === finalRound) break;
        const kind: Kind = ended
          ? (won ? 'pAdvance' : 'pOut')
          : playoff
          ? (won ? (ot ? 'pOtWin' : 'pWin') : (ot ? 'pOtLoss' : 'pLoss'))
          : won ? (ot ? 'otWin' : m >= 4 ? 'blowoutWin' : 'win') : (ot ? 'otLoss' : m >= 4 ? 'blowoutLoss' : 'loss');
        // The winning goalie's saves, when the record is the full one (a trimmed record has no goalie lines).
        const sv = won && 'goalies' in r ? r.goalies.find((x) => x.side === side && x.decision === 'W')?.saves : undefined;
        out.push({ id: `result:${n.game}`, kind, ...base, mine: true, ctx: { t, o: nickOf(slot[other]), us, them, w: Math.max(us, them), l: Math.min(us, them), m, how: r.decidedIn === 'shootout' ? 'a shootout' : 'overtime', ot: ot ? ` in ${r.decidedIn === 'shootout' ? 'a shootout' : 'overtime'}` : '', r: slot.round ?? '', gm: slot.id.split('-G')[1] ?? '', ...(sv === undefined ? {} : { sv }) } });
        if (rec.trimmed !== true) {
          const nameOf = (id: string, eventSide: 'home' | 'away') => gamePlayer(n, id, eventSide)?.name;
          const pens = rec.result.penalties;
          const fighters = pens.filter((x) => x.kind === 'fight' && x.player !== '');
          const fct = { t, o: nickOf(slot[other]) };
          const fights = fightCount(pens);
          if (fighters.length >= 2 && fights >= 2) out.push({ id: `brawl:${n.game}`, kind: 'brawl', ...base, mine: true, ctx: { ...fct, n: fights } });
          else if (fighters.length >= 1) {
            const f = fighters.find((x) => x.side === side) ?? fighters[0]!;
            const nm = nameOf(f.player, f.side);
            if (nm !== undefined) out.push({ id: `fight:${n.game}`, kind: 'fight', ...base, mine: true, ctx: { ...fct, p: nm } });
          }
          const ej = pens.find((x) => x.ejected === true && x.player !== '');
          const ejName = ej === undefined ? undefined : nameOf(ej.player, ej.side);
          if (ej !== undefined && ejName !== undefined) out.push({ id: `eject:${n.game}`, kind: 'ejection', ...base, mine: true, ctx: { ...fct, p: ejName, c: nickOf(slot[ej.side]) } });
          const ps = rec.result.goals.find((g) => g.penaltyShot === true && g.side === side);
          const psName = ps === undefined ? undefined : nameOf(ps.scorer, ps.side);
          if (ps !== undefined && psName !== undefined) out.push({ id: `ps:${n.game}`, kind: 'penaltyShot', ...base, mine: true, ctx: { ...fct, p: psName, c: nickOf(slot[ps.side]) } });
          for (const pid of hundred.get(n.game ?? '') ?? []) {
            const nm = nameOf(pid, side);
            if (nm !== undefined) out.push({ id: `pim:${n.game}:${pid}`, kind: 'pimMark', ...base, mine: true, ctx: { t, p: nm, c: nickOf(me) } });
          }
        }
        const star = gamePlayer(n, r.stars[0]);
        if (star !== undefined && hashString(`star:${n.game}`) % 2 === 0) out.push({ id: `star:${n.game}`, kind: 'star', ...base, mine: true, ctx: { p: star.name, c: nickOf(star.club), o: against(n.game, star.club), t } });
        break;
      }
      case 'hatTrick': {
        const p = gamePlayer(n, n.player);
        if (p === undefined || n.club === undefined) break;
        const goals = p.goals ?? Number(/scores (\d+) goals/.exec(n.text)?.[1] ?? 3);
        out.push({ id: `hatTrick:${n.game}:${n.player}`, kind: goals === 3 ? 'hatTrick' : 'bigNight', ...base, ctx: { p: p.name, c: nickOf(n.club), o: against(n.game, n.club), ...(goals === 3 ? {} : { g: `${goals} goals` }), t } });
        break;
      }
      case 'shutout': {
        const p = gamePlayer(n, n.player);
        if (p === undefined || n.club === undefined || /shootout loss/.test(n.text)) break;
        out.push({ id: `shutout:${n.game}:${n.player}`, kind: 'shutout', ...base, ctx: { p: p.name, c: nickOf(n.club), o: against(n.game, n.club), t } });
        break;
      }
      case 'streak': {
        if (!mine) break;
        const won = /have won (\d+) straight/.exec(n.text), lost = /winless in (\d+)/.exec(n.text);
        if (won !== null) out.push({ id: `streak:${n.game}`, kind: 'winStreak', ...base, ctx: { t, n: won[1]! } });
        else if (lost !== null) out.push({ id: `streak:${n.game}`, kind: 'loseStreak', ...base, ctx: { t, n: lost[1]! } });
        break;
      }
      case 'milestone': {
        const p = find(n.player);
        if (!mine || p === undefined) break;
        const f = milestone(st, n, slots.get(n.game ?? ''), real);
        if (f !== undefined) out.push({ id: `milestone:${n.game}:${n.player}:${f}`, kind: 'milestone', ...base, ctx: { p: p.name, f, t } });
        break;
      }
      case 'clinch': if (mine) out.push({ id: `clinch:${n.date}`, kind: 'clinch', ...base, ctx: { t } }); break;
      case 'eliminated': if (mine) out.push({ id: `eliminated:${n.date}`, kind: 'eliminated', ...base, ctx: { t } }); break;
      case 'series': {
        const slot = n.game === undefined ? undefined : slots.get(n.game);
        const m = /in (\d+) \((\d+)-(\d+)\), round (\d+)/.exec(n.text);
        if (slot === undefined || m === null || n.club === undefined || (slot.home !== me && slot.away !== me)) break;
        const won = n.club === me;
        out.push({ id: `series:${n.game}`, kind: won ? 'seriesWon' : 'seriesLost', ...base, mine: true, ctx: { t, o: nickOf(slot.home === me ? slot.away : slot.home), g: m[1]!, sc: `${m[2]}-${m[3]}`, r: m[4]! } });
        break;
      }
      case 'champion': if (n.club !== undefined) out.push({ id: `champion:${n.club}:${n.date}`, kind: 'champion', ...base, ctx: { c: nickOf(n.club), t } }); break;
      default: break;
    }
  }
  return out;
}

/** Posts for the social ticker, newest first, at most `limit`; at most one in three is about another team outside the draft. */
export function socialPosts(st: LeagueState, limit: number, real?: CareersFile): SocialPost[] {
  const posts: SocialPost[] = [];
  const seen = new Set<string>();
  const takes = new Map(st.publicPicks?.map(t => [`pick:${t.year}:${t.overall}`, t]));
  const again = lookBack(st);
  let other = 0;
  for (const e of events(st, real)) {
    if (seen.has(e.id)) continue;
    if (!e.mine && e.open !== true && (other + 1) * 3 > posts.length + 1) continue;
    const original = takes.get(e.id);
    if (original && original.team === e.ctx.c && original.name === e.ctx.p) {
      const { date, handle, text } = original;
      posts.push({ id: e.id, handle, text, date, mine: e.mine });
      seen.add(e.id);
      continue;
    }
    const speakers = VOICES.filter((v) => v.says[e.kind] !== undefined);
    const h = (hashString(`social:${e.id}`) ^ st.seed) >>> 0;
    let voice = speakers[0]!;
    let text = '';
    // The seeded account first; a wording that is too long, or needs a fact the record lacks, gives way to the next.
    for (let k = 0; k < speakers.length && text === ''; k++) {
      voice = speakers[(h + k) % speakers.length]!;
      const words = voice.says[e.kind]!;
      const first = Math.floor(h / speakers.length) % words.length;
      for (let i = 0; i < words.length && text === ''; i++) {
        const w = words[(first + i) % words.length]!;
        if ([...w.matchAll(/\{(\w+)\}/g)].some((m) => e.ctx[m[1]!] === undefined)) continue;
        const t = fill(w, e.ctx);
        if (t.length <= MAX) text = t.charAt(0).toUpperCase() + t.slice(1);
      }
    }
    if (text === '') continue;
    seen.add(e.id);
    if (!e.mine && e.open !== true) other++;
    posts.push({ id: e.id, handle: voice.handle, text, date: e.date, mine: e.mine });
  }
  if (again) posts.splice(st.draft?.at ? 1 : 0, 0, again);
  // Last summer's picks are older than any news of the new season. Let them scroll off naturally.
  if (!st.draft && takes.size && posts.length < limit) {
    const last = draftYear(st) - 1;
    for (const [id, t] of [...takes].reverse()) {
      if (t.year === last) posts.push({ id, date: t.date, handle: t.handle, text: t.text, mine: t.team === st.userClub });
    }
  }
  return posts.slice(0, limit);
}
