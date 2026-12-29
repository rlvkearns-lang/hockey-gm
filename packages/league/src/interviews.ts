/** Private pre-draft exchanges. Only answered questions enter Talk. A scout can be
 * asked to check a subject, but the original words stay with the player and GM. */
import { draftYear } from './draft';
import { gameOf } from './games';
import { attrValues, makeupOf, personalityOf } from './makeup';
import { isRealProspect } from './prospects';
import { INTERVIEW_CAP, todayOf } from './talk';
import type { LeagueState, Prospect } from './types';
import { hashString } from './util';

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

type Focus = InterviewTurn['focus'];
type Question = { question: string; replies: string[] };
type Topic = { subject: string; first: Question; next: Question };
type Option = Question & { key: string; subject: string; focus: Focus };
const ask = (question: string, ...replies: string[]): Question => {
  const tidy = (line: string) => line.replace(/\.\./g, '.');
  return { question: tidy(question), replies: replies.map(tidy) };
};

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
    const wish = goalie
      ? self.ego > 0 ? 'I want both starts on a weekend.' : self.lead > 0 ? 'I want the guys to trust me killing a five-on-three.' : 'I’d like to get the road starts.'
      : defender
        ? tools.stamina! > 0 ? 'I want to be out there late protecting a lead.' : self.team > 0 ? 'I’d like the other team’s top line.' : 'I’d like the first shift after we give one up.'
        : p.position === 'C' && tools.faceoffs! > 0 && self.lead > 0.2 ? 'I want the draw in their end with a minute left.'
          : self.ego > 0 ? 'I’d like a spot on the first power play.' : tools.speed! > 0 ? 'I want to be the first guy over the boards in overtime.' : 'I want to be out there when we pull our goalie.';
    const target = (aim: string): Question => {
      const full = self.lead > 0.5 ? `${wish} ${aim}` : `${aim} ${wish}`;
      return self.ego > 0.75 ? ask(goal, full, `${wish} To get there? ${aim}`) : self.quiet > 0.8 ? ask(goal, aim, full) : ask(goal, full, aim);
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
        first: game ? ask(`You faced ${game.sa} shots against ${night}. Where do you start on video?`,
          review, review.includes(cue) ? cue : `${review} ${cue}`) : target(cue),
        next: ask('Low shot to your blocker side. Where do you want it?',
          `Past the dot on my ${other}. If I kick straight out, I’m giving the guy in the middle a tap-in.`,
          `Out past the ${other} dot. Straight back out is trouble if there’s a stick at the top of the crease.`),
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
        first: game ? ask(`${game.toi} against ${night}. What would you want to change against the rush?`,
          thought, load ? `${thought} I want to close earlier.` : `I want to make it harder to carry it in. ${job}`) : target(job),
        next: ask(`He’s got speed down your ${side}. Where do you close?`,
          blunt ? 'I want him chipping it by the red line. If I have to turn, at least I know which side he’s going.' :
            'Depends how close my partner is. I’d hate to step up at the red and give up the middle.'),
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
        first: game ? ask(`${detail} When do you risk a pass through the slot?`, lean, `From my ${side} side? ${lean}`)
          : target(job),
        next: ask('Both sticks in the lane. What do you do then?',
          defender ? 'Back down the wall. If that pass gets picked off, nobody’s behind me.' :
            `I’d shoot low off the ${other} pad. Still a way to get him the puck.`),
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
      first: game ? ask(`${shot} What would you work on?`, answer,
        ...(uncertain ? [] : [answer === job ? `One thing I’d like to change. ${job}` : `${answer} ${job}`])) : target(job),
      next: ask(uncertain ? `Forget ${night}. What’s a shot you turn down?` : 'What gets you to pass it up?',
        defender ? 'A winger right in my lane. I’ll fake it and slide it down to the hash marks.' :
          `If I’ve got a guy coming in late on the ${side}, I like leaving it for him and going straight at the goalie.`),
    };
  };
  const character = (): Topic => {
    const occasion = goalie ? (game ? `After facing ${game.sa} shots against ${night},` : `After a start for ${p.team},`)
      : (game ? `After ${game.toi} against ${night},` : `Back on the bench with ${p.team},`);
    const partner = goalie ? 'your D' : defender ? 'your partner' : p.position === 'C' ? 'your winger' : 'your centre';
    if (self.lead + self.loyal > 0) {
      const response = game && game.g > 0 && self.ego > 0 ? `I’d want to see that ${night} goal again. Did he know where I’d end up or did it just work out?`
        : game && !goalie && !game.s && self.quiet > 0.2 ? `I didn’t get one on net against ${night}. I’d ask him where he’d have wanted me to go for a pass.`
        : game && game.a > 0 && self.team > 0 ? 'I’d want to know if he likes the puck out ahead of him or if he wants it in his feet.'
        : talkative
        ? goalie ? 'I’d tell them which side I can see around the screen. Sometimes I’ve got two of our own sweaters blocking me.'
          : defender ? 'Which shoulder I want the call over when I go back for it. I’d sooner hear it twice than guess.'
          : p.position === 'C' && tools.faceoffs! > 0 && self.lead > 0.2 ? 'Where I’m pulling the draw. On my backhand I like him coming right through.'
          : game && !game.s ? `I didn’t get a shot against ${night}. I’d ask if he can even see me when I go to the far post.`
          : 'Tell him where my stick’s going to be. If I want it across the seam I have to call it before he turns.'
        : goalie ? tools.puckHandling! > 0 ? 'I’d ask them which side they want me leaving it on when I stop a rim.' : 'I’d probably listen. They can tell me if I’m late calling for the rim.'
          : self.loyal > 0.8 ? 'I’d ask if he wants me closer when he’s under pressure. I don’t want him having to eat one on the boards.' :
          'I’d ask if I’m showing up late for that little pass off the wall. It’s hard to tell from my side.';
      return {
        subject: 'how he talks to teammates',
        first: ask(`${occasion} what would you talk over with ${partner}?`, response, `Just us? ${response}`),
        next: ask(`And if ${partner} saw it differently?`,
          self.temper > 1 ? `I’d probably argue it. Easier if we’ve got the ${night} tape in front of us.`
            : `Put the ${night} tape on and stop it before the puck comes around. I want to see what was open from ${goalie ? 'their' : 'his'} side.`),
      };
    }
    const mistake = goalie ? 'You let in one you want back.' : defender ? 'Your rim gets picked off.' : 'You turn it over at their blue line.';
    const job = goalie
      ? tools.poise! > 0 ? 'working out which way their centre’s going to pull the draw' : self.quiet > 0 ? 'getting my breathing under control' : 'calling out who’s next over the boards'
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
      first: ask(`${mistake} What do you do next?`, response, `With ${p.team}? ${response}`),
      next: ask(reset ? 'Who can get through to you then?' : 'Who gets the first look at that clip with you?',
        self.quiet > 0 ? `Nobody for a bit. I want to work it out before I sit down with ${goalie ? 'our D' : defender ? 'my partner' : 'my line'}.`
          : `I’d grab ${goalie ? 'the two guys in front of me' : defender ? 'my partner' : 'the high forward'}. Was I the only one who read it that way?`),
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
          first: ask(`You get the ${night} shooters again. Do you come out farther?`, read),
          next: ask('Even with a man at the far post?', hesitant ? 'I don’t know. Can I see where my D is first?'
            : tools.lateral! < tools.positioning! ? 'No, then I’m a skate deeper. I don’t want to have to dive to get there.'
            : self.team > 0 ? 'I’d need my D to take his stick before I even think about it.'
            : 'Maybe half a step. I’m still trying to see the blade on the far side.'),
        };
      }
      const creep = tools.lateral! + self.ego * 3 > 0;
      return {
        subject: 'his depth in the crease',
        first: ask(`A shooter cuts in on your ${side}. How far out do you play him?`,
          creep
            ? blunt && tools.reflexes! > tools.positioning! ? 'Way out if he’s alone. I want him to think he has to go around me.'
              : p.height < 73 ? 'I’d have to get out past the blue. From the goal line there’s too much net over my shoulder.'
              : tools.reboundControl! > tools.lateral! && self.team > 0 ? 'Top of the blue. If I can get it into the corner I don’t have to turn and find it.'
              : tools.positioning! > 0 ? 'About a skate out. I can give it back to him as he comes down the wall.'
                : 'I’d like to be just outside the paint. I get in trouble when I come out there and stop my feet.'
            : tools.glove! > 0 ? `Stay in the blue. If I can see it on my ${side}, I’ll take my chances with my glove.`
              : p.height >= 74 ? 'Inside the paint. I can still get a shoulder on most of those without coming way out.'
                : 'Probably heels on the crease. I’d give him a little daylight to keep from getting beat around the outside.'),
        next: ask('He drops it. Can you get back across?',
          hesitant ? 'Depends how early I pick it up. I can get caught looking at the guy who dropped it.'
            : creep ? tools.poise! > 0 ? 'I want to stay on my feet for that. If I slide, he can wait me out.'
              : self.team > 0 ? 'I’d need a yell from the guys behind me. It’s hard to keep both sticks in sight that far out.'
              : 'That’s the hard part for me. I have to give ground as he comes in.'
            : tools.reflexes! > tools.lateral! ? 'I might be reaching with a pad. I’d rather get hit in the chest.'
            : `That’s why I stay in. One push to my ${other} and I should be there.`),
      };
    }
    if (quieter && game && (self.ego < 0 || self.team > 0)) {
      const job = defender ? 'get to the front of our net first' : p.position === 'C' ? 'get below the puck to help our D' : 'get all the way back to the weak side';
      return {
        subject: 'his play away from the puck',
        first: ask(`You went from ${quieter.toi} against ${quieter.opponent} to ${game.toi} against ${night}. How do you keep those minutes?`,
          tools.stamina! > 0 ? `I have to ${job} as hard late in the third as I do in the first. That’s where I think I can earn it.`
            : `Shorter shifts. If I can’t ${job}, I’ve probably already stayed on too long.`),
        next: ask('Who would notice first if you’re late?',
          defender ? 'Our goalie. He can’t tie up a stick and stop the shot at the same time.'
            : 'Our D. They’re looking for me to take that extra guy.'),
      };
    }
    if (p.position === 'C' && tools.faceoffs! + self.lead > 0) {
      const tie = tools.strength! + self.temper > tools.acceleration!;
      const shot = tools.shotBlocking! > tools.stickChecking!;
      return {
        subject: 'his play away from the puck',
        first: ask(`You lose a draw on the ${side} side in your end. Where do you go?`,
          tie ? shot ? 'I’d try to walk him out of the lane. I’m fine getting hit with one if the goalie can see it.'
            : self.temper > 0 ? 'I’d lift his stick right off the draw. Don’t let him touch it twice.'
            : 'Tie up the centre. I don’t want him getting a free run at our goalie.'
            : talkative ? 'I’m calling out who’s going high. Then I want to beat my guy to the inside dot.'
            : shot ? 'Back through the circle, facing the point. I’ve got to get in front of that first shot.'
            : tools.speed! > 0 ? 'Beat my guy back to the net and get my stick into the lane before their D gets it.'
              : 'I’m staying low. I want to see the puck and the guy I lost the draw to.'),
        next: ask('What if their centre goes straight out to the point?',
          hesitant ? 'That’s where I get caught between two guys. I’d need to know who my winger has.'
            : tie && self.temper > 0 ? 'I might go with him too far. I want to win that puck back.'
            : talkative ? 'Call a switch with my winger. He’s already halfway there.'
            : shot ? 'I’ll stay put. If he gets it back for a one-timer I’m still in the lane.'
            : self.team > 0 ? 'I’m looking over my shoulder. Our weak side D might have two guys now.'
            : 'I’ll take whoever cuts down through me. I won’t follow him all the way out.'),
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
        first: ask(`You shoot ${side} and play the ${p.position === 'LD' ? 'left' : 'right'} side. What’s your first look on a rim?`,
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
        next: ask(off ? 'Your centre’s covered. Still try it?' : 'Their D steps down on him. Now what?', pressure),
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
          first: ask(`You’re protecting a lead for ${p.team}. Where are you without the puck?`, spot),
          next: ask('And if the puck comes loose in the corner?',
            hesitant ? 'I’d be tempted to go. I don’t know how far I’d get before I checked behind me.'
              : high && self.team < 0 ? 'I’m looking up ice already. I want that chip off the glass.'
              : high ? 'I’d curl just below my guy. If we win it he has to turn to stay with me.'
              : body ? 'If my centre’s tied up I’ll go dig it out. Otherwise I’m staying above him.'
              : tools.passing! > 0 ? 'I’m showing my blade on the wall. I want to give our D a way out.'
              : 'I’d take away the pass back to the point. We’re in trouble if it gets by me.'),
        };
      }
      const space = defender ? 'at the back post' : 'above the hash marks';
      const job = tools.strength! > 0 ? `I’ll get underneath my guy ${space} and turn him toward the wall.`
        : tools.stickChecking! > 0 ? `Let me take the stick ${space}. If I chase the puck I lose him.`
          : talkative ? `I’ll take the guy ${space} and let everyone else know to stay low.` : `I’m staying ${space}. I can take away the lane without leaving my guy.`;
      return {
        subject: 'his play away from the puck',
        first: ask(`You’re protecting a lead for ${p.team}. Where are you without the puck?`,
          job, `If we’re pinned in? ${job}`),
        next: ask('And if the puck comes loose in the corner?',
          defender ? 'I need a call before I leave that post. Once I go I can’t get back through him.'
            : 'I’m staying between my guy and our net until somebody comes down to help.'),
      };
    }
    if (likes('Power Forward', 'Enforcer') || p.weight >= 190 || self.temper > 1) {
      return {
        subject: 'his net drives',
        first: ask(`You’re coming in on the ${side}. How do you get inside a bigger defender?`,
          game && !game.s ? `I didn’t get one through against ${night}. I’d try coming off the wall a step sooner, before he’s into my hands.`
            : tools.puckHandling! > tools.balance! ? 'Push it underneath his stick. I can get around his hip if he looks down.'
            : tools.balance! > 2 ? 'I’ll lean way in on my inside edge. If he misses my shoulder I can get under his arm.'
            : tools.acceleration! > 0 ? 'A little stutter step by the hash marks. As soon as he turns I can cut across him.'
            : p.weight >= 190 ? 'I’ll give him my shoulder and try to get my bottom hand through. I can carry him a few feet.'
            : 'I have to beat his feet first. If he gets his hips across me I’m staying outside.'),
        next: ask('He’s got you outside. Do you pull up?',
          hesitant ? 'Maybe. I’d want to know where the help is before I hit the brakes.'
            : tools.agility! > tools.strength! ? 'Hard stop, then cut back. I want him to go past me.'
            : self.team >= 0 ? 'Yeah. Let the second guy come through, then follow his stick to the crease.'
            : 'I’d take it behind the net and try to stuff it on the other side.'),
      };
    }
    return {
      subject: 'his rush game',
      first: ask(`If we moved you to the ${other} side on a rush, what opens up?`,
        game && game.s >= 3 && !game.g ? `I’d have the one-timer. After ${game.s} shots and nothing against ${night}, I’d love to get one off that fast.`
          : likes('Speedster', 'Sniper') || blunt
          ? tools.wristPower! > 0 ? 'I can cut across him and shoot off my inside foot. I don’t have to open up for it.'
            : 'I can pull it in and use their guy as a screen. I like the low shot back across.'
          : tools.handEye! > 0 ? 'If the puck comes across it’s on my forehand. I can hit it right away.'
          : 'I’d have my forehand in the middle. I can show shot and still send it across.'),
      next: ask(`And on the ${side}?`,
        self.ego > 0 ? 'I’d try to beat him wide. I can keep my body between him and the puck.' :
          'Keep it out by the boards and give my linemate room to come through the middle.'),
    };
  };
  return { game: gameRead(), character: character(), type: role() };
}

