/**
 * The pieces of a scout's note: short things a scout says out loud to his GM about a kid, a few for each finding a report can make. A piece is lower-case with no end mark (the
 * assembler capitalises and joins it, `scout-note.ts`), about one thing, and true of its finding whatever else is true of the man. A lead is a first sentence about the gap between our
 * list and the public lists; a push is a last sentence about the pick. Prefixes (`tall|`, `G|`, `hedge|`, `top|`, ...) are read by `parsePart` (`scout-tags.ts`).
 */

export type Feeling = 'must' | 'for' | 'fine' | 'against' | 'bust';
export type Bits = {
  /** By finding key said as a good thing: every trait key, every like, every good character finding. */
  plus: Record<string, readonly string[]>;
  /** By finding key said as a bad thing: every worry, every bad character finding. */
  minus: Record<string, readonly string[]>;
  /** A first sentence about the gap, some of the time. */
  lead: Record<'must' | 'for' | 'against' | 'bust', readonly string[]>;
  /** A last sentence about the pick, some of the time; `top` for a man both lists and ours have in the top ten (none of the `fine` ones is said of him). */
  push: Record<Feeling | 'top', readonly string[]>;
  /**
   * The push for a man he speaks of from the other side (nothing on the side he argues is known yet): the turn is said, not skipped. `for` (must, for): after the worries he still
   * wants him; `against` (against, bust): after the praise he still would not take him there.
   */
  turn: Record<'for' | 'against', readonly string[]>;
  /** One spoken sentence about a game the staff watched (`{did}`: his line that night, `{opp}`: the other team): `good` for his best night, `bad` for his worst. Nothing more than the line shows. */
  saw: Record<'good' | 'bad', readonly string[]>;
  /**
   * The first sentence of a second letter about a man (`scout-letters.ts`), by what moved since he last wrote: `surer` (he warmed to him, or is surer where he was), `cooler` (he went
   * down on him), `same` (only more games seen). A prefix limits a sentence: a feeling (`must`, `for`, `fine`, `against`, `bust`; any one of those named) is how he feels now; `up`: said
   * only when his feeling went up; `still`: only when it did not move. `{more}` is the games he has seen since he last wrote ("once more", "three more times").
   */
  again: Record<'surer' | 'cooler' | 'same', readonly string[]>;
  /**
   * When he has little to say. `thin`: a man he has seen too little of, whole letters on their own; `once` only when he has seen him one game, `{seen}` his games ("twice"), `{other}`
   * the scout who has seen him most, `lot` only when that scout has seen him three games more or better. No line promises a trip: what comes next is the GM's to say. `higher` / `lower`: the colleague who would put him higher or lower (`{other}`), said after his answer when he is asked.
   */
  asked: Record<'thin' | 'higher' | 'lower', readonly string[]>;
  /** What the GM says: asking about a man (`{last}`), and sending the scout back. */
  gm: Record<'ask' | 'again', readonly string[]>;
  /**
   * What a scout says when the GM's team is on the clock (`scout-draft.ts`), whole messages: `kid` for a man he is for, `must` for a man he must have and has written about twice or
   * more, `must1` for one he must have and wrote about once, `warn` when the best man left on the public lists is one he called a bust (where the lists have him, no forecast of
   * what other teams will do). `{last}` the man's last name, `{when}` the month of the letter his feeling stands in ("February"; none for a letter of the summer). `still`: a man he spoke up for at an earlier pick of this draft, still there (the GM passed on him once). A prefix `hedge` or
   * `sure` says it only for a scout of that tone. `earlyNext` / `earlyDown` (Task 15): a must man too early for this pick; he still wants him and would wait for a later pick of
   * ours (`earlyNext`; its lines that name our next pick are said only when that very pick has him in range, `NAMES_NEXT` in scout-draft.ts) or move down for him (`earlyDown`). No pick, rank or round named: the facts change.
   */
  draft: Record<'kid' | 'must' | 'must1' | 'warn' | 'still' | 'earlyNext' | 'earlyDown', readonly string[]>;
  /** What he says after the GM's pick, some of the time: `took` the GM took his man; `passed` the GM picked with his must man still there (`{last}` that man). Prefixes as `draft`. */
  after: Record<'took' | 'passed', readonly string[]>;
  /**
   * What he says while another team picks (`scout-draft.ts`), whole messages. `near`: a man of his still there, the GM's pick close (`{n}` the picks left before it as a word,
   * "two"; `{picks}` the same with its noun, "two picks"). `gone`: a man of his just taken by another team (`{team}` that team as a man says it, "Colorado"): the loss said
   * plainly, nothing on the GM, who had no pick. Neither says what will happen. `near.again`: a man he has brought up already this draft (he knows he is repeating himself);
   * `gone.passed`: a man he spoke up for at one of the GM's picks of this draft, the GM taking another. Prefixes as `draft`, and `hard` or `soft`: said only by a scout of that
   * attitude.
   */
  wait: { near: Record<'first' | 'again', readonly string[]>; gone: Record<'plain' | 'passed', readonly string[]> };
};

