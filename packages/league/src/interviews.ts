/** Private pre-draft exchanges. Only answered questions enter Talk. A scout can be
 * asked to check a subject, but the original words stay with the player and GM. */
import { draftYear } from './draft';
import { gameOf } from './games';
import { attrValues, makeupOf, personalityOf } from './makeup';
import { isRealProspect } from './prospects';
import { clean, repeatsReply, SAID_MAX } from './said';
import { INTERVIEW_CAP, todayOf } from './talk';
import type { LeagueState, Prospect } from './types';
import { addDays, hashString } from './util';

export type InterviewTurn = {
  key: string; question: string; reply: string; date: string;
  focus: 'game' | 'character' | 'type'; subject: string;
};
export type InterviewView = { turns: InterviewTurn[]; choices: { key: string; question: string }[] };
export type InterviewRecord = {
  id: string; year: number; team: string; turns: InterviewTurn[];
  check?: { who: string; key: string; seen: number; date: string; returned?: true; answered?: true; resolved?: true };
};

export function interviewFor(st: LeagueState, id: string): InterviewRecord | undefined {
  return st.talk?.interviews?.find(r => r.id === id && r.team === st.userClub);
}

/** Only the part of this GM's exchange known on the date of the reply.
 * Old notes can stay readable without being suitable input for a model. */
