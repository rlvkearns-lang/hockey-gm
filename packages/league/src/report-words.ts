/**
 * The words of a report: plain hockey language, short phrases (each under 70 characters), no real names. `LINES` holds at least four wordings for every
 * finding key (a trait or a like reads the positive key, a worry the negative one); the wording is picked from the scout's id and the prospect's id, so a
 * player's report does not change wording between visits. `WORD` holds a scout's own line: one for each leaning and for each strong character finding.
 */
import { hashString } from './util';

/** The wordings of each finding key. Keys: `+g` / `-g` for an attribute group g (a skater's: shot, hands, skating, physical, defence, mind; a goalie's: reflex, position, glove, poise), the facts, and the character keys. */
export const LINES: Record<string, readonly string[]> = {
  '+shot': ['Heavy, accurate shot', 'Quick release, finds the corners', 'Scores from the slot and off the rush', 'Shot is a real weapon'],
  '-shot': ['Shot lacks power', 'Does not finish his chances', 'Release needs work', 'Accuracy comes and goes'],
  '+hands': ['Soft hands, sees the ice', 'Makes plays through traffic', 'Slick with the puck', 'Passes cleanly under pressure'],
  '-hands': ['Hands are average', 'Struggles to make plays at pace', 'Turns the puck over in tight', 'Vision is limited'],
  '+skating': ['Skates well, quick first step', 'Strong edges, hard to catch', 'Real speed through the neutral zone', 'Mobile and balanced on his skates'],
  '-skating': ['Stride needs work', 'A step slow', 'Slow to turn and get going', 'Heavy feet, loses races'],
  '+physical': ['Strong on the puck, wins battles', 'Plays a hard, heavy game', 'Hard to move off the puck', 'Throws his weight around'],
  '-physical': ['Gets pushed around', 'Needs to get stronger', 'Light along the boards', 'Avoids contact'],
  '+defence': ['Reads the play well without the puck', 'Good stick, breaks up plays', 'Blocks shots and closes lanes', 'Responsible in his own zone'],
  '-defence': ['Loose in his own end', 'Gives up chances away from the puck', 'Defending needs a lot of work', 'Poor stick in coverage'],
  '+mind': ['Smart player who competes hard', 'High hockey sense', 'Calm under pressure', 'Plays with an edge, never quits'],
  '-mind': ['Hockey sense is a question', 'Takes bad penalties', 'Presses and forces plays', 'Compete level comes and goes'],
  '+reflex': ['Quick in the crease, makes the big save', 'Fast side to side', 'Reflexes are a real strength', 'Tracks and reacts to every shot'],
  '-reflex': ['Slow to recover after a save', 'Beaten on quick plays', 'Lateral movement is a concern', 'Reflexes are average'],
  '+position': ['Square to the shooter, sound angles', 'Controls his rebounds', 'Positioning is a strength', 'Rarely out of position'],
  '-position': ['Leaves rebounds in play', 'Out of position too often', 'Positioning needs polish', 'Gives up second chances'],
  '+glove': ['Strong glove, sticks to pucks', 'Blocker side is sharp', 'Good hands, tracks the puck in', 'Catches almost everything'],
  '-glove': ['Glove hand is a weakness', 'Fights the puck at times', 'Soft on the blocker side', 'Hands lack polish'],
  '+poise': ['Calm in the big moments', 'Plays the puck well', 'Never rattled', 'Plays the puck like a third defenceman'],
  '-poise': ['Rattled after a bad goal', 'Rarely plays the puck', 'Poise comes and goes', 'Lets in the soft one'],
  big: ['Big frame, grown into it', 'Size to play in the NHL', 'Long and strong for his age', 'Imposing size'],
  small: ['Undersized', 'Small for the pro game', 'Size is a worry', 'Light and short for his role'],
  young: ['Young for the class', 'Born late, still growing', 'Has time to develop', 'Younger than most of the class'],
  old: ['Older than most of the class', 'Little room left to grow', 'Already an older prospect', 'Late to the draft'],
  strongLeague: ['Plays against strong competition', 'Tested in a top league', 'Produces against older players', 'Strong league, big minutes'],
  weakLeague: ['Weak league, hard to read', 'Plays in a lower league', 'Numbers come against weaker teams', 'League is a question'],
  producer: ['Numbers back up the eye test', 'Produces night after night', 'The stats are there', 'Puts up strong numbers'],
  light: ['Numbers are light', 'The stats are modest', 'Not much to show on paper', 'Production has been hard to come by'],
  'work+': ['Works hard all summer', 'First on the ice, last to leave', 'Takes the work seriously', 'Goes at it every off-season'],
  'work-': ['Coasts on talent', 'Needs pushing in the off-season', 'Effort comes and goes', 'Does not use his summers well'],
  early: ['Developing early', 'Further along than his age', 'Close to ready', 'Matured early'],
  late: ['Slow to develop', 'Needs time', 'A few years from a pro body', 'Late developer'],
  bloom: ['Could take a big step late', 'Late bloom in him', 'May surprise in a few years', 'Upside shows up later'],
  even: ['No flags, steady', 'Even keel, no surprises', 'Steady worker', 'Nothing to report on his character'],
};

/** The two words of a character line. */
export const CHARACTER_WORDS = { work: { up: 'Driven', down: 'Casual', mid: 'Steady' }, timing: { up: 'Early', down: 'Late', mid: 'On time' }, bloom: 'Late bloomer' } as const;

/** A scout's own word: by leaning (`up`, `down` for a scout with none, by the direction his read is off the public's) and by strong character finding. */
export const WORD: Record<string, readonly string[]> = {
  size: ['Big men win, and he is big', 'I will take size every time', 'You cannot teach his size'],
  skill: ['Skill like his is rare', 'I love the hands, rate him higher', 'Give me the skilled one'],
  numbers: ['The numbers do not lie', 'I go by what he produces', 'He produces, and that is enough for me'],
  small: ['Too small for my liking', 'Small men get broken', 'I worry about his size'],
  home: ['I know his people, he is the real thing', 'One of ours, I trust him', 'Know him from home, rate him higher'],
  up: ['I rate him ahead of the rest', 'Others sleep on him', 'Higher than the board has him'],
  down: ['Lower than the board for me', 'Not sold on him', 'I would pass at that slot'],
  'work+': ['Works harder than anyone I saw', 'Never seen a man want it more', 'He lives in the gym'],
  'work-': ['Does not love the work', 'Talent is not enough without the work', 'Has to want it more'],
  early: ['He is ready sooner than they think', 'Grown up early, he could jump in', 'Ahead of the pack'],
  late: ['Give him time, he will come', 'Do not judge him too soon', 'A slow burn, be patient'],
  bloom: ['Watch him in three years', 'Something is still coming', 'The best of him is ahead'],
};

/** One wording of `list`, fixed by the scout, the prospect and the key. */
export const pickLine = (list: readonly string[], scoutId: string, prospectId: string, key: string): string => list[hashString(`${scoutId}|${prospectId}|${key}`) % list.length]!;
