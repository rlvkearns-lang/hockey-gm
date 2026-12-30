/**
 * The other GMs' built-in lines (trade-talk.ts): short things a GM says on the phone about a deal, banked by what is said and by his tone. A line is a whole sentence, about the deal,
 * with nothing in it about a player that the game did not give: `{last}` a man's last name, `{pick}` a pick in words ("a second", "your first in 2027"), and only where the key says
 * the game knows them. A tone's lines are the key's `any` lines and its own: a dry man's own are a little shorter and flatter, a warm man's a little easier; neither says so.
 * A message is one to three lines strung together (trade-talk.ts); no two lines of one message share a word of four letters or more.
 */

export type GmTone = 'dry' | 'even' | 'warm';
type Lines = { any: readonly string[] } & Partial<Record<GmTone, readonly string[]>>;

/**
 * What is said, by key. A key named after a `Refusal` or a rule's words is his answer for that reason. Two gating slots are filled with nothing when what they need is true, and the
 * line is not said otherwise: `{one}` exactly one man of his goes in the deal; `{young}` his team is rebuilding or retooling.
 */
export const GM_BITS = {
  // ---- his call with an offer: his team selling a man (`{last}` his man), buying one of the GM's (`{last}` the GM's man), a swap (`{last}` the GM's man), moving salary (`{last}` his
  // man; `{pick}` the pick he puts on it, when there is one), or a deal with no man to name
  sell: {
    any: ["{last} is available, if you're interested.", "We'd move {last} for this.", 'Have a look at this for {last}.', "Wanted to see if you'd have interest in {last}.", "Putting {last} out there. This is what we'd want."],
    dry: ['{last}, for this.', "{last}'s available.", "Would move {last}. Here's the ask.", 'Offer on {last}. Have a look.'],
    even: ['Got a deal for you on {last}.', "Thinking you might want {last}. Here's what we'd need."],
    warm: ['Thought of you with {last}.', "Got one on {last} I think you'll like.", 'You came to mind for {last}. See what you think.', '{last} might interest you. Have a look.'],
  },
  buy: {
    any: ['Would you move {last} for this?', "We're interested in {last}. Here's what I can do.", 'Calling about {last}.', 'Any interest in moving {last}? This is my offer.'],
    dry: ['For {last}. Have a look.', "Here's my offer for {last}.", "{last}. This is what I've got.", 'This, for {last}.'],
    even: ['We like {last}. Have a look at this.', "Had my eye on {last}. Here's an offer."],
    warm: ['Would you listen on {last}? Have a look at this.', "Any chance you'd part with {last}? Here's what I was thinking.", "We'd love to get {last}. Tell me if this works.", "Hope you're well. I'm calling about {last}."],
  },
  swap: {
    any: ['Hockey trade for {last}. Have a look.', 'Think this works for both of us. {last} for ours.', "Swap for {last}, if you're open to it.", 'Something for {last} that might fit both sides.'],
    dry: ['{last} for ours.', 'Swap. {last} for this.', '{one}{last}, for one of ours.', 'Trade idea on {last}.'],
    even: ['Got a hockey deal for you on {last}.', 'Could be a fit. {last} for this.'],
    warm: ['Had an idea about {last}. Might help us both.', 'Think we could help each other out on {last}.', 'Tell me if this one makes sense. {last} for ours.', 'Something on {last} I think works for both of us.'],
  },
  salary: {
    any: ['Need to clear some room. Would you take {last}?', "Trying to move {last}'s money.", "You've got cap room. Would you take {last}?", 'Need some space. {last} comes with {pick}.', "I'll put {pick} on it if you take {last}."],
    dry: ['Need the room. {last}?', "Moving {last}'s money.", '{last}, and {pick} for your trouble.', "Cap thing. {last}, if you'll take him."],
    even: ["Got a cap problem. {last} is the one I'd move.", 'Trying to free up some cap. Could you use {last}?'],
    warm: ['Little favour to ask. Could you take {last} off my hands?', "I'm tight on the cap. Take {last} and {pick} is yours.", "You've got room and I don't. Would you help me out with {last}?", "Bit of a cap squeeze over here. {last}, if you'd take him."],
  },
  other: {
    any: ['Have a look at this.', 'Got something for you.', 'Take a look when you get a sec.'],
    dry: ['Have a look.', 'Something for you.'],
    even: ['Got an idea for you.', "Here's something."],
    warm: ["Got something I think you'll like.", 'Had an idea, have a look.', 'Something for you to think about.'],
  },

  // ---- on the draft floor: he wants the GM's pick on the clock, or he would give up his own and move back (`{num}` the pick, a first-round one: "fourteen")
  moveUp: {
    any: ['Would you move back?', "We'd like your pick.", 'Any interest in sliding back?', 'We want to come up.', 'Are you open to moving {num}?'],
    dry: ['Want to move back?', 'You moving {num}?', 'Looking to come up.'],
    even: ["We're trying to get up to {num}.", 'Would you listen on this pick?'],
    warm: ["There's a kid here we like. Would you slide back?", "Any chance you'd move {num}?", 'Could we talk you into sliding back?'],
  },
  moveDown: {
    any: ['Do you want to come up?', "We'd move back if you want this pick.", "We're open to sliding back.", 'Thought you might want {num}.'],
    dry: ['Want to come up?', "This one's available.", "We'd slide back."],
    even: ["We're fine moving back. Interested?", "Somebody's going to want this pick. Is it you?"],
    warm: ["If there's a kid you want here, come and get him.", 'Had a feeling you might like somebody here.', "We don't mind sliding back, if you want in."],
  },
  /** The end of a call from the floor. */
  floorClose: { any: ["Clock's running.", 'Let me know quick.', 'Not much time on this one.'], dry: ['Need to know now.', 'Quick.'], even: ["We're both short on time here."], warm: ['Sorry for the rush.', "I know there's not much time."] },

  // ---- what his team needs (its first need), said with a call or with the men he would move
  needF: { any: ['We need a forward.', 'Looking for help up front.'], dry: ['Need a forward.', 'Short up front.'], even: ["We're after a forward.", "Up front's where we need help."], warm: ['We could really use a forward.', 'Up front is where we need help, honestly.'] },
  needD: { any: ['We need a defenceman.', 'Looking for help on the back end.'], dry: ['Need a D.', 'Short on the back end.'], even: ["We're after a defenceman.", "Back end's where we need help."], warm: ['We could really use another defenceman.', 'The back end is where we need help.'] },
  needG: { any: ['We need a goalie.', 'Looking for help in net.'], dry: ["Goalie's the need.", 'Need a goalie.'], even: ["We're after a goalie.", "Net's where we need help."], warm: ['We could really use a goalie.', "Honestly, it's the net we need help with."] },
  needPicks: { any: ["We're after picks.", 'Picks are what we want.'], dry: ['Looking for picks.', 'Want picks back.'], even: ['Building up picks.', "{young}We're getting younger.", 'Picks are the priority.'], warm: ["{young}We're getting younger, so picks are the thing.", 'Trying to stock up on picks.', 'Picks would help us most.'] },
  /** The end of a call. */
  close: { any: ['Let me know.', 'Get back to me.', 'Have a think.'], dry: ['Your call.', 'Up to you.'], even: ['Let me know what you think.', 'Talk soon.'], warm: ['Let me know what you think. Happy to talk.', 'Call me if you want to talk it through.'] },

  // ---- his answer to the GM's deal
  yes: {
    any: ['Done.', "You've got a deal.", 'Works for us.', "Okay, let's do it."],
    dry: ['Fine.', 'Deal.', 'Yep. Done.'],
    even: ['That works. Done.', 'Okay. Deal.'],
    warm: ['Yeah, we can do that. Done.', 'Happy with that. Deal.', "You've got yourself a deal.", "Good one. Let's do it."],
  },
  /** After the GM took his offer. */
  done: {
    any: ['Good. Done.', "Great, we're done.", 'Done. Thanks.', "Good, it's done."],
    dry: ['Done.', 'Good.'],
    even: ['Great. Thanks.', "Good, that's done."],
    warm: ['Great, glad we got it done.', 'Perfect. Thanks for this.', 'Love it. Thanks.', 'Good stuff. Pleasure.'],
  },
  /** After a yes or a done, some of the time (`{last}`: a man the GM gets, when he gets one). */
  after: {
    any: ['Good luck with {last}.', 'Pleasure.', 'Talk soon.'],
    dry: ['Thanks.', 'Good luck.'],
    even: ['Good doing business.', 'Thanks, good talking.', 'Hope {last} works out for you.'],
    warm: ['Pleasure doing it.', 'Hope {last} does well for you.', 'Thanks. Good luck with it.'],
  },
  'Not enough': {
    any: ['Not enough for me.', "That's light.", 'I need more than that.', "Can't do it for that."],
    dry: ['Not enough.', 'Light.', 'Need more.'],
    even: ["That doesn't get it done.", 'Not for that, no.'],
    warm: ["Can't get there with that one, sorry.", "Sorry, that's not enough for me.", "I'd need more than that, sorry."],
  },
  /** `{last}`: his man the GM asked for. */
  'Not for sale': {
    any: ["{last}'s not available.", 'Not moving {last}.', "{last} isn't going anywhere.", "We're keeping {last}."],
    dry: ['No. Not {last}.', '{last} stays.', 'Not him.'],
    even: ['Not looking to move {last}.', "{last}'s off the table."],
    warm: ['Sorry, {last} is staying with us.', "I'd love to help, but {last} isn't one I'll move.", 'Not shopping {last}, sorry.', 'We want to keep {last}. Ask me about somebody else.'],
  },
  /** Asked what a man would take: he would move him, but nothing the GM has makes a deal (`{last}` the man). */
  'No fit': {
    any: ["I'd move {last}, but I don't see a deal with what you've got.", "Don't see a fit for {last} with your pieces.", "Can't find a deal for {last} that works for us."],
    dry: ['No fit there.', "Don't see it with what you have."],
    even: ["I'd listen on {last}, but nothing you have lines up.", "Looked at it. Can't make {last} work with your pieces."],
    warm: ["I'd move {last}, honestly, but I can't make it work with what you've got.", "Wish I could, but I don't see a fit for {last} with your pieces.", "Open to moving {last}, I just don't see the deal with what you have."],
  },
  'Nothing in it for us': {
    any: ["What's in it for us?", "That doesn't do anything for us.", 'Nothing coming back our way there.'],
    dry: ['Nothing in that for us.', 'No. Nothing for us there.'],
    even: ["Doesn't help us.", "I don't see anything for us in that."],
    warm: ['Help me out, what do we get out of that one?', "I don't see what's in it for us there, sorry.", 'That one only works for you, I think.'],
  },
  'Not today': {
    any: ['Same answer as before.', "You've got my answer on that one.", 'Still no on that one.'],
    dry: ['Same answer.', 'Already said no.', 'Still no.'],
    even: ['Same as earlier.', "Answer's the same today."],
    warm: ["Same as earlier, I'm afraid.", "Still can't do that one today.", 'Still the same answer, sorry.'],
  },
  // ---- asked what a man would take, and a rule bars the man himself: his clause (`{last}` the man), his contract ending this summer, a man his team got from the GM this season
  'He will not waive': {
    any: ["{last} won't waive.", "{last} won't waive to go to you.", "Can't. {last} won't waive."],
    dry: ["Won't waive.", "He won't waive."],
    even: ["{last} won't approve a move to you.", "{last}'s got a say, and it's no."],
    warm: ["Sorry, {last} won't waive for you.", "I'd talk, but {last} won't waive.", "{last} won't waive to come your way, sorry."],
  },
  'His contract is ending': {
    any: ["{last}'s deal is up. Can't move him now.", "{last}'s contract is done. Nothing I can do with him now.", "Can't trade {last}, his deal's up."],
    dry: ["His deal's up.", "Contract's done. Can't."],
    even: ["{last}'s contract is up, so I can't move him.", "Can't do anything with {last} now. His deal's up."],
    warm: ["Sorry, {last}'s deal is up. Can't move him now.", "Wish I could, but {last}'s contract is done.", "{last}'s deal ran out, so there's nothing to trade, sorry."],
  },
  'Cannot go straight back': {
    any: ["We got {last} from you. Can't send him back this season.", "Can't send {last} back to you this season.", "{last} came from you. He can't go back this season."],
    dry: ["Can't send him back.", 'Not back to you. Not this season.'],
    even: ["{last} came from you, so he can't go back yet.", "Can't flip {last} back to you this season."],
    warm: ["Sorry, {last} can't go back to you this season.", "You sent us {last}, so he can't go back this year, sorry.", "Can't send {last} your way again this season."],
  },
  'Window closed': {
    any: ["Window's shut.", 'Nothing moves till the window opens.', "Can't do anything right now."],
    dry: ["Window's closed.", 'Not now.'],
    even: ['Have to wait for the window.', 'Call me when it opens.'],
    warm: ["Can't do anything till the window opens, sorry.", "Love to talk, but the window's shut.", 'Call me when it opens up again.'],
  },
  /** A no with a counter: the one piece more of the GM's that makes it yes, a man (`{last}`) or a pick (`{pick}`). */
  counterMan: {
    any: ["Add {last} and it's done.", "Put {last} in and we've got a deal.", 'With {last}, yes.', "Throw in {last} and you've got it."],
    dry: ['Add {last}.', 'Plus {last}, yes.'],
    even: ["With {last} in it, we're there.", "Add {last} and I'll say yes."],
    warm: ["If {last} comes with it, we've got a deal.", "Get {last} in there and I'm in.", "We're close. Add {last} and it's done."],
  },
  counterPick: {
    any: ["Add {pick} and it's done.", "Put {pick} on it and we've got a deal.", 'With {pick}, yes.', "Throw in {pick} and you've got it."],
    dry: ['Add {pick}.', 'Plus {pick}, yes.'],
    even: ["Put {pick} in and we're there.", "Add {pick} and I'll say yes."],
    warm: ["If {pick} comes with it, we've got a deal.", "Get {pick} in there and I'm in.", "We're close. Add {pick} and it's done."],
  },
  /** After a no, some of the time. */
  /** After "Nothing in it for us": try another deal. */
  retry: {
    any: ['Try me with something else.', 'Come back with something else.'],
    dry: ['Try again.', 'Something else, maybe.'],
    even: ['Bring me something else.', 'Send me something different.'],
    warm: ['Happy to look at something else, though.', 'Try me with something different, if you like.'],
  },
  /** After "Not enough" or "No fit": another deal, or another way to the same man. */
  retryMore: {
    any: ["Maybe there's another way.", 'Try me with something else.', 'Come back with something else.'],
    dry: ['Try again.', 'Something else, maybe.'],
    even: ['Bring me something else.', 'Could be another way to do it.'],
    warm: ["Keep talking to me, maybe there's another way.", "Let's keep at it.", 'Happy to look at something else, though.'],
  },
  /** After "Not for sale": ask about another man. */
  elsewhere: {
    any: ['Ask me about somebody else.', 'Anybody else, ask.'],
    dry: ['Someone else.', 'Ask about another guy.'],
    even: ['Happy to talk about somebody else.', 'Ask me about another guy.'],
    warm: ["Ask me about anybody else, I'll listen.", 'Anybody else, happy to talk.'],
  },

  // ---- asked what a man would take (`{last}` that man): one package, several
  package: {
    any: ['This would do it for {last}.', 'Something like this gets you {last}.', "That's what it would take.", 'This works for us.'],
    dry: ["That's the price.", 'This gets it done.', "That'd do it."],
    even: ["Here's what I'd need.", 'That would do it.'],
    warm: ["Here's what I'd need for {last}. Happy to talk.", 'Something like this and {last} is yours.', 'This would get it done, I think.'],
  },
  packages: {
    any: ['Any of these would do it.', 'Something like one of these.', "Here's a few ways to get {last}.", 'Any of these gets it done.'],
    dry: ['One of these.', 'Pick one.', 'Any of these.'],
    even: ["Here's what would work.", 'These would get it done.'],
    warm: ['Few ways we could do it. Have a look.', 'Any of these and {last} is yours.', "Here's what I'd need. Happy to talk it over."],
  },

  // ---- asked who he is moving: several men (all of his block named), a few of more (`movingSome`: the block has more than he names), one (`{last}`), nobody
  moving: {
    any: ["These are the guys I'd move.", "Here's who's available.", 'This is the list.'],
    dry: ['These guys.', "Here's the list."],
    even: ["Here's who I'd move.", 'These are the ones.'],
    warm: ["Here's who I'd listen on.", "These are the guys I'd move, for the right deal.", 'Happy to talk about any of these.'],
  },
  movingSome: {
    any: ["A few I'd listen on.", 'Start with these.', 'Here are a few.'],
    dry: ['A few.', 'These, for a start.'],
    even: ["Here's a few I'd move.", 'A few to start with.'],
    warm: ["Here's a few I'd listen on.", 'A few to start, happy to talk about others.', "Start with these and we'll see."],
  },
  moving1: {
    any: ["{last} is the one I'd move.", 'Just {last}, really.', "{last}'s the guy."],
    dry: ['{last}.', 'Only {last}.'],
    even: ['{last}, if anybody.', "It's {last}."],
    warm: ["Honestly, it's {last}.", "{last} is the one I'd listen on.", '{last}, right now.'],
  },
  nothing: {
    any: ['Nobody right now.', 'Not moving anyone.', "We're holding on to what we have."],
    dry: ['Nobody.', 'No one.'],
    even: ['Nothing on the block.', 'Nobody at the moment.'],
    warm: ['Honestly, nobody right now.', "We like what we've got, so nobody.", "Nobody I'd move at the moment, sorry."],
  },
} as const satisfies Record<string, Lines>;

export type GmKey = keyof typeof GM_BITS;

/** A key's lines for a man of that tone: its `any` lines and the tone's own. */
export function gmLines(key: GmKey, tone: GmTone): string[] {
  const b: Lines = GM_BITS[key];
  return [...b.any, ...(b[tone] ?? [])];
}

/** What the GM himself says when he asks (`{last}` the man he asks about); `moving` is his question as the plan words it. */
export const ME_BITS = {
  ask: ['What would it take for {last}?', 'What would you want for {last}?', 'What would it cost me to get {last}?'],
  moving: ['Who are you moving?'],
} as const;