export function privateInterviewTurns(st: LeagueState, id: string, through: string): InterviewTurn[] {
  const records = st.talk?.interviews?.filter(r => r.id === id);
  const record = records?.length === 1 ? records[0] : undefined;
  if (!record || record.team !== st.userClub || !Array.isArray(record.turns) || !/^p\d{4}-\d+$/.test(id)
      || record.year !== Number(id.slice(1, 5))) return [];
  const text = (v: unknown) => typeof v === 'string' && v.length <= SAID_MAX && v.trim() && !/[<>{}\x00-\x1f]/.test(v);
  const known: InterviewTurn[] = [];
  for (const t of record.turns) {
    if (!t || typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return [];
    if (t.date > through) break;
    // A malformed reply must not leave a misleading half of the exchange
    // for a later writer. The original notes stay available in the save.
    const prior = known.at(-1);
    if (addDays(t.date, 0) !== t.date || t.date < (prior?.date ?? '') || !text(t.question) || !text(t.reply)
      || typeof t.key !== 'string' || !/^(game|type|character)\.\d+\.\d+(\.next)?$/.test(t.key)
      || t.focus !== t.key.split('.')[0]) return [];
    if (t.key.endsWith('.next')) {
      if (!prior || t.key !== prior.key + '.next' || t.subject !== prior.subject) return [];
    } else if (known.some(turn => turn.focus === t.focus)) return [];
    known.push(t);
  }
  return known;
}

type Focus = InterviewTurn['focus'];
type Question = { question: string; replies: string[]; angles?: Angles };
type Topic = { subject: string; first: Question; next: Question };
type Option = Question & { key: string; subject: string; focus: Focus };
const ask = (question: string, ...replies: string[]): Question => {
  const tidy = (line: string) => line.replace(/\.\./g, '.');
  return { question: tidy(question), replies: replies.map(tidy) };
};

// Keep delivery separate from the read. If another kid already gave that
// answer, draw on a different detail of this situation and why it matters.
// The two halves must work together within this question. They never cross
// subjects. These written options are only used without a live reply.
type Angles = { starts: string[]; reasons: string[] };
const vary = (q: Question, starts: string[], reasons: string[]): Question => ({ ...q, angles: { starts, reasons } });

function unheard(st: LeagueState, p: Prospect, options: Option[]): Option[] {
  const used = new Set<string>();
  const last = new Map<string, number>();
  for (const record of st.talk?.interviews ?? []) {
    if (record.team !== st.userClub) continue;
    for (const { reply } of record.turns) {
      used.add(reply);
      for (const part of reply.split(/(?<=[.?!]) /)) last.set(part, used.size);
    }
  }
  const me = personalityOf(st.seed, p.id);
  return options.filter(option => {
    const { question, replies, angles } = option;
    const fresh = replies.filter(s => !used.has(s) && !s.split(/(?<=[.?!]) /).some(part => last.has(part)));
    if (fresh.length || !angles) {
      option.replies = [...new Set(fresh)];
      return fresh.length > 0;
    }
    const { starts, reasons } = angles;
    const seed = hashString([st.seed, p.id, question].join('|'));
    // Prefer details we haven't heard recently. Break ties in the player's
    // own order without consuming any of the league's random streams.
    const order = (parts: string[], offset: number) => {
      const at = offset % parts.length;
      return [...parts.slice(at), ...parts.slice(0, at)].sort((a, b) => (last.get(a) ?? 0) - (last.get(b) ?? 0));
    };
    const why = order(reasons, seed >>> 16);
    const reads = order(starts, seed);
    for (const start of reads) {
      for (const reason of why) {
        const reply = start + ' ' + reason;
        if (used.has(reply)) continue;
        option.replies = [reply];
        return true;
      }
    }
    // Very deep into a class, the simple reads can run out. Let him
    // qualify one, for example where his patience with a teammate stops.
    const extra = option.focus === 'character'
      ? option.key.endsWith('.next')
        ? [me.quiet > 0 ? 'I’d want it just between us.' : 'I don’t mind the rest of the team hearing that.',
          'I’d wait until we’ve both cooled off.', 'I’d want a straight answer even if I didn’t like it.']
        : [me.temper > 0 ? 'I’m probably a bit loud about it.' : 'I tend to go quiet under pressure.',
          'On the road it’s a lot harder to hear the calls.', 'If we’re down a couple I start second-guessing myself.']
      : p.position === 'G'
        ? ['I’d want to try it in warmup first.', 'That’s harder when I’m tired.', 'I’d practise it with a screen in front.']
        : [me.ego > 0 ? 'Down a goal I’d take a bigger chance.' : 'Late in a tie I’d ask the bench first.',
          'If I’m at the end of a shift I’d play it safer.', 'I’d like to work on that at full speed in practice.'];
    for (const detail of order(extra, seed)) {
      for (const start of reads) {
        for (const reason of why) {
          const reply = [start, reason, detail].join(' ');
          if (used.has(reply)) continue;
          option.replies = [reply];
          return true;
        }
      }
    }
    return false;
  });
}

// The same junior ambition informs the live writer and offline reply. It
// describes an opportunity he wants, never ice time the coach has given him.
const aspirations = {
  'both weekend starts': 'I want both starts on a weekend.',
  'five-on-three penalty kill': 'I want the guys to trust me killing a five-on-three.',
  'road starts': 'I’d like to get the road starts.',
  'defending a late lead': 'I want to be out there late protecting a lead.',
  'top-line matchup': 'I’d like the other team’s top line.',
  'first shift after conceding': 'I’d like the first shift after we give one up.',
  'last-minute offensive draw': 'I want the draw in their end with a minute left.',
  'first power play': 'I’d like a spot on the first power play.',
  'first overtime shift': 'I want to be the first guy over the boards in overtime.',
  'extra attacker unit': 'I want to be out there when we pull our goalie.',
};

function assignment(p: Prospect, self: ReturnType<typeof personalityOf>, tools: Record<string, number>): keyof typeof aspirations {
  if (p.position === 'G') return self.ego > 0 ? 'both weekend starts' : self.lead > 0 ? 'five-on-three penalty kill' : 'road starts';
  if (p.position === 'LD' || p.position === 'RD') return tools.stamina! > 0 ? 'defending a late lead'
    : self.team > 0 ? 'top-line matchup' : 'first shift after conceding';
  if (p.position === 'C' && tools.faceoffs! > 0 && self.lead > 0.2) return 'last-minute offensive draw';
  return self.ego > 0 ? 'first power play' : tools.speed! > 0 ? 'first overtime shift' : 'extra attacker unit';
}

/** A game's line is evidence, not play by play. Ask what he'd do or look for,
 * never assume who made a mistake or how a goal went in. */
function topics(st: LeagueState, p: Prospect, played: number): Record<Focus, Topic> {
  const game = played ? gameOf(p, st.seed, st.season, played - 1) : undefined;
  const previous = Array.from({ length: Math.max(0, Math.min(4, played - 1)) }, (_, i) => gameOf(p, st.seed, st.season, played - i - 2))
    .filter(line => line.opponent !== game?.opponent);
  const tools = attrValues(p, st.seed);
  const goalie = p.position === 'G', defender = p.position === 'LD' || p.position === 'RD';
  const self = personalityOf(st.seed, p.id);
  const style = makeupOf(p, st.seed);
  const side = p.shoots === 'R' ? 'right' : 'left';
  const other = side === 'right' ? 'left' : 'right';
  const night = game?.opponent ?? p.team;
  const talkative = self.lead - self.quiet > 0;
  const blunt = self.ego + self.temper > 0.5;
  const reset = self.temper > self.team;
  const likes = (...names: string[]) => names.includes(style.primary ?? '') || names.includes(style.secondary ?? '');
  // A kid's own idea of his next step. His priorities lean on the same makeup
  // that will follow him into the NHL, tempered by what he wants for himself.
  const gameRead = (): Topic => {
    const goal = self.ego > 0.75 ? `What do you want to earn at ${p.team}, and how?`
      : self.quiet > 0 ? `What are you working on this year with ${p.team}?` : `If we come and watch ${p.team} in March, what should look different?`;
    const wish = aspirations[assignment(p, self, tools)];
    const target = (aim: string): Question => {
      const full = self.lead > 0.5 ? `${wish} ${aim}` : `${aim} ${wish}`;
      return self.quiet > 0.8 ? ask(goal, aim, full) : ask(goal, full, aim);
    };
    if (goalie) {
      const cue = tools.puckHandling! > 3 && self.team > 0 ? 'Steering the puck right to our D. It’s a free breakout if I get it there early enough.'
        : self.temper > 0.8 ? 'Taking a whistle when I need one. I get too eager to play it after a big save.'
        : tools.positioning! > 4 ? 'Keeping my shoulders over my pads so a shot up high drops in front of me.'
        : tools.reboundControl! + self.ego * 3 > 0
        ? tools.glove! > tools.blocker! ? 'Catching pucks out in front. I’d sooner take a draw than leave anything at my feet.'
          : 'Getting low shots off my stick into the corner. I can pick a spot better that way than with my pad.'
        : tools.lateral! > 0 ? 'Staying up a little longer. I can get across for the second shot but I’d like to quit having to.'
          : 'Getting my hands on top of low shots. If I spill one I’m taking too long to find it.';
      let review = cue;
      if (game) {
        const earlier = previous.find(x => Math.abs(x.sa - game.sa) >= 5);
        if (game.ga >= 4 && self.temper > 0.25) {
          review = `I’d want to skip all ${game.ga} goals against ${night} and I’d probably end up watching them three times. I’d look for loose pucks.`;
        } else if (self.quiet > 0.8) {
          review = `I’d go through the ${game.sa - game.ga} saves pretty quickly. ${cue}`;
        } else if (earlier && game.sa > earlier.sa && self.team > 0) {
          review = `I’d put it next to the ${earlier.opponent} tape. ${game.sa - earlier.sa} more shots this time. How many did I give them myself?`;
        } else if (game.ga === 0) {
          review = `I’d check what came off my pads. A zero against ${night} doesn’t mean I was clean.`;
        } else if (game.ga >= 4) {
          review = `I’d watch the ${game.sa - game.ga} I stopped first. Which ones did I leave sitting there?`;
        } else if (earlier && earlier.sa > game.sa) {
          review = `I had ${earlier.sa} to deal with against ${earlier.opponent}. Was I actually cleaner this time, or just less busy?`;
        } else {
          review = tools.reflexes! > 0 ? `Of those ${game.sa}, how many did I have to stop twice?`
            : `I’d look at the ${night} game with our D. Did I leave anything out front that they had to bail me out on?`;
        }
      }
      return {
        subject: 'his rebound control',
        first: vary(game ? ask(`You faced ${game.sa} shots against ${night}. Where do you start on video?`,
          review, review.includes(cue) ? cue : `${review} ${cue}`) : target(cue),
          game
              ? ['The saves where I had to move.', 'Anything in tight.', 'I’d start with the last period.', 'Just the ones off my pads at first.']
              : ['I want to have fewer pucks come off my pads.', 'I want our D turning up ice sooner.',
            'I’d like to get through a whole kill without a scramble.', 'I want to give up fewer second shots.'],
          ['I’d check where I’m putting my stick when I go down.', 'I want to know how often I have to look behind me.',
            'I keep thinking I can catch more of those low ones.', 'I’d work on killing the puck in front of me.',
            'I’d see if I could turn my pads out a little more.']),
        next: vary(ask('Low shot to your blocker side. Where do you want it?',
          `Past the dot on my ${other}. If I kick straight out, I’m giving the guy in the middle a tap-in.`,
          `Out past the ${other} dot. Straight back out is trouble if there’s a stick at the top of the crease.`),
          ['I want it flat along the ice.', 'I’d angle my stick back a little.', 'I’m trying to meet it out front.',
            'I want to catch it on the heel of my stick.', 'I’d turn my pad if I had to.'],
          ['Into the corner so my D can skate onto it.', 'Wide of the circle. I hate having to look through legs for it.',
            'Past their winger if I can. He’s got the easy one if I leave it short.', 'Off the side boards so it goes past the next guy.',
            'Anywhere behind the goal line. Then I can get tight to my post.']),
      };
    }
    const stayHome = likes('Defensive Defenceman') || (tools.defensivePositioning! > tools.vision! && self.ego < 1);
    if (defender && (game ? !game.s || (stayHome && !game.g && !game.a) : stayHome)) {
      const job = tools.speed! > 4 && self.team > 0 ? 'Pick up their wide guy early. I think I can stay with him if he tries to go around me.'
        : tools.balance! > 0 && self.temper > 0 ? 'Ride guys right through the turn. If I get a shoulder in I want to stay on them till the puck’s out.'
        : tools.stickChecking! > tools.bodyChecking!
        ? p.height >= 74 ? 'Get my stick on the puck before he hits our line. I can reach him halfway to the circle but I’m backing in too far by then.'
          : 'Force more chips. If I angle my stick early enough I don’t have to try to win a wrestling match.'
        : tools.agility! > 0 ? 'Step up at the red line. I’m comfortable turning if he chips it behind me.'
          : 'Close along the wall. If I let him take the middle I have to turn both ways.';
      const load = game && previous.find(g => parseInt(g.toi) + 3 <= parseInt(game.toi));
      const thought = load ? `I’d go to the end of that one. I only played ${load.toi} against ${load.opponent}. I want to see how far back I’m starting when I’m tired.` : job;
      return {
        subject: 'his gap control',
        first: vary(game ? ask(`${game.toi} against ${night}. What would you want to change against the rush?`,
          thought, load ? `${thought} I want to close earlier.` : `I want to make it harder to carry it in. ${job}`) : target(job),
          [game ? 'I’d watch my first couple of strides coming back.' : 'I’d like to be able to stand guys up at the line.',
            'I’d like to close earlier.', 'I want a smaller gap at our line.', 'I want to make him give it up outside our end.',
            'I’d like to get up ice with our forwards.'],
          ['I can start skating backward before he’s even got the puck.', 'I’m giving guys too much room to cross over.',
            'I have to trust my partner if they chip it.', 'I’d work on matching his speed through the middle.',
            'I need to get my stick out of my feet sooner.']),
        next: vary(ask(`Their winger’s flying down your ${side}. Where do you close?`,
          blunt ? 'I want him chipping it by the red line. If I have to turn, at least I know which side he’s going.' :
            'Depends how close my partner is. I’d hate to step up at the red and give up the middle.'),
          [blunt ? 'At centre if I can.' : 'I’d have to see who’s back with me.', 'I’d line him up at the red.', 'By our blue line.',
            'I’d start just outside our end.', 'Before he gets to our dots.', 'I’ll give him the line if he’s really flying.'],
          ['I’m trying to put his hands into the boards.', 'I want to get my stick across his body before he can cut in.',
            'I’d turn and skate with him. I don’t want to cross my feet there.', 'I’m watching his chest. The puck can go by me.',
            'As soon as he drops that shoulder I’ve got to be on his hip.', 'I’d like him looking down for the puck when he goes by me.']),
      };
    }
    if ((game?.a && !game.g) || (!game?.g && (likes('Playmaker', 'Offensive Defenceman') || tools.passing! > tools.wristAccuracy! + 5))) {
      const cue = defender && game && !game.s ? `I went ${game.toi} without getting a shot on net against ${night}. If I’m that quiet they’ll sit on the pass. I’d shoot first.`
        : defender && game && game.s > 1 && self.team > 0 ? `After ${game.s} shots against ${night} I’d try a fake. Let the winger come to me and look for the back door.`
        : defender && game && game.a > 0 && self.ego > 0 ? `If I’ve already got an assist, like against ${night}, maybe I’m a little too willing to try it again.`
        : defender && game && game.a > 0 ? `Even with ${game.a === 1 ? 'the assist' : 'those assists'} against ${night}, I’d want a guy behind me first. If I miss, that puck’s coming straight back up the ice.`
        : defender && game && game.s === 1 ? `I only got one on net in ${game.toi} against ${night}. I’d have to show him a shot first.`
        : defender && tools.passing! > 0
        ? tools.slapPower! > 0 ? 'If I can get the winger to come up high on a fake. Then I’ve got room to go through the box.'
          : self.team > 0 ? 'If my partner’s backing out. If we’re both down the wall I won’t try it.'
            : 'Only if I can take it downhill a couple of steps. From the blue line I’d be hanging my guy out to dry.'
        : self.team > 0
        ? talkative ? 'I want to hear a call before I put it through somebody’s feet.' : 'I look for his blade. If it’s open I can put it hard through the seam.'
        : self.quiet > 0 ? 'I like to sell the shot and see who goes down. Sometimes I hold on too long.'
          : 'As soon as the defender reaches. There’s a little hole under his stick.';
      const job = defender ? tools.speed! > 0
        ? 'Skate it out to draw the first guy. Then hit my winger on the other side instead of trying to beat two.'
        : 'Get a shorter first pass. If I can find my centre low I don’t have to throw it all the way up the wall.'
        : tools.vision! > 0 ? 'Find the late guy more often. I can usually see him but I need to wait for him to get inside the dots.'
        : tools.puckHandling! > 0 ? 'Use my feet to open up a pass. If I beat that first guy I want to give it up before I run into the second.'
          : 'Make a play off the wall under pressure. I’d like to be able to do it on my backhand.';
      const assists = game?.a === 1 ? 'An assist' : `${game?.a} assists`;
      const detail = game?.a ? `${assists} against ${night}.` : `Think back to ${night}.`;
      const compare = game && previous.find(x => x.g && !x.a);
      const setup = game && previous.find(x => x.a > game.a);
      const lean = cue.includes(night) ? cue : compare ? `I scored against ${compare.opponent}, so I’d be tempted to shoot. ${cue}`
        : setup && self.quiet < 0.6 ? `${cue} I’d show you the ${setup.opponent} game if you want to see more of my passing.` : cue;
      return {
        subject: 'his passing under pressure',
        first: vary(game ? ask(`${detail} When do you risk a pass through the slot?`, lean)
          : target(job),
          game ? ['When the high guy turns his back.', 'If I catch their D looking at me.', 'When the goalie comes out to challenge.',
            'If the far guy’s creeping up.', 'When the first guy bites on a fake.', 'If somebody’s free off the back post.']
              : ['I’d like to get quicker at hitting the late guy.', 'I want to get more pucks inside.', 'I’m trying to get it off my stick sooner.',
                'I want to find guys cutting to the net.', 'I’d like to make more plays in traffic.'],
          [defender ? 'I’d take a step down the wall to shorten the pass.' : 'I want to put it where he can shoot off the pass.',
            'I need to see where the other guy’s stick is before I make that pass.', 'I’ll try to lift it just high enough to clear a stick.',
            'I have to get the puck out in front of my feet to make that play.', 'I’d try it on my forehand. Backhand, probably not.',
            'I’m looking for the heel of his stick. Harder to tip it away from him there.']),
        next: vary(ask('You’ve got a guy open across the slot and two sticks in the way. What do you do?',
          defender ? 'Back down the wall. If that pass gets picked off, nobody’s behind me.' :
            `I’d shoot low off the ${other} pad. Still a way to get him the puck.`),
          [self.ego > 0 ? 'I’d hang on to it.' : 'I’m looking for help.', 'Pull it back in.', 'Take a couple of steps up the wall.',
            'I’d turn my back to the middle.', 'Sell the shot.', 'I’d try to get one of those guys to chase me.',
            'Bring it down toward the goal line.'],
          ['I want the guy up high to come down and take it.', 'If they stay put I can walk right in.',
            'I’d see if I can bank it behind the net instead.', 'I’ll take the short pass back up top.',
            'If they’re both watching my stick I can put it off a skate and go get it.', 'I’ll wait for one of them to reach.',
            'I’d try to set up a give and go along the boards.', 'I’d sooner eat it than send them the other way.']),
      };
    }
    const job = defender
      ? tools.slapPower! > tools.slapAccuracy! ? 'Get it through low from the point. I’m trying to hit a stick, not the glass.'
        : 'Walk back across the blue line. Open up a lane before I wind up.'
      : likes('Sniper', 'Speedster') || blunt
        ? tools.acceleration! > 0 ? `Shoot in stride coming down the ${other}. I don’t want to glide all the way in and let him get set.`
          : tools.handEye! > 0 ? 'Shoot off a bad pass. I’m still trying to settle everything before I let it go.'
            : 'Change the angle on my wrist shot. Pull it in just enough to get it under a stick.'
        : p.weight >= 185 ? 'Get to the crease earlier. I can hold my ground there but that does me no good if the puck’s already gone by.'
          : tools.agility! > 0 ? 'Disappear behind their D and come back out in the slot. I need to get inside without taking a hit first.'
            : `Get closer. From outside the ${side} dot I’m probably just giving their goalie a whistle.`;
    const shots = (n: number) => n === 0 ? 'no shots' : n === 1 ? 'one shot' : n + ' shots';
    const shot = game?.s ? `You had ${shots(game.s)} against ${night}${game.g ? '.' : ' and didn’t score.'}` : `No shots on net against ${night}.`;
    const uncertain = game && !game.g && self.quiet > 1;
    const compare = game && previous.find(x => x.g !== game.g || Math.abs(x.s - game.s) >= 2);
    let answer = job;
    if (uncertain) answer = `Honestly, I’d have to pull up the ${night} game again. I can’t remember which ones I passed up.`;
    else if (compare && game) {
      if (compare.g && !game.g) answer = `I’d go back to the ${compare.opponent} game first. I scored there. How much time did I take to get it off that night?`;
      else if (game.g && !compare.s) answer = `I didn’t get one on net against ${compare.opponent}. I’d look at where I was picking up the puck that night.`;
      else if (game.g && !compare.g) answer = `I’m curious if I was any closer in. I put ${shots(compare.s)} on net against ${compare.opponent} and got nothing.`;
      else if (compare.s > game.s) answer = `I had ${shots(compare.s)} against ${compare.opponent}. I’d watch where I started those shifts. Was I getting the puck higher up?`;
      else if (compare.s < game.s) answer = `I had ${shots(compare.s)} against ${compare.opponent}. More this time, sure. How many did their goalie see the whole way?`;
    }
    return {
      subject: 'his shot selection',
      first: vary(game ? ask(`${shot} What would you work on?`, answer,
        ...(uncertain || answer === job ? [] : [`${answer} ${job}`])) : target(job),
        [game ? 'I’d start with where I get the puck.' : 'I’d like to get my shot off in less space.', 'I want to change my release.',
          'I’d try getting it off a little quicker.', 'I’d like to shoot more off the pass.', 'I want to put more through traffic.',
          'I’d work on shooting with my feet moving.', 'I need to get more pucks through.', 'I’d try shooting before I get crowded.'],
        [defender ? 'I’d practice with a winger coming out at me.' : 'I’d get my linemate to feed me a few bad ones in practice.',
          'I can lose a whole lane just trying to settle it.', 'If I pull it into my feet first the goalie’s got time to set up.',
          'I’d start with a shorter backswing.', 'I want to keep my head up all the way through the shot.',
          'I’m curious what happens if I choke up on my stick.', 'I’d try a snap shot even if I had room to wind up.',
          'I’d have someone come at me with a stick in the lane.']),
      next: vary(ask(uncertain ? `Forget ${night}. What’s a shot you turn down?` : 'What makes you pass up a shot?',
        defender ? 'A winger right in my lane. I’ll fake it and slide it down to the hash marks.' :
          `If I’ve got a guy coming in late on the ${side}, I like leaving it for him and going straight at the goalie.`),
        [defender ? 'A forward flying at me from the wall.' : 'If I’m right out by the boards.', 'If it’s rolling on me.',
          'If he’s square and there’s nobody at the net.', 'If I’m leaning back to reach the puck.',
          'If I see somebody coming off the bench with speed.', 'If I have to turn all the way around to get it off.',
          'When I can’t see anything but shin pads.', 'If I have to go down on a knee to get any power on it.', 'When I’ve got no room to get it up.',
          'If I’m stuck on my backhand.'],
        ['I’d put it back in the corner and go get it.', 'I want somebody cutting in behind me for a drop.', 'I’d look for a stick at the far post.',
          'I’d buy a second and see who comes free.', 'I’d put it into space for the next guy.', 'I’ll try to send it around to the other side.',
          'I’d protect it until I get a call.', 'I’d rather give it up and make the goalie move.', 'I’d have a look up top first.',
          'I’d take the short pass and ask for it right back.']),
    };
  };
  const character = (): Topic => {
    const occasion = goalie ? (game ? `After facing ${game.sa} shots against ${night},` : `After a start for ${p.team},`)
      : (game ? `After ${game.toi} against ${night},` : `Back on the bench with ${p.team},`);
    const partner = goalie ? 'your D' : defender ? 'your partner' : p.position === 'C' ? 'your winger' : 'your centre';
    if (self.lead + self.loyal > 0) {
      // The goalie sees a forecheck from the other side of the play. Keep
      // his alternate answers about that read, even late in a draft class.
      if (goalie) {
        const response = talkative ? 'I’d tell them which side I can see the forechecker on. They’re going back for it with their backs turned.'
          : tools.puckHandling! > 0 ? 'I’d ask them which side they want me leaving it on when I stop a rim.'
          : 'I’d probably listen. They can tell me if I’m late calling for the rim.';
        return {
          subject: 'how he talks to teammates',
          first: vary(ask(`${occasion} what would you talk over with ${partner}?`, response),
            ['I’d ask how early they hear me on a rim.', 'What they want me to do if I get out behind the net.',
              'Whether they want me to stop it every time.', 'How close they want me to leave it to the boards.',
              'When I should come out and play it myself.', 'Who makes the call if we both get there together.'],
            [talkative ? 'I can tell them which shoulder the pressure’s coming over.' : 'I don’t want to be yelling three things at once.',
              'If I’m leaving it I want to be back in my net before they turn up ice.', 'I’m worried about getting in their way behind the net.',
              'I’d hate to leave it right on somebody’s backhand.', 'I’d rather know before I get all the way out there.',
              'With my mask on it’s hard to tell how much they hear.']),
          next: vary(ask(`And if ${partner} saw it differently?`,
            self.temper > 1 ? 'I’d argue it. From my crease I’ve got a pretty good look at who’s coming in.'
              : 'I’d get them to walk me through it. What can they see that I can’t from my net?'),
            [self.temper > 0 ? 'I’d argue my side first.' : 'I’d let them talk first.', 'I’d ask if they can even see me.',
              'I’d take a few rims with them after practice.', 'I’d ask our other goalie what he calls.',
              'I’d get one of them to stand in my crease.', 'I’d try skating back for one myself.'],
            [self.team > 0 ? 'I’m fine trying it their way.' : 'I’d still want one try my way.', 'Maybe I’m coming out too late.',
              'I don’t want one guy expecting a pass and the other expecting me to leave it.', 'We need one call we can all hear.',
              'They might have more time than I think.', 'It looks different from behind the net.']),
        };
      }
      const response = game && game.g > 0 && self.ego > 0 ? `I’d want to see that ${night} goal again. Did he know where I’d end up or did it just work out?`
        : game && !game.s && self.quiet > 0.2 ? `I didn’t get one on net against ${night}. I’d ask him where he’d have wanted me to go for a pass.`
        : game && game.a > 0 && self.team > 0 ? 'I’d want to know if he likes the puck out ahead of him or if he wants it in his feet.'
        : talkative
        ? defender ? 'Which shoulder I want the call over when I go back for it. I’d sooner hear it twice than guess.'
          : p.position === 'C' && tools.faceoffs! > 0 && self.lead > 0.2 ? 'Where I’m pulling the draw. On my backhand I like him coming right through.'
          : game && !game.s ? `I didn’t get a shot against ${night}. I’d ask if he can even see me when I go to the far post.`
          : 'Tell him where my stick’s going to be. If I want it across the seam I have to call it before he turns.'
        : self.loyal > 0.8 ? 'I’d ask if he wants me closer when he’s under pressure. I don’t want him having to eat one on the boards.' :
          'I’d ask if I’m showing up late for that little pass off the wall. It’s hard to tell from my side.';
      return {
        subject: 'how he talks to teammates',
        first: vary(ask(`${occasion} what would you talk over with ${partner}?`, response),
          defender ? ['I’d ask which side he wants me on when he’s under pressure.', 'I’d ask how far apart he wants us on a breakout.',
                'Whether he wants the reverse on his forehand.', 'I’d ask when he wants me to come behind the net.',
                'If he wants me calling out how many are coming.']
              : [p.position === 'C' ? 'Where he wants me coming through on a breakout.' : 'Whether he wants me down below the hash marks on a breakout.',
            'I’d ask him if he’d rather have it off the glass or right on his stick.', 'I’d ask how early he wants the puck.',
            'Whether he wants it in front of him so he can skate into it.', 'If he can hear me when I’m on the far side.',
            'I’d ask him how much room he wants when he winds up.', 'Where he wants me when their D comes down the wall.',
            'I’d want to know if I’m too close to him coming out of our end.'],
          [talkative ? 'I’ll call for it all day if that helps.' : 'I’d sooner work it out now than have to yell over the crowd.',
            'When we get tired I want to know where the easy pass is.', 'If we both stop to look we’ve had it.',
            'I’m trying to figure out how we get past that first guy.', 'I hate when we have to turn back and start over.',
            'I want us going the same way before we even get the puck.', 'If we have to go off the glass I’d like us to have a shot at getting it back.',
            'It’s hard for me to tell when I’ve got someone right on me.']),
        next: vary(ask(`And if ${partner} saw it differently?`,
          self.temper > 1 ? `I’d probably argue it. Easier if we’ve got the ${night} tape in front of us.`
            : `Put the ${night} tape on and stop it before the puck comes around. I want to see what was open from his side.`),
          [self.temper > 0 ? 'I’d argue my side first.' : 'I’d probably let it go for a shift.', talkative ? 'I’d talk it through right there.' : 'I’d wait till we’re off the ice.',
            'I’d ask what I missed.', 'I’d get a couple pucks out after practice.', 'I’d want to stand where he was standing.',
            'I’d run it by our coach.', 'I’d draw it on the glass.', 'I’d ask for another crack at it.', 'I’d get us both looking at the same replay.',
            'I’d start with where the pressure was coming from.'],
          [self.team > 0 ? 'I’m fine trying it his way next time.' : 'I’d still want one try my way.', 'Maybe I’m the one who’s a stride late.',
            'I want to know when he thought I should’ve called it.', 'Can he see both guys coming? I don’t think I could.',
            'We’ve got to pick one way to do it before the next shift.', 'If I can’t get my head up I have to trust his call.',
            'I’d be asking him to show me where my stick should be.', 'I’d like him to tell me what he sees when I turn my back.',
            'If he’s got more room than I thought, that changes things.', 'He might be looking right past me at the next guy.']),
      };
    }
    const mistake = goalie ? 'You let in one you want back.' : defender ? 'Your rim gets picked off.' : 'You turn it over at their blue line.';
    const job = goalie
      ? tools.poise! > 0 ? 'finding the middle of my crease again' : self.quiet > 0 ? 'getting my breathing under control' : 'telling our D I want the next shot'
      : defender
        ? tools.strength! > 0 ? 'moving their guy out of the crease' : self.lead > 0 ? 'calling out who’s got the back door' : 'finding the nearest stick in the slot'
        : p.position === 'C' && self.team > 0 ? 'picking up the late man'
          : tools.speed! > 0 ? 'getting back inside the dots' : talkative ? 'calling out the trailer' : 'taking away the middle';
    const reaction = goalie && game && game.ga >= 4 ? `On a night like ${night}, when I gave up ${game.ga}, that’s hard. ` :
      game && !goalie && parseInt(game.toi) < 15 ? `If I’m playing ${game.toi} like I did against ${night}, I’m worried that’s it for me. ` :
      game && game.g ? `Even if I’ve scored like I did against ${night}, that one sticks with me. ` : '';
    const response = reaction + (reset ? `I’d be pretty mad. It takes me a bit to get back to just ${job}.`
      : `I try to give myself one job. Right away it’s ${job}. I can watch the rest on video.`);
    return {
      subject: 'his response to mistakes',
      first: vary(ask(`${mistake} What do you do next?`, response),
        goalie ? [reset ? 'I’d be staring at the scoreboard.' : 'I’d look down at the ice for a second.', 'I’d skate out to the hash marks.',
          'I’d get a drink and tap both posts.', 'I’d go around the net once.']
            : defender ? [reset ? 'I’d be tempted to chase it up the wall.' : 'I’d count how many they’ve got down low.', 'I’d turn back to the net.',
              'I’d yell for my partner to stay home.', 'I’d look over my shoulder for the back door.', 'I’m looking for the guy coming off the wall.']
            : [reset ? 'I’d be trying to get it right back.' : 'I’d look to see how many we’ve got back.', 'I’d turn and sprint.',
          'I’m checking who else is caught deep.', 'I’d call out where I lost it.', 'My first couple strides have to be toward our net.',
          'I’d try to get inside their guy.', 'I’d check where our D are.', 'I’m going back through the middle.'],
          goalie ? ['Then I’d scrape the snow out of my crease.', 'I’d want a nice easy one from outside to get me back in it.',
          'I’d tell our D that one’s mine.', 'I need to get my feet moving before they come at me again.']
            : [talkative ? 'I’d tell our goalie I’ve got the late guy.' : 'I’d try to take away the pass without getting in my goalie’s way.',
          'I can’t let them get a second guy through the middle.', 'I’d try to get a stick on the next pass.',
          'I’d take the guy without the puck if I can get to him.', 'I have to figure out who’s got the puck carrier.',
          'I’d hate to take a penalty trying to make up for it.', 'I’ve got to take somebody before I start thinking about the bench.',
          'I’m checking the guy coming off the bench.', 'If I’m late I can still get my stick in the lane.']),
      next: vary(ask(reset ? 'Who can get through to you then?' : 'Who gets the first look at that clip with you?',
        self.quiet > 0 ? `Nobody for a bit. I want to work it out before I sit down with ${goalie ? 'our D' : defender ? 'my partner' : 'my line'}.`
          : `I’d grab ${goalie ? 'the two guys in front of me' : defender ? 'my partner' : 'the high forward'}. Was I the only one who read it that way?`),
        goalie ? [self.quiet > 0 ? 'Just our other goalie.' : 'I’d grab the captain.', 'Our coach.', 'One of our D.',
          'I’d go to the guy who takes shots on me in warmup.', 'Somebody who saw it from the bench.', 'The assistant coach.',
          'One of the guys who kills penalties.']
        : [self.quiet > 0 ? 'Probably just one of the older guys.' : 'I’d get the captain.', 'Our coach.', 'Somebody who was on the ice with me.',
          'The last guy off before my shift.', 'Whoever was coming over the boards next.', 'Somebody who’ll tell me straight.',
          'One of the guys who kills penalties.', 'I’d want somebody who saw the whole thing from the bench.', 'The guy next to me at practice.',
          'The assistant coach.'],
          goalie ? ['I want to hear if I was set.', 'I’d ask if he thought I was guessing.', 'I’m curious whether he could see the release.',
          'I’d want to know if I’d backed in too early.']
            : defender ? ['I’d ask where the winger was when I let it go.', 'Was I looking right past an easy out?',
          'I want to know how much time I had behind our net.', 'I’d like to hear if I missed a call for a reverse.',
          'I’d ask if I had room to skate it.']
            : [self.ego > 0 ? 'I’d probably be trying to convince him there was a play there.' : 'I’d want to hear which guy I missed.',
          'I’d ask how much room I had along the wall.', 'Was there even a play there or should I have dumped it?',
          'I’d want to know who was coming behind me.', 'I’d ask if the middle was as open as I thought.',
          'I want to hear how much time I had at the line.', 'I’d be asking if our D were already changing.',
          'Could I have put it off the boards and gone around him?', 'I’d ask if I could’ve pulled up and waited.']),
    };
  };
  const role = (): Topic => {
    // Try his preferred job against the workload or results he has actually had.
    const quieter = game && previous.find(g => parseInt(g.toi) + 4 <= parseInt(game.toi));
    // When there's no clip, put two plausible habits in conflict. Hold the
    // question steady so a saved first answer can still be followed up.
    const hesitant = self.quiet > 0.65 && self.ego < 0.3;
    if (goalie) {
      if (game && (game.sa >= 33 || game.ga >= 4)) {
        const save = game.sa - game.ga;
        const read = game.ga >= 4 ? self.temper > 0
          ? `After giving up ${game.ga} I’d want to come out another foot. That might be the worst time to do it.`
          : `I’d watch the ${save} saves before I changed anything. Was I deep on those too?`
          : tools.positioning! > 0 ? `If I get ${game.sa} again I don’t want to be racing back to my post all night. Top of the paint.`
            : `I like being busy. I’d rather challenge on ${game.sa} than get ten where I’m sitting back in the net.`;
        return {
          subject: 'his depth in the crease',
          first: vary(ask(`You get the ${night} shooters again. Do you come out farther?`, read),
            [tools.positioning! > 0 ? 'I’d stay at the edge of the blue.' : 'Maybe a half step.', 'I’d check how far out I was first.',
              'Only if they’re shooting from farther out.', 'I’d wait to see the first rush.'],
            ['I want to be set before they pull it in.', 'I’m worried about losing my angle if they cut across.',
              'I’d be watching how much room I’ve got over my shoulders.', 'I have to leave myself room to back in.',
              'I don’t want to end up on my stomach if they hang on.']),
          next: vary(ask('Even with a man at the far post?', hesitant ? 'I don’t know. Can I see where my D is first?'
            : tools.lateral! < tools.positioning! ? 'No, then I’m a skate deeper. I don’t want to have to dive to get there.'
            : self.team > 0 ? 'I’d need my D to take his stick before I even think about it.'
            : 'Maybe half a step. I’m still trying to see the blade on the far side.'),
            [hesitant ? 'I’d be nervous about it.' : 'I’d take a little step back.', 'Then I’m staying in the paint.',
              'Only if my D has that guy tied up.', 'I’d be a bit closer to my line.', 'I’d keep my heels in the blue.'],
            ['I need to be a push away from that post.', 'I want to be able to see both sticks.', 'I’m watching for the pass off my pads.',
              'I’d tell our D to take the pass across.', 'I want to make him beat me clean.']),
        };
      }
      const creep = tools.lateral! + self.ego * 3 > 0;
      return {
        subject: 'his depth in the crease',
        first: vary(ask(`A shooter cuts in on your ${side}. How far out do you play him?`,
          creep
            ? blunt && tools.reflexes! > tools.positioning! ? 'Way out if he’s alone. I want him to think he has to go around me.'
              : p.height < 73 ? 'I’d have to get out past the blue. From the goal line there’s too much net over my shoulder.'
              : tools.reboundControl! > tools.lateral! && self.team > 0 ? 'Top of the blue. If I can get it into the corner I don’t have to turn and find it.'
              : tools.positioning! > 0 ? 'About a skate out. I can give it back to him as he comes down the wall.'
                : 'I’d like to be just outside the paint. I get in trouble when I come out there and stop my feet.'
            : tools.glove! > 0 ? `Stay in the blue. If I can see it on my ${side}, I’ll take my chances with my glove.`
              : p.height >= 74 ? 'Inside the paint. I can still get a shoulder on most of those without coming way out.'
                : 'Probably heels on the crease. I’d give him a little daylight to keep from getting beat around the outside.'),
          [creep ? 'I’d like both skates outside the blue.' : 'A little inside the paint.', creep ? 'Maybe a foot out.' : 'Halfway out.',
            'Right on the arc.', 'One skate on the edge.', 'Top of my crease if I can get set.', 'I’d start with my heels on the blue.'],
          [tools.glove! > 0 ? 'I want him thinking there’s room over my glove.' : 'I’d keep my glove out in front so he can’t pick that corner.',
            'I like to see how far I can get him to pull it across.', 'I’d have to keep backing up as he comes in.',
            'I don’t want to be coming out at him when he shoots.', 'If he looks down I might steal another inch.',
            'I’d check my post before he gets to the circle.']),
        next: vary(ask('He drops it. Can you get back across?',
          hesitant ? 'Depends how early I pick it up. I can get caught looking at the guy who dropped it.'
            : creep ? tools.poise! > 0 ? 'I want to stay on my feet for that. If I slide, he can wait me out.'
              : self.team > 0 ? 'I’d need a yell from the guys behind me. It’s hard to keep both sticks in sight that far out.'
              : 'That’s the hard part for me. I have to give ground as he comes in.'
            : tools.reflexes! > tools.lateral! ? 'I might be reaching with a pad. I’d rather get hit in the chest.'
            : `That’s why I stay in. One push to my ${other} and I should be there.`),
          [hesitant ? 'I’d be late if he fooled me.' : 'I think so if I stay up.', 'Only if I can see who’s coming.', 'I’d have to catch it early.',
            'I’d have a shot if he takes time to settle it.', 'Depends how hard that pass is.', 'If he shoots right away it’s going to be tight.'],
          [creep ? 'I’d open up my hips as I come back in.' : 'I want to stay as tall as I can.', 'I’d have to get my head around before I push.',
            'I can’t let my weight get out over my toes.', 'I’d be trying to beat the puck across on my feet.',
            'I’d need a good hard push off my inside edge.', 'I’m in trouble if I follow the first guy into the corner.']),
      };
    }
    if (quieter && game && (self.ego < 0 || self.team > 0)) {
      const job = defender ? 'get to the front of our net first' : p.position === 'C' ? 'get below the puck to help our D' : 'get all the way back to the weak side';
      return {
        subject: 'his play away from the puck',
        first: vary(ask(`You went from ${quieter.toi} against ${quieter.opponent} to ${game.toi} against ${night}. How do you keep those minutes?`,
          tools.stamina! > 0 ? `I have to ${job} as hard late in the third as I do in the first. That’s where I think I can earn it.`
            : `Shorter shifts. If I can’t ${job}, I’ve probably already stayed on too long.`),
          [tools.stamina! > 0 ? 'I’d ask for the tough shifts.' : 'I’d try to get off a bit quicker.', 'I’d watch my changes.',
            'I’d start with the shifts after a kill.', 'I’d watch my last few shifts back.', 'I’d want to know what the coach liked that night.'],
          [`I’ve still got to ${job} when I’m tired.`, 'I can’t get caught at the end of a long one.', 'I want to be the first guy back every time.',
            'I have to be in position when we lose it.', 'I don’t want my legs gone halfway through the third.']),
        next: vary(ask('Who notices first if you’re late getting back?',
          defender ? 'Our goalie. He can’t tie up a stick and stop the shot at the same time.'
            : 'Our D. They’re looking for me to take that extra guy.'),
          [defender ? 'My partner.' : 'The guy back there on his own.', 'Our goalie.', 'The guys on the bench.', 'Whoever’s on the far side.',
            'Their coach if he’s watching the changes.'],
          [defender ? 'There’s a free stick in front.' : 'That’s a free pass right through the middle.', 'I’d be chasing somebody into our end.',
            'They’ve got an extra man until I get there.', 'I’d be reaching for a guy I should’ve been in front of.',
            'They’d be getting to the net before me.']),
      };
    }
    if (p.position === 'C' && tools.faceoffs! + self.lead > 0) {
      const tie = tools.strength! + self.temper > tools.acceleration!;
      const shot = tools.shotBlocking! > tools.stickChecking!;
      return {
        subject: 'his play away from the puck',
        first: vary(ask(`You lose a draw on the ${side} side in your end. Where do you go?`,
          tie ? shot ? 'I’d try to walk him out of the lane. I’m fine getting hit with one if the goalie can see it.'
            : self.temper > 0 ? 'I’d lift his stick right off the draw. Don’t let him touch it twice.'
            : 'Tie up the centre. I don’t want him getting a free run at our goalie.'
            : talkative ? 'I’m calling out who’s going high. Then I want to beat my guy to the inside dot.'
            : shot ? 'Back through the circle, facing the point. I’ve got to get in front of that first shot.'
            : tools.speed! > 0 ? 'Beat my guy back to the net and get my stick into the lane before their D gets it.'
              : 'I’m staying low. I want to see the puck and the guy I lost the draw to.'),
          [tie ? 'I’d stay on his hands.' : 'I’d turn back toward our net.', 'I want the inside of the circle.', 'I’m going straight to the slot.',
            'I’d come back a stride or two.', 'I’m trying to beat him to the hash marks.'],
          [shot ? 'I’d like to be in front of that first shot.' : 'I’m looking for a stick to tie up.', 'I have to keep him out of my goalie’s eyes.',
            'I don’t want him walking in for a tip.', 'I’m worried about the winger cutting across.', 'I’d check the far post for the other winger.']),
        next: vary(ask('What if their centre goes straight out to the point?',
          hesitant ? 'That’s where I get caught between two guys. I’d need to know who my winger has.'
            : tie && self.temper > 0 ? 'I might go with him too far. I want to win that puck back.'
            : talkative ? 'Call a switch with my winger. He’s already halfway there.'
            : shot ? 'I’ll stay put. If he gets it back for a one-timer I’m still in the lane.'
            : self.team > 0 ? 'I’m looking over my shoulder. Our weak side D might have two guys now.'
            : 'I’ll take whoever cuts down through me. I won’t follow him all the way out.'),
          [talkative ? 'I’d yell for the switch.' : 'I’d check who my winger has.', 'I’d let him go if I can.', 'I’d go halfway with him.',
            'I’d stay below him.', 'I’d want a call from our D.'],
          [shot ? 'I want to stay in the shooting lane.' : 'I’d still have my stick in the lane back down low.',
            'I’m looking for the guy coming down in his place.', 'I can’t leave our D alone in front.', 'I want to see if he’s winding up for a shot.',
            'If he comes right back down he’s mine.']),
      };
    }
    if (defender && (likes('Offensive Defenceman', 'Two-Way Defenceman') || self.team > 0)) {
      const off = p.position[0] !== p.shoots;
      const carry = tools.agility! + self.ego > tools.passing!;
      const pressure = hesitant ? 'I’m probably eating it there. I’d need to see who’s coming back to help.'
        : carry ? tools.puckHandling! > tools.speed! ? 'Show him the pass and drag it into my feet. I’d try to go under his stick.'
          : 'I’ll take it up ice myself if I can beat his first two strides.'
        : talkative && self.team > 0 ? 'I’d yell for a reverse. My partner needs a head start if I’m going to leave it for him.'
        : tools.poise! < 0 ? 'Off the glass. I’d take the icing if I had to.'
        : `Back behind our net. Get it to the ${p.position === 'RD' ? 'left' : 'right'} side before they can squeeze us.`;
      return {
        subject: 'his first pass',
        first: vary(ask(`You shoot ${side} and play the ${p.position === 'LD' ? 'left' : 'right'} side. What’s your first look on a rim?`,
          !off && game && !game.a && previous.some(g => g.a) ? `My winger. I’d check the ${night} tape. Was I waiting for him to stop before I moved it?`
            : off
            ? tools.passing! > 0 ? 'I’ll try the little backhand to my centre. I want him calling for it early.'
              : 'I’m on my backhand there. I’d like my centre close so I can slip it to him without having to turn.'
            : carry ? tools.balance! > 0 ? 'My winger. I can take the hit if it buys him a second to get free.'
              : 'I’ll skate it up the wall until somebody comes at me. I want my winger cutting in behind him.'
            : talkative && tools.passing! > tools.vision! ? 'I’d call my winger down to the hash marks before it gets to me. One touch and he’s gone.'
            : tools.vision! > 0 ? 'Up the wall. If their guy stays home I can hit my winger up near the line.'
              : self.team > 0 ? 'I’ll look for my winger low. I’d sooner give him a short one and skate into it behind him.'
                : 'Up my wall. If the winger’s got his feet moving I can put it hard on his tape on my forehand.'),
          [off ? 'I need my centre underneath me.' : 'I’d look for the winger on my side.', off ? 'I’d check the middle.' : 'Straight up my wall.', off ? 'How low is my centre?' : 'I want my winger moving.', off ? 'I’d be looking for our centre’s stick.' : 'How much room has my winger got?', off ? 'I want a call from our centre.' : 'I want a call from the wing.'],
          [carry ? 'If I’ve got time I’d take a couple strides first.' : 'I’d like to move it before they get to me.',
            'I’d try to put it a bit in front of him.', 'I’d look over my shoulder while it’s coming around.',
            'I’d like to know before I even touch it if he’s got a guy on him.', 'I need my feet pointed up ice before I make that pass.',
            'I want it flat so he can play it right back to me.']),
        next: vary(ask(off ? 'Your centre’s covered. Where do you go?' : 'Their D pinches on your winger. Now what?', pressure),
          [carry ? 'I’d pull it off the wall.' : 'I’d turn back.', 'That pass is out.', 'I’m hanging on to it.', 'I’d take the hit first.',
            'I’d get my back to the boards.', 'I’d let them come to me.'],
          ['I’d try the other side behind our net.', 'I’d look for my partner.', 'I want the far winger coming across.',
            'If they send two guys I’d put it up off the glass.', 'Somebody’s open if I can just get a look.',
            'I’d try to go up the boards off the glass.', 'I might have to pin it there for a second.']),
      };
    }
    if (defender || likes('Two-Way Forward', 'Shutdown Forward', 'Grinder') || self.team > 1) {
      if (p.position === 'LW' || p.position === 'RW') {
        const high = tools.speed! + self.ego > tools.defensivePositioning!;
        const body = tools.bodyChecking! > tools.stickChecking!;
        const spot = high ? body ? 'Right up on their D. I want to meet him at the wall if he tries to pinch.'
          : 'A stride inside their point man. If I pick one off I want him chasing me.'
          : hesitant ? 'Probably too low. I’m worried about the pass across and I start drifting in.'
          : tools.shotBlocking! > 0 ? body ? 'A couple strides off the wall. Close enough to get in front of one or finish a check if he pinches.'
            : 'Between the dots and the point. I want to get in the shooting lane before he winds up.'
          : talkative ? 'At the top of the circle. If their weak side guy disappears I’m yelling for help.'
          : 'I’ll give their D a little room. I’m more worried about the guy slipping in behind me.';
        return {
          subject: 'his play away from the puck',
          first: vary(ask(`You’re protecting a lead for ${p.team}. Where are you without the puck?`, spot),
            [high ? 'A stride below the blue.' : 'Near the top of the circle.', 'Inside their point man.', 'A bit off the wall.',
              'High enough to see their D.', 'Just above the dots.', 'I’d stay on the edge of the circle.', 'Low enough to help my centre.'],
            [body ? 'I want to be there if their D comes down the wall.' : 'I’m trying to get my stick in front of their D.',
              'I’d keep an eye on their weak side guy.', 'I need to get in front of anything from the point.', 'I’m watching for the pass across the top.',
              'I’d be ready to get it out if it comes up the boards.', 'I’d be checking over my shoulder for a switch.',
              'I want to be able to turn up ice if we get it back.']),
          next: vary(ask('And if the puck comes loose in the corner?',
            hesitant ? 'I’d be tempted to go. I don’t know how far I’d get before I checked behind me.'
              : high && self.team < 0 ? 'I’m looking up ice already. I want that chip off the glass.'
              : high ? 'I’d curl just below my guy. If we win it he has to turn to stay with me.'
              : body ? 'If my centre’s tied up I’ll go dig it out. Otherwise I’m staying above him.'
              : tools.passing! > 0 ? 'I’m showing my blade on the wall. I want to give our D a way out.'
              : 'I’d take away the pass back to the point. We’re in trouble if it gets by me.'),
            [high ? 'I’d give my guy a step.' : 'I’m checking where my centre is.', 'I’d come down a couple of strides.', 'I’d hold up at the hash marks.',
              'I’d get over to the wall.', 'I’d turn so I can see the point.', 'I’d wait to see who gets there first.',
              'I’d take a quick look behind me.'],
            [body ? 'I’m ready to pin their D if he pinches.' : 'I’m trying to keep it away from their D.', 'I’d ask for it up the boards.',
              'I’m looking for the pass up top.', 'I have to be ready to take a rim on my skates.', 'If we lose that race I need to get back up high.',
              'I’d want our D to know I’m there for the short pass.', 'I don’t want three of us going after it.']),
        };
      }
      const space = defender ? 'at the back post' : 'above the hash marks';
      const job = tools.strength! > 0 ? `I’ll get underneath my guy ${space} and turn him toward the wall.`
        : tools.stickChecking! > 0 ? `Let me take the stick ${space}. If I chase the puck I lose him.`
          : talkative ? `I’ll take the guy ${space} and let everyone else know to stay low.` : `I’m staying ${space}. I can take away the lane without leaving my guy.`;
      return {
        subject: 'his play away from the puck',
        first: vary(ask(`You’re protecting a lead for ${p.team}. Where are you without the puck?`,
          job),
          [defender ? 'At the edge of the paint.' : 'Between the dots.', 'Just inside my guy.', 'Low in our end.', 'Right on his hip.',
            'Between my guy and our goalie.'],
          [talkative ? 'I want our goalie to tell me if I’m in his way.' : 'I’m trying to stay out of our goalie’s way.',
            'I’m looking for a stick to lift.', 'I’d let him have the outside.', 'I’m watching for the pass from behind our net.',
            'I’d check who’s going around the back.']),
        next: vary(ask('And if the puck comes loose in the corner?',
          defender ? 'I need a call before I leave that post. Once I go I can’t get back through him.'
            : 'I’m staying between my guy and our net until somebody comes down to help.'),
          [defender ? 'I’d check where my partner is.' : 'I’m checking where our D are.', 'I’d take a stride toward it.',
            'I’d count how many of us are low.', 'I’m checking the back post first.', 'I’d get my stick in the lane.'],
          [talkative ? 'I’d call for help in front.' : 'I need to hear somebody before I go.', 'I can’t leave my guy alone.',
            'I’d go if I can beat him there.', 'I’d try to force the pass up the boards.', 'I want somebody between me and the net if I miss it.']),
      };
    }
    if (likes('Power Forward', 'Enforcer') || p.weight >= 190 || self.temper > 1) {
      return {
        subject: 'his net drives',
        first: vary(ask(`You’re coming in on the ${side}. How do you get inside a bigger defender?`,
          game && !game.s ? `I didn’t get one through against ${night}. I’d try coming off the wall a step sooner, before he’s into my hands.`
            : tools.puckHandling! > tools.balance! ? 'Push it underneath his stick. I can get around his hip if he looks down.'
            : tools.balance! > 2 ? 'I’ll lean way in on my inside edge. If he misses my shoulder I can get under his arm.'
            : tools.acceleration! > 0 ? 'A little stutter step by the hash marks. As soon as he turns I can cut across him.'
            : p.weight >= 190 ? 'I’ll give him my shoulder and try to get my bottom hand through. I can carry him a few feet.'
            : 'I have to beat his feet first. If he gets his hips across me I’m staying outside.'),
          [p.weight >= 190 ? 'I’d put my shoulder down.' : 'I’d try a head fake.', 'I’d start wide.', 'I’d push it ahead a little.',
            'I’d show him the puck.', 'I’d change speeds first.', 'I’d sell the shot.'],
          ['I need to get my inside leg across him.', 'As soon as his stick comes out I’m going through his hands.',
            'I want him reaching when I take that first step inside.', 'I’d have to turn his feet before I cut.',
            'If I get my hip in front I can hold him off.', 'I want to beat him to the dot and lean in.']),
        next: vary(ask('He’s got you outside. Do you pull up?',
          hesitant ? 'Maybe. I’d want to know where the help is before I hit the brakes.'
            : tools.agility! > tools.strength! ? 'Hard stop, then cut back. I want him to go past me.'
            : self.team >= 0 ? 'Yeah. Let the second guy come through, then follow his stick to the crease.'
            : 'I’d take it behind the net and try to stuff it on the other side.'),
          [hesitant ? 'I’d have to see who’s with me.' : 'I might take it down a bit farther.', 'I’d turn back up the wall.', 'I’d put the brakes on.',
            'I’d wait till he’s got both feet going.', 'I’d try to get him to go by me.', 'I’d curl back.'],
          [self.team > 0 ? 'I’d look for the late guy.' : 'If he loses an edge I’m taking it right to the net.',
            'I want to find somebody coming down the other side.', 'I’d like to make him turn twice.', 'I can still put it through the crease.',
            'I need to get my hands free before I try anything.', 'If he stays with me I’d put it behind the net.']),
      };
    }
    return {
      subject: 'his rush game',
      first: vary(ask(`If we moved you to the ${other} side on a rush, what opens up?`,
        game && game.s >= 3 && !game.g ? `I’d have the one-timer. After ${game.s} shots and nothing against ${night}, I’d love to get one off that fast.`
          : likes('Speedster', 'Sniper') || blunt
          ? tools.wristPower! > 0 ? 'I can cut across him and shoot off my inside foot. I don’t have to open up for it.'
            : 'I can pull it in and use their guy as a screen. I like the low shot back across.'
          : tools.handEye! > 0 ? 'If the puck comes across it’s on my forehand. I can hit it right away.'
          : 'I’d have my forehand in the middle. I can show shot and still send it across.'),
        [blunt ? 'I can shoot right away.' : 'I’d have my stick on the inside.', 'I’d be facing the pass.', 'I can pull it right across my body.',
          'I’d have a better look at the far side.', 'I’d get a shot from closer to the middle.', 'I can open up coming over the line.'],
        ['I’d try to shoot back where the goalie came from.', 'If he gets his stick under mine I can still kick it across.',
          'I’d want it early before their D can close.', 'I’d try to hide the release behind their D.',
          'I’d like to hit it before the goalie gets across.', 'I’d look for a pass I can lean into.']),
      next: vary(ask(`And on the ${side}?`,
        self.ego > 0 ? 'I’d try to beat him wide. I can keep my body between him and the puck.' :
          'Keep it out by the boards and give my linemate room to come through the middle.'),
        [self.ego > 0 ? 'I’d race him to the corner.' : 'I’d give the guy in the middle some room.', 'I’d stay out near the boards.',
          'I’d keep the puck wide.', 'I’d go around him.', 'I’d come down the wall.', 'I’d try to turn him outside.'],
        ['I’d be looking to put it through the crease.', 'I can use my hip to keep him off my stick.',
          'If he reaches I can tuck it under his stick.', 'I’d try to beat him to the goal line.',
          'I can take it right off the boards on my forehand.', 'I’d try to get a shot off the far pad.',
          'I’d take him with me and leave it for the next guy.']),
    };
  };
  return { game: gameRead(), character: character(), type: role() };
}

/** Only a game-defined topic can leave the interview. Old wording stays
 * readable, but arbitrary text in an imported subject is not a scout brief. */
export function matchesInterviewTopic(st: LeagueState, p: Prospect, turn: InterviewTurn): boolean {
  const played = Number(turn.key.split('.')[1]);
  return Number.isSafeInteger(played) && played >= 0 && played <= (p.lines.find(l => l[0] === p.year - 1)?.[2] ?? 0)
    && turn.subject === topics(st, p, played)[turn.focus]?.subject;
}

function options(st: LeagueState, p: Prospect, turns: InterviewTurn[]): Option[] {
  const draft = st.draft;
  if (!st.talk || isRealProspect(p) || p.club !== null || p.picked !== null || p.year !== (draft?.year ?? draftYear(st))
      || draft?.done || draft?.interviewsClosed || (draft?.at ?? 0) !== 0) return [];
  // Appending even an offline answer before an imported turn would make
  // the next save unreadable. Leave those notes alone until their date.
  const prior = turns.at(-1);
  if (prior && prior.date > todayOf(st)) return [];
  const index = p.lines.find(l => l[0] === p.year - 1)?.[2] ?? 0;
  const reads = topics(st, p, index);
  const result: Option[] = [];
  if (prior && !prior.key.endsWith('.next')) {
    // The same clip even after the next month of games or a reload. Game numbers
    // start at one here. Zero means we met before his first game.
    const played = Number(prior.key.split('.')[1]);
    const response = (played === index ? reads : topics(st, p, played))[prior.focus];
    if (prior.subject === response.subject && prior.question === response.first.question) {
      result.push({ ...response.next, key: prior.key + '.next', focus: prior.focus, subject: prior.subject });
    }
  }
  for (const focus of ['game', 'character', 'type'] as const) {
    if (turns.some(t => t.focus === focus)) continue;
    const topic = reads[focus];
    const stamp = [st.seed, st.userClub, p.id, todayOf(st), prior?.key, topic.first.question].join('|');
    result.push({ key: `${focus}.${index}.${hashString(stamp)}`, focus, subject: topic.subject, ...topic.first });
  }
  return unheard(st, p, result);
}

export function interviewView(st: LeagueState, p: Prospect): InterviewView {
  const turns = isRealProspect(p) ? [] : interviewFor(st, p.id)?.turns ?? [];
  return { turns, choices: options(st, p, turns).map(({ key, question }) => ({ key, question })) };
}

function optionFor(st: LeagueState, id: string, key: string): Option | undefined {
  const p = st.prospects?.find(x => x.id === id);
  return p && options(st, p, interviewFor(st, id)?.turns ?? []).find(x => x.key === key);
}

/** Give the writer the prospect's perspective, not the fallback dialogue,
 * private reports, ability scores or the GM's other interviews. The question
 * fixes the hockey decision, including the outlet the follow-up challenges. */
function voiceFacts(st: LeagueState, p: Prospect, option: Option, turns: InterviewTurn[], currentGames: number) {
  const { name, team, league, position, shoots } = p;
  const { subject, question, key } = option;
  const goalie = position === 'G';
  const defender = position === 'LD' || position === 'RD';
  const side = shoots === 'R' ? 'right' : 'left';
  const self = personalityOf(st.seed, p.id);
  const tools = attrValues(p, st.seed);
  const disposition = {
    inConversation: self.quiet > .65 ? 'careful with an unfamiliar GM' : self.lead > self.quiet ? 'comfortable speaking first' : 'listens before weighing in',
    underPressure: self.temper > self.team ? 'may need a moment to reset' : 'looks for the next job',
    priority: self.ego > .75 ? 'earning a bigger assignment' : self.loyal > .8 ? 'protecting the guys around him'
      : self.team > self.ego ? 'making the next play easier for a teammate' : 'showing what he can do himself',
  };
  // These are preferences, not events. In particular a box score can't
  // establish who missed an assignment, or how a puck went in.
  const approach = () => {
    switch (subject) {
      case 'his first pass': return position[0] !== shoots ? 'first outlet on a rim is his centre on the backhand' : 'first outlet on a rim is his winger on the wall';
      case 'his gap control': return tools.stickChecking! > tools.bodyChecking! ? 'closing with his reach' : 'taking away space with his body';
      case 'his shot selection': return defender ? 'getting a point shot through traffic' : tools.acceleration! > 0 ? 'shooting in stride' : 'getting inside the dots before shooting';
      case 'his passing under pressure': return tools.vision! > tools.puckHandling! ? 'spotting a late option before the puck arrives' : 'drawing a defender before moving the puck';
      case 'his rebound control': return tools.glove! > tools.blocker! ? 'catching pucks cleanly' : 'directing rebounds away from the middle';
      case 'his depth in the crease': return tools.lateral! > tools.positioning! ? 'trusts his push back across' : 'wants to be set early';
      case 'his play away from the puck': return defender ? 'arriving at the net front in time' : position === 'C' ? 'supporting his defence down low' : 'getting back on the weak side';
      case 'his net drives': return tools.balance! > tools.speed! ? 'holding his ground in contact' : 'beating the defender to the inside';
      case 'his rush game': return tools.speed! > tools.puckHandling! ? 'turning a defender with speed' : 'moving the puck across his body';
      case 'how he talks to teammates': return goalie ? 'communicating on retrievals behind the net' : defender ? 'helping his partner on the breakout' : 'timing a pass with a linemate';
      default: return self.quiet > 0 ? 'working through a mistake himself before discussing it' : 'checking a mistake with someone who had a different angle';
    }
  };
  // A follow-up is still about the same night, even after another month.
  const played = Number(key.split('.')[1]);
  const games = Array.from({ length: Math.min(5, played) }, (_, i) => {
    const g = gameOf(p, st.seed, st.season, played - i - 1);
    const fixture = { date: g.date, opponent: g.opponent, away: g.away };
    return goalie ? { ...fixture, shotsAgainst: g.sa, goalsAgainst: g.ga }
      : { ...fixture, iceTime: g.toi, goals: g.g, assists: g.a, shots: g.s };
  });
  const history = turns.map(({ question, reply, date }) => ({ question, reply, date }));
  // The date of this reply can be weeks after the question. Compare game
  // numbers, since even the opponent and rink can be the same on a later night.
  const timing: { speakingDate?: string; latestGameStillCurrent?: boolean } = {};
  const today = todayOf(st);
  if (/^\d{4}-\d{2}-\d{2}$/.test(today)) {
    timing.speakingDate = today;
    const askedOn = key.endsWith('.next') ? turns.at(-1)?.date : today;
    if (games[0] && askedOn && games[0].date <= askedOn && Number.isSafeInteger(currentGames)
      && p.lines.filter(l => l[0] === p.year - 1).length === 1) {
      timing.latestGameStillCurrent = played === currentGames;
    }
  }
  return {
    speaker: { name, team, league, position, ...(goalie ? { catches: side } : { shoots: side }) },
    ...(option.focus === 'game' && !played ? { assignmentHeWantsToEarn: assignment(p, self, tools) } : {}),
    disposition, approach: approach(), subject, question, followUp: key.endsWith('.next'), history, games, ...timing,
  };
}

export type InterviewVoice = { k: string; facts: ReturnType<typeof voiceFacts> };

export function interviewVoice(st: LeagueState, id: string, key: string): InterviewVoice | undefined {
  const p = st.prospects?.find(x => x.id === id);
  const option = optionFor(st, id, key);
  if (!p || !option) return;
  // Don't turn an imported question key into a future game or write a
  // follow-up to an answer the speaker cannot safely recall.
  const played = p.lines.find(l => l[0] === p.year - 1)?.[2] ?? 0;
  const turns = privateInterviewTurns(st, id, todayOf(st));
  if (turns.length !== (interviewFor(st, id)?.turns.length ?? 0)) return;
  let previous = 0;
  for (const turn of turns) {
    const count = Number(turn.key.split('.')[1]);
    if (count < previous || count > played) return;
    previous = count;
  }
  const facts = voiceFacts(st, p, option, turns, played);
  const stamp = JSON.stringify([st.seed, st.userClub, id, todayOf(st), key, facts]);
  return { k: 'interview:' + hashString(stamp), facts };
}

// The live writer is untrusted. Even when a model's wording is accepted,
// it cannot change the recorded question, subject, scout check or outcome.
// An otherwise valid repeat (null) can be rewritten. Malformed text
// (undefined) goes straight to the same written fallback.
function freshReply(st: LeagueState, text: string): string | null | undefined {
  if (typeof text !== 'string' || text.length > SAID_MAX || /[<>\u0000-\u0008\u000e-\u001f]/.test(text)) return;
  const reply = clean(text);
  if (!/\p{L}/u.test(reply)) return;
  const repeats = repeatsReply(reply);
  for (const record of st.talk?.interviews ?? []) {
    if (record.team !== st.userClub) continue;
    for (const previous of record.turns) {
      if (repeats(previous.reply)) return null;
    }
  }
  return reply;
}

/** Check locally so a rewrite never needs another prospect's words. */
export function isRepeatedInterviewReply(st: LeagueState, id: string, key: string, k: string, text: string): boolean {
  const voice = interviewVoice(st, id, key);
  return voice !== undefined && voice.k === k && freshReply(st, text) === null;
}

/** Offline and older clients can still choose a written alternative. */
export function interviewOptions(st: LeagueState, id: string, key: string): string[] {
  return optionFor(st, id, key)?.replies ?? [];
}

export function interviewTurn(st: LeagueState, id: string, key: string, choice = 0, generated?: { k: string; text: string }): LeagueState {
  const option = optionFor(st, id, key);
  if (!st.talk || !option || !Number.isSafeInteger(choice) || choice < 0 || choice >= option.replies.length) return st;
  if (generated !== undefined && (!generated || interviewVoice(st, id, key)?.k !== generated.k)) return st;
  const { question, focus, subject } = option;
  const reply = (generated && freshReply(st, generated.text)) ?? option.replies[choice]!;
  const turn = { key, date: todayOf(st), question, reply, focus, subject };
  const prior = interviewFor(st, id);
  const record = { ...prior, id, team: st.userClub, year: st.draft?.year ?? draftYear(st), turns: [...(prior?.turns ?? []), turn] };
  const interviews = [...(st.talk.interviews ?? []).filter(r => r !== prior), record].slice(-INTERVIEW_CAP);
  return { ...st, talk: { ...st.talk, interviews } };
}