export const BITS: Bits = {
  plus: {
    // ---- traits: his two best groups
    '+shot': ["can really shoot it", "night|beat a goalie clean from the top of the circle when I was there", "shot's the best part of his game", "F|wants the puck on his stick in the slot", "top class|best shot in this class", "sure|he can shoot, no question", "hedge|shot might be his best tool", "top|shoots it like a pro already", "top|wait till you see him shoot it", "top|that shot is the real thing", "top|he can score from anywhere in the zone"],
    '+hands': ["makes plays in a phone booth", "puck sticks to him", "hands are the best part of his game", "does a lot with the puck in traffic", "top|hands are second to none", "sure|he's got hands, no doubt about it", "hedge|hands are probably his best tool", "top|puck does whatever he wants it to", "top|the hands on this kid. I don't know what else to tell you", "top|he makes the hard play look like nothing"],
    '+skating': ["gets up the ice in a hurry", "edges are clean, turns on a dime", "skating's the best part of his game", "beats guys wide", "top class|best skater I've seen this year", "sure|he can flat out skate", "hedge|skating's probably what gets him noticed", "top class|nobody in this class skates like him", "top|the skating jumps out at you the first shift", "top|he can really, really skate", "top|once he gets going, he's gone"],
    '+physical': ["wins his share along the wall", "plays a hard game", "guys know when he's on the ice", "doesn't get pushed off pucks", "top|nobody wants to go into a corner with him", "sure|he's a load to handle", "hedge|seems to like the hard going", "top|plays a man's game already", "top|kids his age just bounce off him"],
    '+defence': ["breaks up a lot of plays", "you can trust him in his own end", "quiet in his own end, which is what you want", "gets his stick in lanes", "top class|best defensive kid I've seen this year", "hedge|seems to know where to be in his own end", "top|you can put him out against anybody's best", "top|you just don't get by him"],
    '+mind': ["thinks the game well", "knows where to be before the puck gets there", "makes the simple play when it's there", "doesn't beat himself", "top|hockey sense is second to none", "hedge|seems to have a good head for the game", "top|sees things nobody else on the ice sees", "top|the way he reads a game, it's not normal for a kid"],
    '+reflex': ["quick in the net", "night|got to a couple I thought were in", "reacts fast for a kid", "gets a piece of a lot of pucks", "top class|quickest goalie I've seen this year", "hedge|seems to have quick reflexes", "top|gets to pucks nobody else would", "top|he gets to pucks he's got no right to"],
    '+position': ["square to the puck", "plays his angles well", "doesn't give shooters much", "makes the hard save look easy", "top class|positioning is as good as I've seen at his age", "hedge|seems to read the play well from the net", "top class|reads shooters as well as anybody in the class", "top|he's always where he needs to be in that net", "top|shooters don't get anything to look at"],
    '+glove': ["hard to beat high", "catches a lot of pucks clean", "glove and blocker are both good", "takes away the top of the net", "sure|he's got a real glove", "top|glove hand is second to none", "top|that glove is something else"],
    '+poise': ["calm back there", "doesn't get rattled", "handles the puck well for a goalie", "bad bounce doesn't throw him", "top class|calmest goalie I've seen this year", "hedge|seems pretty calm back there", "top|nothing gets to him back there", "top|nothing bothers this kid, nothing"],

    // ---- a skater's likes
    quickRelease: ["he's got a quick release", "gets it off before the goalie's set", "hits his spots", "doesn't need much room to get it off", "top class|release is as quick as I've seen", "sure|he can put it where he wants", "top class|gets it off faster than anybody in the class"],
    heavyShot: ["he's got a heavy shot", "shoots a hard puck", "goalies don't like seeing it coming", "top class|shoots it as hard as anybody in the class", "sure|he can really lean into one"],
    passer: ["sees the ice", "puts it right on the tape", "finds the guy you didn't see", "top|passing is second to none", "hedge|seems to see things before they happen", "top|sees passes nobody else does"],
    hands: ["he's got soft hands", "can make guys miss", "night|made a defenceman look silly when I was there", "top class|hands are as good as anybody's in the class", "sure|he can beat you one on one", "top|can make anybody look silly one on one"],
    netFront: ["good around the net", "gets his stick on a lot of pucks in front", "finds loose ones in the crease", "top class|best hands in tight I've seen", "sure|he'll get you the dirty ones", "top class|nobody's better at the dirty ones"],
    poise: ["calm with the puck", "doesn't panic when they come at him", "holds onto it a second longer than most", "top|the pressure doesn't touch him", "hedge|seems pretty calm out there"],
    smart: ["reads the play well", "a step ahead of the play", "knows what he's doing out there", "top class|hockey sense is as good as it gets in this class", "hedge|seems to read the game well", "top|two steps ahead of everybody out there"],
    compete: ["he competes hard", "wins a lot of battles", "wants the puck back when he loses it", "top|compete level is second to none", "sure|he'll go through a wall for you", "top class|nobody outworks him on the puck"],
    disciplined: ["stays out of the box", "doesn't take the dumb one", "plays it clean", "sure|you won't see him in the box much"],
    speed: ["he's got wheels", "gets behind people", "night|nobody caught him the night I was there", "top class|fastest kid I've seen this year", "sure|he can flat out fly", "top class|nobody in the class can stay with him"],
    firstStep: ["quick first step", "he's shifty on his feet", "first to a lot of loose pucks", "top|first step is second to none", "sure|he's gone before you know it", "top|gone before anybody can react"],
    bigAndMoves: ["skates better than you'd expect", 'covers a lot of ice', 'tall|moves well for a big man', 'tall|skates well for his size', 'top tall|a big man who skates like that is rare'],
    strong: ["strong on his skates", "hard to knock off the puck", "holds guys off with one arm", "top class|strongest kid I've seen this year", "sure|you can't move him", "top|grown men have trouble moving him"],
    usesSize: ['finishes his checks', 'he hits hard', 'tall|uses his size', 'tall|big, mean and tough', 'top class|hits as hard as anybody in the class'],
    pest: ["gets under people's skin", "plays with an edge", "night|had their best player chasing him all night", "sure|nobody likes playing against him"],
    durable: ["doesn't miss games", 'he stays healthy', 'takes a beating and keeps going', "sure|he'll hold up over a long year"],
    sticksUp: ['sticks up for his teammates', 'stands up for his guys', "first one in when somebody's taken a run at", "sure|he'll have his teammates' backs"],
    bodyOnLine: ["he'll block shots", 'gets in front of pucks', 'will pay the price', "sure|he'll lay down in front of anything"],
    stick: ["takes a lot of pucks off people", "he's got an active stick", "lifts sticks, gets the puck back", "top class|best stick in the class", "top night|strips guys clean all night"],
    positioning: ["in the right spot in his own end", "reads the play without the puck", "doesn't chase the puck", "top class|as good positionally as anybody in the class", "top|positioning is second to none"],
    faceoffs: ['strong on restarts', 'his line starts with the puck a lot', 'C|wins his draws', 'C|good on the dot', 'top class C|best on the dot in this class'],
    motor: ["he's got a good motor", "keeps going all night", "still going in the third", "top|motor is second to none", "sure|he doesn't run out of gas", "top|still going hard when everybody else is done"],
    lovedInRoom: ["guys like playing with him", "the room likes him", "good teammate, guys want him around", "sure|his teammates would do anything for him"],

    // ---- a goalie's likes
    gQuick: ['he\'s got quick reflexes', 'reacts in a hurry', 'makes saves he has no business making', 'top|reflexes are second to none', 'sure|he gets to everything'],
    gLateral: ['gets across well', 'moves well side to side', 'quick post to post', 'top class|nobody gets across faster'],
    gSquare: ['plays good angles', 'square to shooters', 'cuts down the angle well', 'top|you rarely see him out of position'],
    gRebounds: ['controls his rebounds', "doesn't leave much lying around", 'swallows the puck and holds it', "sure|you don't get second chances on him"],
    gGlove: ['he\'s got a quick glove', 'good glove hand', 'snaps the glove', "top class|glove is as good as I've seen"],
    gBlocker: ['good with the blocker', 'steers pucks away with the blocker', 'strong on the blocker side', "sure|you won't beat him blocker side"],
    gPlaysPuck: ['plays the puck well', 'stops it behind the net and moves it', 'good with the puck behind the net', 'sure|he moves the puck like a pro'],
    gCalm: ['he\'s a cool customer', "doesn't rattle easy", "bad goal doesn't bother him", 'sure|nothing gets to him'],

    // ---- facts
    big: ['he\'s a big kid', 'he\'s got size', "size you can't teach", 'G|big in the net', 'S|big body, tough to get around'],
    young: ['young for the class', 'one of the younger ones', 'lot of growing left in him', 'still a young kid', "hedge|probably more to come, he's young"],
    strongLeague: ['plays in a tough league', 'doing it against good players', '{league} is a hard league', "sure|he's doing it in a real league"],
    producer: ['numbers are good', 'having a good year so far', 'S|puts up points', 'S|{points} points in {games} games, that adds up', 'G|stops a lot of pucks', "sure|the numbers don't lie"],

    // ---- character
    'work+': ["works at it", "puts the time in", "comes back better every summer", "stays out after practice", "sure|he'll outwork people"],
    early: ['close to ready', 'could play sooner than most', 'not far off', "sure|he's close to playing"],
    bloom: ['not done yet, good things ahead', 'he\'s still coming along', "there's more in him", 'getting better every month', "hedge|might be a late one, there's more coming"],
    lead: ['guys follow him', 'takes charge out there', 'older guys listen to him', 'sure|the other kids look to him'],
    loyal: ["sticks with his people", "stays loyal to his team", "the kind who stays put", "talks about his junior team like it's family"],
    humble: ["there's no ego with him", "doesn't talk about himself", "gives the credit away", "sure|you'd never know he was the best player out there"],
    room: ['everybody likes him', 'good in the room', 'easy to have around', 'fits in anywhere'],
    heart: ['plays with a lot of emotion', 'wears it on his sleeve', "you know where he's at", 'cares a lot'],
    keel: ["he's on an even keel", "same guy every night", "doesn't get too high or too low", "bad shift doesn't stick to him"],
    quiet: ["doesn't say much", "lets his game do the talking", "keeps to himself", "quiet, but he hears everything"],
    vocal: ['talks a lot out there', 'loud on the bench', 'lots of chatter on the bench', 'not afraid to speak up'],
    dog: ['dog on a bone', "won't quit on a puck", 'hounds the puck', "top class|compete is as high as I've seen"],
  },

  minus: {
    // ---- a skater's worries
    weakShot: ['shot needs work', "doesn't shoot it hard", 'not much on his shot', "sure|he won't beat anybody from distance"],
    noFinish: ["doesn't finish his chances", 'misses the net a lot', "gets chances and doesn't bury them", 'hands go cold around the net', "top|can't finish, and it's not close"],
    wildSlap: ['slapshot goes anywhere', 'misses the net when he winds up', "slapper's all over the place", 'sure|keep him off the point on the power play'],
    turnovers: ['turns it over too much', 'loses a lot of pucks', 'coughs it up', "sure|he'll give it away", 'top|gives it away every other shift'],
    offAwareness: ["doesn't see the ice", "head's down a lot", 'misses guys who are open', 'hedge|might not see the ice that well'],
    nervous: ['he gets rattled', 'panics with the puck', 'nervous out there', 'top|falls apart under pressure'],
    needsPush: ['floats when it gets hard', 'needs a push', 'compete comes and goes', "top|compete level isn't there", 'S night|quit on a couple of backchecks the night I was there'],
    badPenalties: ['takes dumb penalties', 'spends too much time in the box', 'loses his head', "sure|he'll cost you a power play a night"],
    slowFeet: ['feet are slow', 'needs a few strides to get going', 'gets beat to loose pucks', "top|skating's a real problem"],
    noTopGear: ['no top gear', "can't pull away from anybody", 'he\'s not fast', 'gets caught from behind'],
    unsteady: ['goes down easy', 'not strong on his skates', 'loses his edges', 'off balance a lot'],
    weak: ['needs to get stronger', 'gets pushed around', 'comes out second on too many battles', 'top|gets pushed off every puck'],
    softForSize: ["doesn't finish checks", 'stays out of the corners', 'tall|plays small for his size', "tall|doesn't use his size"],
    shyContact: ['shies away from contact', "doesn't like it when it gets physical", 'stays on the outside', 'avoids the corners'],
    fragile: ['gets banged up a lot', "durability's a question", 'I worry about him staying healthy', "hedge|might have trouble staying healthy"],
    caughtOut: ['gets caught out of position', 'lost in his own end', 'chases the puck', 'top|has no idea where to be in his own end'],
    drawsLost: ['weak on restarts', 'his line starts without the puck a lot', 'C|loses his draws', 'C|bad on faceoffs'],
    fades: ['fades late in games', 'runs out of gas', 'not much left by the third', 'needs to get in better shape'],
    foldsUp: ['goes away when it gets tough', "doesn't push through", 'takes a hit and disappears', 'folds when the game gets hard'],
    noBlocks: ["doesn't block shots", 'gets out of the way of pucks', "won't get in front of one", 'turns his back on shots'],
    poorStick: ["stick's not active", "doesn't take pucks away", 'poor stick in his own end', 'reaches instead of skating'],
    dull: ["doesn't think the game", 'makes the wrong read a lot', "hockey sense isn't there", 'slow to read the play'],
    noPass: ["can't pass the puck", 'passes are off', "doesn't move it well", 'misses the easy pass'],
    noTips: ['no touch around the net', "can't tip a puck", 'misses the easy ones in tight', 'pucks bounce off him in front'],
    oneTrick: ["one move and that's it", 'predictable with the puck', "doesn't beat anybody one on one", 'goalies figure him out'],
    hotHead: ['he\'s a hot head', 'loses his temper', 'he\'s got a short fuse', 'gets into it after the whistle'],
    notTeam: ["doesn't fit in the room", "the room doesn't like him", 'rubs guys the wrong way', 'hard to have around'],
    selfFirst: ['plays for himself', 'it\'s all about him with this kid', 'looks out for himself first', 'S|more worried about his points than the team'],

    // ---- a goalie's worries
    gSlowReact: ['he\'s slow reacting', 'slow to the puck', 'gets beat on shots he should have', 'top|reflexes just aren\'t there'],
    gSlides: ['slow side to side', "can't get across", 'gets caught going post to post', 'back door plays beat him'],
    gOutOfPos: ['out of position a lot', 'gets lost in his net', 'angles are off', 'gives shooters too much net'],
    gSpills: ['leaves rebounds lying around', 'spills a lot of pucks', 'gives up second chances', "pucks don't stick to him"],
    gSoftGlove: ['his glove is weak', 'beat high glove a lot', "the glove's slow", 'shooters go glove side on him'],
    gWeakBlocker: ['weak blocker side', 'gets beat blocker side', 'rebounds off the blocker go everywhere', 'blocker is slow'],
    gNoPuck: ["can't play the puck", 'shaky with the puck', "should stay in his net, can't play it", 'gets in trouble behind the net'],
    gRattled: ['lets in one and then another', 'bad goal stays with him', 'nervous in the net', 'top|falls apart after a bad goal'],

    // ---- facts
    small: ['he\'s a small kid', 'lacks some size', "he's on the small side", 'not very big', 'S|gets lost against bigger guys', 'G|small for a goalie'],
    thin: ['needs to fill out', 'he\'s a skinny kid', 'needs to put on weight', 'a bit light', 'should keep growing'],
    old: ['older than most of them', "he's older, some of it is just age", 'not as much growth left in him', 'already a year older than the others'],
    weakLeague: ['hard to tell in that league', "league he's in doesn't tell you much", 'needs to see better players', "{league} isn't much of a test"],
    light: ['numbers are light', "numbers aren't there", "S|doesn't put up points", "G|save numbers aren't good", "S|production's not there"],

    // ---- character
    lazy: ['takes the easy way when he can', "doesn't work at it", 'he coasts if nobody\'s on him', 'S night|took a couple of shifts off the night I was there', "doesn't do the work away from the rink"],
    'work-': ['could work harder', "doesn't put in the time", 'not much of a worker', 'needs to want it more'],
    late: ['going to take a while', 'a few years away', 'not ready yet', "he's a project"],
    disloyal: ['goes where it suits him', "won't stay anywhere long", 'loyal to nobody', 'first one out the door'],
    ego: ['he\'s got a big ego', 'thinks a lot of himself', 'he\'s a cocky kid', 'a little full of himself'],
    trouble: ['trouble in the room', 'heard some things from the room', 'coaches have had problems with him', 'he causes problems in the room'],
  },

  lead: {
    must: [
      'The lists have him way too low.', "Everybody's got him around {board} and that's crazy.", "I've got him a long way above the lists.", "They're sleeping on this kid.",
      "Don't look at where the lists have him.", "I'd have him a lot higher than {board}.", "I don't know what the lists are looking at.", 'sure|Forget where the lists have him.',
      'hedge|I think the lists have him way too low.',
    ],
    for: [
      'I like him more than the lists do.', "I've got him higher than most.", "He's better than where they've got him.", "I'd have him ahead of {board}.",
      "Everybody's a little low on him.", "I'm higher on him than the lists.", "He's going to go later than he should.", "There's more here than people think.",
      "hedge|I think he's better than where he's ranked.",
    ],
    against: [
      "Everybody's got him higher than I do.", "I'm lower on him than the lists.", "I don't see what the lists see.", "He's ranked higher than he should be.",
      "I'd have him below {board}.", 'People like him more than I do.', "I'm not as high on him as everybody else.", 'Looks better on paper than on the ice.',
      "hedge|I'm probably lower on him than most.",
    ],
    bust: [
      "Everybody's got him around {board} and I don't see it.", "I don't get the hype.", "They've got him way too high.", "Everybody's high on him. I'm not.",
      "I've watched him enough and I don't buy it.", 'The lists are wrong on this one.', "He's not what people think he is.", "Top {board}? I don't see it.",
      "sure|Don't believe the hype on this one.",
    ],
  },

  push: {
    must: [
      'strong|We need to get this guy.', "Don't let him get by us.", "I'd take him early.", "I wouldn't wait on him.", "strong|I'd go get him.", "strong|He's the one I want.", 'Get him if we can.',
      "We'll regret it if we pass.", "strong|I'd take him well before {board}.", "Somebody's going to figure him out, let's be first.", "strong|I'd bang the table for this kid.", "strong|I'd move up for him.",
      "strong sure|Take him, you won't be sorry.", 'strong hedge|I think we need to get this guy.',
    ],
    for: [
      "I'd be happy to get him.", "strong|I'd take him.", "I'd like to have him.", "He'd be a good get.", "strong|I'd take him a little early.", "I'd put him on our list.", "I wouldn't mind him at all.",
      "strong|I'd bet on him.", "Good pick if he's there.", "strong|I'd take him before {board}.", "I'd be glad to have him.", "He's worth a pick.", "strong hedge|I think he's worth a look early.",
    ],
    fine: [
      "I'd have no problem with him at {board}.", "I wouldn't fight anybody over him, but I like him.", "He's a player. I wouldn't reach, but I'd take him.",
      "If he's there when we're up, I wouldn't complain.", "He's about where he should be.", "I'd be comfortable taking him.",
      "No reason to pass on him if he's there.", "I'd keep him on the list and keep watching.", "He's what the lists say he is.",
      "Somebody gets a useful player there.", "I'd sign off on him where he is.", "He won't win you anything alone, but he'll help.", "I'd take him and not lose sleep over it.",
      "hedge|I think they've got him about right.",
    ],
    top: [
      "We'd be lucky to get him.", "If he's there, you take him.", "He'll go early, and he should.", "No surprises here, he's that good.", "He's the kind you build around.",
      "Take him and don't look back.", "I'd be thrilled if he fell to us.", "Don't talk yourself out of him.", "class|He's as good as anybody in this class.", "You don't pass on a kid like this.", "He's earned where he is.",
      "I'd love to see him in our sweater.", "If we're picking up there, he's the one I'd want.", "hedge|I think he's as good as they say.", "sure|He's the real thing.",
    ],
    against: [
      "strong|I'd pass.", 'strong|Not for me.', "I'd let somebody else take him.", 'Not where they have him.', "I wouldn't take him there.", "I'd wait on him.", 'strong|Somebody else can have him.',
      "strong|I'd look elsewhere.", "strong|He's not worth it where he is.", "I wouldn't reach for him.", 'strong|Let him go by.', "I'd want him a lot later.", "I wouldn't take him at {board}.",
    ],
    bust: [
      'Not at {board} for me.', "Somebody's going to take him early. Let them.", "strong|I wouldn't touch him where they have him.", 'strong|Stay away.', 'strong|Let somebody else make that mistake.',
      "Don't take him early.", "Not where they've got him going.", "strong|I'd pass, and it's not close.", "He's a reach at {board}.", 'strong|Keep him off our list.', "strong|We'd be making a mistake.", "I'd let him go by.",
      "strong sure|Don't do it.",
    ],
  },

  turn: {
    for: [
      "All the same, I'd take him.", "Even with all that, I'd bet on him.", "None of that scares me off him.", "That's all stuff you can fix. I'd take him.", "I'd still want him.",
      "Even so, he's worth a pick.", "Doesn't change much for me. I'd take him.", "He's got work to do, and I'd still take him.", "I'd still have him ahead of {board}.",
      "Still a kid I'd want.", "I'd take him anyway.", "Still, I like him more than the lists do.",
    ],
    against: [
      "All of that, and I still wouldn't take him there.", "Still, I wouldn't take him where they have him.", "I'd still let him go by.", "Even so, not at {board} for me.",
      "None of that gets him to {board} for me.", "Good things, but not enough for where he's going to go.", "I like pieces of him. Not enough to take him there.",
      "For all that, I'm lower on him than the lists.", "That's all there, and I'd still pass where they have him.", "Doesn't add up to {board} for me.",
      "Nice player. Not where they've got him.", "I'd still wait on him.",
    ],
  },

  saw: {
    good: [
      '{did} against {opp} the night I was there.', 'I was there when he had {did} against {opp}.', 'Had {did} against {opp} when I saw him.', 'Caught him against {opp}, {did}.',
      'He had {did} against {opp} with me there.', 'Got to see him against {opp}, {did}.', 'Was there for {did} against {opp}.', 'When I saw him he had {did} against {opp}.',
      'Saw him against {opp}, {did}. I liked it.', 'Put up {did} against {opp} the night I went.', 'I saw him against {opp} and he had {did}.',
    ],
    bad: [
      '{did} against {opp} the night I was in.', 'I was there against {opp}, {did}.', 'Saw him against {opp}, and he had {did}.', 'Had {did} against {opp} the night I went.',
      'The night I saw him against {opp}, {did}.', 'Caught him against {opp} and he had {did}.', 'Against {opp} when I was there, {did}.',
      '{did} against {opp} when I went. No surprise.', 'Went to see him against {opp}. He had {did}.', 'Had {did} against {opp} with me there.',
      'I watched him against {opp}, {did}.',
    ],
  },

  again: {
    surer: [
      "up must|I've gone from liking him to wanting him.", "up|Saw him {more}. He's grown on me.", "up for must|Been back to see him {more}. I like him more than I did.",
      "still|Went back {more}. Didn't change my mind, just made me surer.", "still|Saw him {more}, and I'm surer about him now.",
      "still against bust|Went back {more}. Same kid, I'm just surer of it now.",
      "still|Saw him {more}. I trust what I told you more now.", "still|Went back {more}. I feel better about what I told you.",
      "still against bust|Saw him {more}. Nothing I saw changes it.", "still against bust|Been back {more}. Still not buying it.",
    ],
    cooler: [
      "I've cooled on him some.", "Saw him {more}. I'm not as high on him as I was.", "for fine|Still like him, but not like I did.",
      "against bust|Went back {more}. It didn't help him.", "must for|Had another look. I might've been a little high on him.",
    ],
    same: [
      'Saw him {more}.', "Been back to see him {more}. Nothing's changed.", 'Got a few more looks at him.', 'Still where I was on him.', 'Went to see him {more}. Same kid.',
    ],
  },

  asked: {
    thin: [
      "once|Only seen him the once. Send me back if you want more.", "once|One game doesn't tell me much.", "once|Saw him one night. I don't want to say much off that.",
      "Not much to tell you yet. I'd need to see more of him.", "I'd want a few more looks before I tell you anything.", "I haven't seen enough of him to say much.",
      "Nothing I'd hang my hat on yet.", "Saw him {seen} and I'm not ready to say much.",
      "{other} has seen more of him than I have. I'd ask him.", 'lot|Not much from me yet. {other} has seen a lot more of him.', 'Not much from me yet. {other} has seen more of him.',
    ],
    higher: ['{other} likes him more than I do.', "{other} is higher on him than me, for what it's worth.", 'Talk to {other}, he sees more in him than I do.', "{other} would tell you different. He's higher on him."],
    lower: ["{other} isn't as high on him.", "{other} doesn't see it the way I do.", "{other} would have him lower, I think.", "You'll hear different from {other}. He's lower on him."],
  },

  gm: {
    ask: ['What do you make of {last}?', 'What do you think of {last}?', 'Tell me about {last}.', 'Where are you on {last}?'],
    again: ['Go back and see him.', 'Get another look at him.', 'Go see him again.'],
  },

  draft: {
    kid: [
      "This is the kid I was talking about. {last} is still there.", "{last} is still on the board. That's my guy from {when}.", "If it was my pick, I'd take {last} here.",
      "{last} is sitting there. I'd grab him.", "Don't forget about {last}. I wrote you about him in {when}.", "I'd be happy with {last} here, for what it's worth.",
      "hedge|I think {last} is the one here. I liked him back in {when}.", "sure|Take {last}. He's the one.",
    ],
    must: [
      "We have to take {last}. I'm not going to stop saying it.", "It's {last}. You know where I stand on him.", "{last} is still there. Take him.", "Please tell me we're taking {last}.",
      "I've told you enough about {last}. I'd take him here.", "We can't let {last} go by us. Not this one.", "sure|Take {last}. Don't overthink it.",
      "hedge|I keep going on about {last}, I know. I still think he's the pick.",
    ],
    must1: [
      "{last} is still on the board. He's the one I told you about in {when}.", "Remember {last}? I'd take him right here.", "It has to be {last}. I meant what I wrote you.",
      "{last} is there. I want him, and I mean it.", "sure|I'd take {last} now, while he's there.", "hedge|I'd take {last} here. I don't think I'm wrong about him.",
    ],
    warn: [
      "The lists have {last} as the best one left. I'm not with them on him.", "I know {last} is the highest name left on the lists. I still wouldn't.", "Not {last}. I told you in {when} and I haven't moved.",
      "If you're leaning {last}, I'd think again.", "I'd stay away from {last}, for what it's worth.", "hedge|I could be wrong, but I'd pass on {last}.",
    ],
    still: [
      "{last} is still there. I'm asking again.", "I'd still go {last} here, if you're asking.", "Still {last} for me.", "I'm not letting go of {last} yet.",
      "sure|{last} is still on the board. Take him this time.", "hedge|I know I brought him up before. I'd still take {last}.",
    ],
    earlyNext: [
      "{last} is my guy, but not here. We can get him later.", "I want {last}, just not this early.", "Not {last}, not yet. Let him come to us.",
      "Hold off on {last}. He should still be there when we go again.", "Love {last}, but this is too soon for him. Wait on him.",
      "{last} can wait. We're up again later and I'd take him then.", "Too early for {last}. I'd want him when we pick again.",
      "We don't need to spend this on {last}. Get him later on.",
      "sure|Not {last} here. Sit tight and get him later.", "sure|Don't take {last} at this spot. Let him come back around to us.", "sure|{last} keeps. Grab him with our next one.",
      "hedge|I think {last} lasts a while yet. I'd wait on him.", "hedge|I'd probably hold on {last} for now. Seems early for him.", "hedge|Could be early for {last}. Maybe wait and see if he's there later.",
    ],
    earlyDown: [
      "Not {last} at this spot. Move back a few and get him there.", "{last} is worth moving down for. I wouldn't use this pick on him.",
      "Not this high for {last}. Trade back and take him there.", "Too rich for {last} here. See if somebody wants to swap.",
      "I like {last} a lot, but here is a reach. I'd slide back and get him.", "{last} at this pick is early. Get a few spots lower and he's ours.",
      "I'd move down for {last}. Taking him right here is too much.", "If there's a deal to go back a few, I'd make it and take {last}.",
      "sure|Not here for {last}. Trade down and grab him.", "sure|Move back and get {last}. This spot is too high for him.", "sure|Drop down a few and take {last}. Not at this spot.",
      "hedge|I think {last} is a bit early here. Maybe we move down for him.", "hedge|I'd want {last}, but probably not this high. Could we move back?",
      "hedge|Not sure about {last} at this spot. A few lower, I'd feel better.",
    ],
  },

  after: {
    took: [
      "Good. That's the one I wanted.", "Glad we got {last}.", "That's my guy. Good to have him.", "Happy with that one.", "Good. I was hoping you'd go with {last}.",
      "sure|Good pick. That's the right kid.", "hedge|Good, I think we did all right there.",
    ],
    passed: [
      "Thought we had {last} there. Your call.", "Well, I'd have gone {last}.", "You know I wanted {last}. It's your pick to make.", "{last} was still there. I'll leave it at that.",
      "Okay. Not the one I'd have taken.", "I hope you're right on that one. I'd have taken {last}.", "sure|We had {last} right there. I don't get it.",
    ],
  },

  wait: {
    near: {
      first: [
        "{last} is still there, {picks} before ours.", "{picks} before ours and {last} is still on the board.", "Nobody's taken {last} yet. {n} more to go before us.",
        "Keep an eye on {last}. Still there, {n} more before us.", "{picks} to go before ours, and {last} is still there.", "{last} is still there. Just {n} more ahead of us.",
        "Look at that. {last} is still on the board, {picks} before ours.", "{n} more ahead of us and nobody's touched {last}.",
        "sure|{last} is still sitting there, {picks} before ours. I'd take him.", "sure|{last} is still on the board. {n} more and it's us. Let's get him.",
        "hedge|{picks} before ours and {last} is still there. I don't want to jinx it.", "hedge|I keep waiting for someone to take {last}. Still there, {picks} before ours.",
      ],
      again: [
        "I know, I know. {last} is still there, {n} more before ours.", "Me again. {last} is still on the board, {picks} before ours.",
        "{last} again, sorry. Still there, {picks} to go before ours.", "Still {last} for me. {n} more and we're up.",
        "{last} is still on the board. {n} more and it's us.", "There's still {last}. {picks} before ours.",
        "sure|I'll say it again: {last}, still there, {picks} before ours.", "hedge|{picks} to go and {last} is still there. I'd think about him.",
        "hard|Same kid I keep telling you about. {last} is still there, {picks} before ours.",
      ],
    },
    gone: {
      plain: [
        "There goes {last}.", "Well. {last} is gone.", "{team} took {last}. That one hurts.", "{last} just went to {team}.", "Ah, {team} grabbed {last}.",
        "That's {last} off the board.", "sure|{team} got a good one in {last}.", "sure|There went my guy. {team} took {last}.",
        "hedge|{last} is gone. I liked that kid.", "hedge|{team} took {last}. Can't say I blame them.",
      ],
      passed: [
        "There goes {last}. We had our shot at him.", "{team} took {last}. He was there for us.", "Well, {last} is gone. I'd hoped it would be us.",
        "{last} went to {team}. That's the one I told you about.", "sure|{team} took {last}. I haven't changed my mind on him.",
        "hedge|{last} is gone. I still think he was the one.", "hard|{team} took {last}. That should have been us.", "hard|And there goes {last}. I did say it.",
        "{last} is gone. I really thought we'd get him.", "{team} got {last}. I wanted that one.",
      ],
    },
  },
};