function options(st: LeagueState, p: Prospect, turns: InterviewTurn[]): Option[] {
  const draft = st.draft;
  if (!st.talk || isRealProspect(p) || p.club !== null || p.picked !== null || p.year !== (draft?.year ?? draftYear(st))
      || draft?.done || draft?.interviewsClosed || (draft?.at ?? 0) !== 0) return [];
  const index = p.lines.find(l => l[0] === p.year - 1)?.[2] ?? 0;
  const reads = topics(st, p, index);
  const result: Option[] = [];
  const prior = turns.at(-1);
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
  return result;
}

export function interviewView(st: LeagueState, p: Prospect): InterviewView {
  const turns = isRealProspect(p) ? [] : interviewFor(st, p.id)?.turns ?? [];
  return { turns, choices: options(st, p, turns).map(({ key, question }) => ({ key, question })) };
}

function optionFor(st: LeagueState, id: string, key: string): Option | undefined {
  const p = st.prospects?.find(x => x.id === id);
  return p && options(st, p, interviewFor(st, id)?.turns ?? []).find(x => x.key === key);
}

/** A voice may select phrasing only. Neither user nor model supplies words or facts. */
export function interviewOptions(st: LeagueState, id: string, key: string): string[] {
  return optionFor(st, id, key)?.replies ?? [];
}

export function interviewTurn(st: LeagueState, id: string, key: string, choice = 0): LeagueState {
  const option = optionFor(st, id, key);
  if (!st.talk || !option || !Number.isSafeInteger(choice) || choice < 0 || choice >= option.replies.length) return st;
  const { question, focus, subject } = option;
  const turn = { key, date: todayOf(st), question, reply: option.replies[choice]!, focus, subject };
  const prior = interviewFor(st, id);
  const record = { ...prior, id, team: st.userClub, year: st.draft?.year ?? draftYear(st), turns: [...(prior?.turns ?? []), turn] };
  const interviews = [...(st.talk.interviews ?? []).filter(r => r !== prior), record].slice(-INTERVIEW_CAP);
  return { ...st, talk: { ...st.talk, interviews } };
}
