/**
 * The words of a report: plain hockey language, short phrases (under 70 characters), no real names. `LINES` holds the wordings of every finding key (a trait or a like reads
 * the positive key, a worry its own): at least five a key, a line fixed by the scout, the prospect and the key, so a player's report does not change wording between visits.
 * A wording may carry tags (`tags|text`): a voice (`plain`, `blunt`, `oldSchool`, `numbers`, `warm`: a scout of that voice uses the wordings of his voice for a key when it has any, the
 * untagged ones otherwise) and conditions on the man's visible facts (`tall`: 74 in or more, `tallest`: 77 in or more, `short`: 71 in or less, `light`: 180 lb or less, `heavy`: 195 lb or more, `F` forward, `D` defenceman, `C` centre, `W` winger, `G` goalie, `S` skater):
 * a wording that names a body, a position or a role is only said of a man it is true of. `TEMPLATES` hold a scout's own word, by occasion and voice.
 */
import type { Leaning } from './types';
import { hashString } from './util';

export type Voice = 'plain' | 'blunt' | 'oldSchool' | 'numbers' | 'warm';
export const VOICES: readonly Voice[] = ['plain', 'blunt', 'oldSchool', 'numbers', 'warm'];
export type Cond = 'tall' | 'tallest' | 'short' | 'light' | 'heavy' | 'F' | 'D' | 'C' | 'W' | 'G' | 'S';
export type Body = { height: number; weight: number; position: string };
export type Wording = { text: string; voice?: Voice; need: Cond[] };

/** Whether a man of this body satisfies every condition. */
export function fits(need: readonly Cond[], body: Body): boolean {
  const pos = body.position;
  return need.every((c) => {
    switch (c) {
      case 'tall': return body.height >= 74;
      case 'tallest': return body.height >= 77;
      case 'short': return body.height <= 71;
      case 'light': return body.weight <= 180;
      case 'heavy': return body.weight >= 195;
      case 'F': return pos === 'C' || pos === 'LW' || pos === 'RW';
      case 'D': return pos === 'LD' || pos === 'RD';
      case 'C': return pos === 'C';
      case 'W': return pos === 'LW' || pos === 'RW';
      case 'G': return pos === 'G';
      case 'S': return pos !== 'G';
    }
  });
}

/** Reads `voice conditions|text` into a wording. */
export function parseWording(raw: string): Wording {
  const bar = raw.indexOf('|');
  if (bar < 0) return { text: raw, need: [] };
  const w: Wording = { text: raw.slice(bar + 1), need: [] };
  for (const tag of raw.slice(0, bar).split(' ')) {
    if ((VOICES as readonly string[]).includes(tag)) w.voice = tag as Voice;
    else w.need.push(tag as Cond);
  }
  return w;
}

/**
 * The wordings of each finding key, as written. Keys: `+g` for an attribute group g (a skater's: shot, hands, skating, physical, defence, mind; a goalie's: reflex, position, glove, poise: the two best
 * groups are his traits), `-g` (kept from the first version, no longer written), the catalogue's likes and worries (`report-findings.ts`), the facts, and the character keys.
 */
const RAW: Record<string, readonly string[]> = {
  // ---- the traits (a group)
  '+shot': ['Hard, accurate shot', 'Quick release, finds the corners', 'F|Scores from the slot and off the rush', 'Shot is a real weapon', 'blunt|Shoots it hard and hits the net', 'oldSchool|Goalies hate seeing him with the puck', 'warm|Has a real nose for the net', 'numbers|Gets pucks on net and they go in'],
  '-shot': ['Shot lacks power', 'Does not finish his chances', 'Release needs work', 'Accuracy comes and goes'],
  '+hands': ['Soft hands, sees the ice', 'Makes plays through traffic', 'Slick with the puck', 'Passes cleanly under pressure', 'blunt|Skilled with the puck, sees everything', 'oldSchool|Hands like silk, never rushed', 'warm|Creative, a joy to watch with the puck', 'numbers|Completes the pass, keeps the puck'],
  '-hands': ['Hands are average', 'Struggles to make plays at pace', 'Turns the puck over in tight', 'Vision is limited'],
  '+skating': ['Skates well, quick first step', 'Strong edges, hard to catch', 'Real speed through the neutral zone', 'Mobile and balanced on his skates', 'blunt|Skating is the best part of his game', 'oldSchool|Skates like he was born on it', 'warm|Floats across the ice, so smooth', 'numbers|Gets there first, shift after shift'],
  '-skating': ['Stride needs work', 'A step slow', 'Slow to turn and get going', 'Labored stride, loses races'],
  '+physical': ['Strong on the puck, wins battles', 'Plays a hard, physical game', 'Stays on the puck through contact', 'tall heavy|Throws his weight around', 'blunt|Wins his battles, and knows it', 'oldSchool|Plays the game the hard way', 'warm|Tough as nails', 'numbers|Wins the battles that decide a game'],
  '-physical': ['Gets pushed around', 'Needs to get stronger', 'Gives way along the boards', 'Avoids contact'],
  '+defence': ['Reads the play well without the puck', 'Good stick, breaks up plays', 'Blocks shots and closes lanes', 'Responsible in his own zone', 'blunt|Defends well and keeps it simple', 'oldSchool|Does the dirty work in his own end', 'warm|Always in the right spot, a pleasure to watch', 'numbers|Shuts down chances before they start'],
  '-defence': ['Loose in his own end', 'Gives up chances away from the puck', 'Defending needs a lot of work', 'Poor stick in coverage'],
  '+mind': ['Smart player who makes good decisions', 'High hockey sense', 'Calm under pressure', 'Reads the play and keeps his poise', 'blunt|Smart, calm, makes the right play', 'oldSchool|Thinks the game and keeps his head', 'warm|Bright player with a calm head', 'numbers|Makes the right play and keeps his composure'],
  '-mind': ['Hockey sense is a question', 'Takes bad penalties', 'Presses and forces plays', 'Compete level comes and goes'],
  '+reflex': ['Quick in the crease, makes the big save', 'Fast side to side', 'Reflexes are a real strength', 'Tracks and reacts to every shot', 'blunt|Quick. Gets across and gets to everything', 'oldSchool|Stops pucks he has no business stopping', 'warm|Exciting to watch, springs across the crease', 'numbers|Stays with the play side to side, rarely beaten clean'],
  '-reflex': ['Slow to recover after a save', 'Beaten on quick plays', 'Lateral movement is a concern', 'Reflexes are average'],
  '+position': ['Square to the shooter, sound angles', 'Controls his rebounds', 'Positioning is a strength', 'Rarely out of position', 'blunt|Always in the right spot, rebounds are dead', 'oldSchool|Plays the angles like a veteran', 'warm|Tidy and calm in the crease', 'numbers|Gives shooters little to hit, controls the second chance'],
  '-position': ['Leaves rebounds in play', 'Out of position too often', 'Positioning needs polish', 'Gives up second chances'],
  '+glove': ['Strong glove, sticks to pucks', 'Blocker side is sharp', 'Good hands, tracks the puck in', 'Catches almost everything', 'blunt|Soft hands in the crease, nothing gets by', 'oldSchool|Hands like a trap, glove and blocker both', 'warm|Great hands, loves to snatch one out of the air', 'numbers|Holds on to the puck on both sides'],
  '-glove': ['Glove hand is a weakness', 'Fights the puck at times', 'Soft on the blocker side', 'Hands lack polish'],
  '+poise': ['Calm in the big moments', 'Plays the puck well', 'Never rattled', 'Plays the puck like a third defenceman', 'blunt|Does not rattle, handles the puck', 'oldSchool|Cool head, quiet in the crease', 'warm|Unflappable in net, nothing bothers him', 'numbers|Stays level after a goal, moves the puck cleanly'],
  '-poise': ['Rattled after a bad goal', 'Rarely plays the puck', 'Poise comes and goes', 'Lets in the soft one'],

  // ---- the facts
  big: ['tall|Big frame, grown into it', 'tall|Size to play in the NHL', 'tall|Long and strong for his age', 'tall|Imposing size', 'blunt|Big. Plain and simple', 'oldSchool|Has the frame to take punishment', 'warm|Grew into a strong young man, and still growing', 'tall tallest numbers|Among the tallest in the class', 'tall numbers|Taller than most of the class'],
  small: ['short|Undersized', 'short|Small for the pro game', 'Size is a worry', 'short|Small for his role', 'blunt short|Too small for the NHL', 'oldSchool|Bigger men will test him every night', 'warm|Plays bigger than the number on his height', 'numbers|Gives up size to most of the men he faces'],
  thin: ['Needs to add weight', 'Frame is thin', 'Has to fill out', 'Not much weight on his frame', 'blunt|Too thin for the pro game', 'oldSchool|Needs a few years of meals and weights', 'warm|Will fill out, he is still a boy', 'numbers|Lighter than most of the men he faces'],
  young: ['Young for the class', 'Born late, still growing', 'Has time to develop', 'Younger than most of the class', 'blunt|Still a kid, with years of growth to come', 'oldSchool|Birthday late in the year, plenty of runway', 'warm|Still growing into himself, a long road ahead', 'numbers|Months younger than most of the class'],
  old: ['Older than most of the class', 'Close to a finished player', 'Already an older prospect', 'Late to the draft', 'blunt|Older, what you see is what you get', 'oldSchool|Years older than the kids around him', 'warm|Mature, but there is not much left to add', 'numbers|Months older than most of the class'],
  strongLeague: ['Plays against strong competition', 'Tested in a top league', 'Plays against older players', 'Strong league, tough competition', 'blunt|Tested against men every night', 'oldSchool|A man\'s league, and a hard one', 'warm|A hard league, a real test', 'numbers|Plays in a league that does not hand out points'],
  weakLeague: ['Weak league, hard to read', 'Plays in a lower league', 'Plays against weaker teams', 'League is a question', 'blunt|Weak league, so be careful', 'oldSchool|Kids\' league, I want to see him against men', 'warm|Needs a stronger test to know where he is', 'numbers|Weak league, so discount what you see'],
  producer: ['Numbers back up the eye test', 'The stats are there', 'Puts up strong numbers', 'S|Produces night after night', 'G|Stops more than his share', 'blunt S|He produces', 'blunt G|Stops pucks, and the numbers say so', 'oldSchool|Finds a way to get it done', 'warm|Putting up numbers and having fun doing it', "numbers|Well above his league's norm this season"],
  light: ['Numbers are down', 'The stats are modest', 'Not much to show on paper', 'S|Production has been hard to come by', 'G|Save percentage is modest', 'blunt S|Not producing', 'blunt G|Lets in too many', 'oldSchool S|Not enough on the scoresheet', 'oldSchool G|Gives up goals he should stop', 'warm|Numbers have not caught up with his game yet', "numbers|Under his league's norm this season"],

  // ---- likes
  quickRelease: ['Gets the puck off before the goalie sets', 'Sneaky release, goalies lose it', 'Release is a blink and it is gone', 'Picks his spot with a quick snap', 'blunt|Quickest release in the group', 'oldSchool|Snaps it off with no windup', 'warm|Lovely release, you hardly see it coming', 'numbers|Gets it on target on the first look, shift after shift'],
  heavyShot: ['Hard shot, the puck arrives in a hurry', 'Shot has real power behind it', 'Rips it from distance', 'Goalies hear it before they see it', 'blunt|Shoots it through people', 'oldSchool|Shot that stings through the pads', 'warm|You hear his shot from the stands', 'numbers|Velocity on every shot, wrist or slap'],
  passer: ['Sees the pass before it is there', 'Puts the puck on the tape', 'Threads it through the seam', 'Always has the next play in his head', 'blunt|Best passer in the group', 'oldSchool|Finds the open man with eyes in the back of his head', 'warm|Loves to set people up, always looking for the open man', 'numbers|Sets up a chance nearly every shift'],
  hands: ['Hands in tight, beats men one on one', 'Dangles out of trouble', 'Slippery with the puck', 'Pulls the puck through a stick and a skate', 'blunt|Stickhandles through anyone', 'oldSchool|Never loses the puck in a scrum', 'warm|Fun to watch with the puck', 'numbers|Rarely loses the puck, wins most one-on-ones'],
  poise: ['Never in a hurry with the puck', 'Waits for the play to open', 'Holds it a beat longer and makes the play', 'Poised, patient, and confident with the puck', 'blunt|Cool as anything', 'oldSchool|Does not panic, big game or not', 'warm|Calm with the puck, nothing rattles him', 'numbers|Makes the right play when the lane closes'],
  smart: ['Thinks the game a step ahead', 'Always in the right spot', 'Good hockey brain', 'Reads the ice before the play happens', 'blunt|Smart, simple as that', 'oldSchool|Knows where the puck is going', 'warm|Reads the game two plays ahead', 'numbers|Makes the right read most nights'],
  speed: ['F|Real jets, gets behind the defence', 'W|Flies up the wing', 'Top speed to burn', 'Wears men out chasing him', 'blunt|Fast. Faster than anyone here', 'oldSchool|Can really skate, the other team cannot catch him', 'warm|Pure joy watching him skate', 'numbers|Wins the race to the puck almost every time'],
  firstStep: ['Explosive first three steps', 'Quick feet, turns on a dime', 'Quick off the mark and shifty on his edges', 'Gets to the puck before anyone sets', 'blunt|Gets going in a blink', 'oldSchool|Lightning out of the corner', 'warm|Quick on his feet and fun to watch', 'numbers|Wins the first three strides, again and again'],
  strong: ['Strong on his skates, hard to knock down', 'Wins the board battles with leverage', 'Strong through the legs and core, and he uses it', 'Bounces off checks and keeps going', 'blunt|Stronger than he looks', 'oldSchool|A man among boys on the puck', 'warm|Strong in the legs and the core', 'numbers|Rarely goes down, rarely moved off the puck'],
  bigAndMoves: ['Skates well for his size', 'Big man who can really move', 'Long strides cover the ice in a hurry', 'Size and feet together, a rare mix', 'blunt|Big, and he skates', 'oldSchool|Size and feet, you cannot teach either', 'warm|Gentle giant on skates, moves beautifully', 'numbers|Keeps up with the fast ones despite his reach'],
  usesSize: ['Uses his size, finishes his checks', 'Makes the other team pay for coming near him', 'Wins the corner with size and a stick', 'Plays big every shift', 'blunt|Big and he hits', 'oldSchool|Hits everything and takes his time doing it', 'warm|Big body that plays like it', 'numbers|Finishes every check he can reach'],
  bodyOnLine: ['Puts his body on the line', 'Eats pucks for his goalie', 'Gets in the lane and stays there', 'Hurts and keeps going', 'blunt|Blocks shots and does not flinch', 'oldSchool|Dives in front of anything', 'warm|Pays the price, whatever it takes', 'numbers|In the lane again and again'],
  compete: ['Battles harder than the man across from him', 'Wins the puck battles nobody else wants', 'Battles on every shift', 'Fights for every inch of ice', 'blunt|Never stops competing', 'oldSchool|Hates losing more than he likes winning', 'warm|Gives everything, even in a lost game', 'numbers|Wins his share of 50-50 pucks, and then some'],
  motor: ['Motor does not stop', 'Looks fresh in the third period', 'Good gas tank', 'Same legs at the end as at the start', 'blunt|Never tires', 'oldSchool|Runs all night and never complains', 'warm|Always has more in the tank', 'numbers|Sixty minutes in and still the same pace'],
  disciplined: ['Stays out of the box', 'Clean player, no silly penalties', 'Plays the whistle right', 'Hard but fair, refs know him', 'blunt|Keeps his stick down', 'oldSchool|Plays hard and plays it clean', 'warm|Plays hard but fair, never a silly penalty', 'numbers|Almost never in the box for his minutes'],
  pest: ["Gets under opponents' skin", 'A rat, and proud of it', 'Chippy, makes the other team lose focus', 'Gets in the way and in their heads', 'blunt|Annoying to play against, in a good way', 'oldSchool|Pest in the best sense, always in someone\'s face', 'warm|Loves to stir it up, then smiles about it', 'numbers|A crowd gathers and a penalty follows, most nights'],
  stick: ['Active stick, breaks up plays', 'Strips the puck with a quick poke', 'Takes away time and space with his stick', 'Stick is always in the lane', 'blunt|Great stick', 'oldSchool|Stick on the ice, pokes it away clean', 'warm|Neat little poke checks, clean as can be', 'numbers|Takes the puck away more than most'],
  positioning: ['Always between his man and the net', 'Defends smart, rarely caught', 'Reads the rush early and closes the gap', 'Reliable in his own end', 'blunt|Does not get beat', 'oldSchool|Knows his job and does it right', 'warm|Dependable, you never worry when he is out', 'numbers|Rarely out of position in his own end'],
  faceoffs: ['C|Wins draws, starts the shift with the puck', 'C|Strong on faceoffs', 'C|Good in the dot', 'C|Cleans up the draw with his stick and body', 'C blunt|Wins the draw', 'C oldSchool|Real centre, owns the dot', 'C warm|Smart in the circle, a pleasure to line up against', 'C numbers|Wins more than half his draws'],
  netFront: ['Good hands around the net, tips and rebounds', 'Finds the loose puck in the crease', 'Eyes and hands in sync at the net', 'Gets a stick on shots from the point', 'blunt|Deflections. He gets them', 'oldSchool|Parks in front and cashes in', 'warm|Great hand-eye, tips pucks you cannot see', 'numbers|Tips and deflects at a high rate'],
  durable: ['Built to last, plays through bumps', 'Rarely hurt', 'Takes a hit and bounces back up', 'Tough to hurt', 'blunt|Does not get hurt', 'oldSchool|Plays through the bumps, never misses a game', 'warm|Takes his bumps and carries on', 'numbers|Availability will not be his problem'],
  sticksUp: ['Sticks up for teammates', "Has his teammates' backs", 'Teammates know he is coming to help', 'Answers the bell for his line', 'blunt|Touch his linemate and you answer to him', 'oldSchool|First one in when a teammate is in trouble', 'warm|Looks after the others, big heart', 'numbers|Steps in every time a teammate is hit'],
  lovedInRoom: ['The room loves him', 'Teammates gravitate to him', 'Glue in the dressing room', 'Everyone wants him on their team', 'blunt|Everybody likes him. Everybody', 'oldSchool|Glue guy, good in the room', 'warm|Great teammate, always laughing with the group', 'numbers|Every team he has played on says the same thing'],

  // ---- worries
  softForSize: ['tall|Does not use his size', 'tall|Plays smaller than his frame', 'tall|Avoids contact for a man his size', 'tall|Has the body, not the edge', 'tall blunt|Big and soft', 'tall oldSchool|Wants no part of the corners', 'tall warm|Has the body, not yet the edge', 'tall numbers|Should be hitting more, and is not'],
  nervous: ['Nervous with the puck', 'Rushes when the pressure is on', 'Gets tight in big moments', 'Hurries the play when a man closes', 'blunt|Panics with the puck', 'oldSchool|Hot potato, cannot wait to pass it', 'warm|Still learning to stay calm out there', 'numbers|Makes mistakes when a man closes on him'],
  needsPush: ['Needs a bit of pushing', 'Gives up on plays', 'Fades out of the battles', 'Does not always pay the price', 'blunt|Needs a push', 'oldSchool|Has to be told to compete', 'warm|Needs a nudge to play harder', 'numbers|Disappears for stretches of games'],
  slowFeet: ['Slow feet', 'Slow first step, hard to turn', 'Stuck in mud on the first three strides', 'Cannot turn quickly enough for the pro game', 'blunt|Feet are slow', 'oldSchool|Gets caught flat-footed against quick men', 'warm|Still a step slow on his skates', 'numbers|Gets beat to pucks by a stride'],
  noTopGear: ['No top gear', 'F|Cannot beat the defence wide', 'Not a burner', 'Straight-line speed is average at best', 'blunt|Not fast enough', 'oldSchool|Will get caught from behind', 'warm|Not a burner, but he gets there', 'numbers|Top speed sits below the group'],
  offAwareness: ['Poor offensive awareness', 'Does not see the play developing', 'Misses the open man', 'Offence comes from instinct only', 'blunt|Does not see the ice', 'oldSchool|Head down, misses the play', 'warm|Still learning where to be in the offensive zone', 'numbers|Misses the open man too often'],
  caughtOut: ['Gets caught out', 'Chases the puck and loses his man', 'Wanders out of position', 'Caught up the ice when it turns over', 'blunt|Out of position again', 'oldSchool|Hangs around the puck and leaves his man', 'warm|Ends up in the wrong spot more often than not', 'numbers|Caught up ice on too many goals against'],
  turnovers: ['Turns the puck over too much', 'Gives it away in his own end', 'Coughs it up under pressure', 'Forces plays that are not there', 'blunt|Gives it away', 'oldSchool|Careless with the puck', 'warm|The puck gets away from him too often', 'numbers|Too many giveaways for his minutes'],
  badPenalties: ['Takes bad penalties', 'Retaliates', 'Hooks and holds when he is beaten', 'Costs his side in the box', 'blunt|Sits in the box too much', 'oldSchool|Takes the second shot, the one the ref sees', 'warm|Pushes it a little too far and pays for it', 'numbers|Too many penalties for his minutes'],
  weakShot: ['Shot lacks power', 'Goalies are not scared of his shot', 'Not much heat on the shot', 'Needs more zip on the shot', 'blunt|No shot to speak of', 'oldSchool|Soft shot, the goalie eats it', 'warm|Shot has no sting yet', 'numbers|Shots reach the goalie with little pace'],
  noFinish: ['Does not finish his chances', 'Shoots it into the goalie', 'Hands go cold in front of the net', 'Gets the looks, misses the net', 'blunt|Cannot finish', 'oldSchool|Gets the chances and wastes them', 'warm|Great looks, the puck just will not go in', 'numbers|Chances in, goals out, the ratio is poor'],
  weak: ['Gets pushed around', 'Needs to get stronger', 'Loses puck battles to stronger men', 'Weak through the legs and core', 'blunt|Loses battles on the wall', 'oldSchool|Will get knocked off the puck by grown men', 'warm|Needs a few summers in the gym', 'numbers|Loses most of his board battles'],
  shyContact: ['Avoids contact', 'Shies away from the corners', 'Plays on the outside', 'Does not like the rough stuff', 'blunt|Stays out of the corners', 'oldSchool|Hits? Not him', 'warm|Plays on the outside, steers clear of the rough stuff', 'numbers|Rarely finishes a check'],
  fragile: ['Injury prone', 'Gets banged up', 'Body has let him down before', 'Misses too much time', 'blunt|Hurt too often', 'oldSchool|Cannot stay in the lineup', 'warm|Unlucky with the bumps and bruises', 'numbers|Games missed add up'],
  fades: ['Fades late in games', 'Runs out of gas', 'Legs go in the third', 'Shifts get shorter as the night goes on', 'blunt|Tires', 'oldSchool|Cannot go sixty minutes yet', 'warm|Needs to build his legs for the long season', 'numbers|Third-period legs are not there'],
  drawsLost: ['C|Loses draws', 'C|Loses too many faceoffs', 'C|Starts shifts without the puck', 'C|Beaten on the dot by stronger men', 'C blunt|Cannot win a draw', 'C oldSchool|Centre who gets beaten on the dot', 'C warm|Still learning the dot', 'C numbers|Wins well under half his draws'],
  notTeam: ['Not a team player', 'Plays his own game', 'Keeps to himself, away from the group', 'Does not make his linemates better', 'blunt|Teammates do not enjoy playing with him', 'oldSchool|Lone wolf, not one for the team', 'warm|Needs to learn to lean on his teammates', 'numbers|Passes up the extra pass when he can'],
  selfFirst: ['Plays for his own numbers', 'Chases points', 'Plays for the highlight', 'Wants the credit', 'blunt|Cares about his stats, not the win', 'oldSchool|Me first, team second', 'warm|Wants the spotlight, will grow out of it', 'numbers|Stats matter to him more than results'],
  foldsUp: ['Goes down easy', 'Wilts when the game turns physical', 'Does not like it when it gets rough', 'Bounces off the boards and stays down', 'blunt|Gets knocked down and stays there', 'oldSchool|Goes soft when the playoffs get tough', 'warm|Needs to toughen up, and he will', 'numbers|Comes off the puck when a man leans on him'],
  noBlocks: ['Does not block shots', 'Gets out of the lane', 'Ducks out of the way', 'Not one to pay the price in front of his goalie', 'blunt|Will not block a shot', 'oldSchool|Will not step in front of a slapshot', 'warm|Blocking shots is not his strength yet', 'numbers|Few blocks for his minutes'],
  poorStick: ['Stick is dead in coverage', 'Does not break up plays', 'Passes go right through his stick', 'Stick is no help in his own end', 'blunt|Stick does nothing', 'oldSchool|Stick on the ice? Not him', 'warm|His stick is not much help yet', 'numbers|Rarely takes the puck away'],
  dull: ['Slow to read the play', 'Thinks the game a step behind', 'Reacts instead of anticipating', 'Hockey sense is a question', 'blunt|Not smart with the puck', 'oldSchool|Plays on instinct, no plan', 'warm|The game comes fast for him right now', 'numbers|Makes the wrong read too often'],
  noPass: ['Passes miss the tape', 'Hard to receive his passes', 'Forces the pass that is not there', 'Passes are off target', 'blunt|Cannot pass', 'oldSchool|Hits the other team\'s stick more than his own', 'warm|Still learning to find the open man', 'numbers|Completes too few passes under pressure'],
  noTips: ['Cannot get a stick on pucks around the net', 'Misses the deflection', 'Hand-eye is not there', 'Fans on the puck in tight', 'blunt|Cannot tip a puck', 'oldSchool|Lost around the crease, no touch', 'warm|Still finding his hands around the net', 'numbers|Misses the tip more than he gets it'],
  oneTrick: ['Cannot beat a man one on one', 'Predictable with the puck', 'Straight ahead, no moves', 'Does not have the dangle to get around anyone', 'blunt|No moves', 'oldSchool|Plays it straight, so they play him straight', 'warm|Not creative enough with the puck yet', 'numbers|Loses most of his one-on-one battles with the puck'],
  hotHead: ['Lets his temper get the best of him', 'Loses his cool when things go wrong', 'Short fuse', 'Wears his frustration where everybody sees it', 'blunt|Short fuse', 'oldSchool|Boils over at the wrong time', 'warm|Cares a lot, sometimes too much', 'numbers|Frustration shows after a bad shift'],
  unsteady: ['Off balance on his skates', 'Falls down too easily', 'Edges are shaky under contact', 'Loses his feet when a man leans on him', 'blunt|Falls down', 'oldSchool|Cannot stay on his skates in traffic', 'warm|Balance is not there yet', 'numbers|Goes down more than most on contact'],
  wildSlap: ['S|Slapshot sprays all over', 'S|Winds up and misses the net', 'S|One-timer is not on target', 'S|Slapper is loud and loose', 'S blunt|Cannot hit the net with a slapper', 'S oldSchool|Long wind-up, nothing to show for it', 'S warm|Slapper will tighten up with reps', 'S numbers|Misses the net often on the one-timer'],

  // ---- goalie likes
  gQuick: ['G|Makes the impossible save', 'G|Springs across the crease', 'G|Stops what he cannot see', 'G|Snaps out a pad or a glove at the last second', 'G blunt|Fastest goalie I saw', 'G oldSchool|Quick enough to rob a good shooter', 'G warm|Exciting to watch, comes up with the big one', 'G numbers|Stops the high-danger chances at a good rate'],
  gLateral: ['G|Gets across the crease in a flash', 'G|Seam passes do not beat him', 'G|Feet always moving, always set', 'G|Tight, quick pushes side to side', 'G blunt|Moves side to side like a cat', 'G oldSchool|Tracks the cross-ice pass every time', 'G warm|Glides across the crease so smoothly', 'G numbers|Cross-crease saves are routine for him'],
  gSquare: ['G|Square to the shooter every time', 'G|Plays the angles like a pro', 'G|Smart depth in the crease', 'G|Gives the shooter nothing to look at', 'G blunt|Always in position', 'G oldSchool|Rises up in the crease, makes it look easy', 'G warm|Calm and tidy, always in the right spot', 'G numbers|Shooters have little net to hit'],
  gRebounds: ['G|Smothers or steers every rebound', 'G|Rarely gives a second chance', 'G|Soft pads, kills the puck dead', 'G|Leaves nothing on the doorstep', 'G blunt|No rebounds', 'G oldSchool|Eats the first shot and the second', 'G warm|Tidy goalie, nothing left in the slot', 'G numbers|Few goals against off a second chance'],
  gGlove: ['G|Quick glove, snatches pucks', 'G|Catches it clean', 'G|Robs shooters high glove side', 'G|Glove hand is a weapon', 'G blunt|Glove is money', 'G oldSchool|Glove like a trap', 'G warm|Pretty glove save, reaches out and grabs it', 'G numbers|Rarely loses a puck off the glove'],
  gBlocker: ['G|Blocker hand is sharp', 'G|Turns pucks aside with the blocker', 'G|Directs the puck to the corner', 'G|Rarely fooled on the stick side', 'G blunt|Blocker side is shut', 'G oldSchool|Never beaten on the stick side', 'G warm|Steady blocker, rarely fooled', 'G numbers|Blocker-side shots rarely beat him'],
  gPlaysPuck: ['G|Moves the puck out quickly', 'G|Handles dump-ins for his defence', 'G|Stickhandling is a real asset', 'G|Starts the breakout from his net', 'G blunt|Good with the stick', 'G oldSchool|Stops the dump-in and starts the breakout', 'G warm|Makes the first pass a good one, every time', 'G numbers|Gets the puck to his defence cleanly'],
  gCalm: ['G|Does not rattle', 'G|Shakes off a goal in seconds', 'G|Even after a bad one, he is the same', 'G|Next-save mindset', 'G blunt|Does not blink', 'G oldSchool|Ice in his veins', 'G warm|Unflappable in net, nothing bothers him', 'G numbers|Bounces back after a goal against'],

  // ---- goalie worries
  gSlowReact: ['G|Slow to react', 'G|Late on the quick shot', 'G|Eyes ahead of his hands', 'G|Beaten by a quick release', 'G blunt|Too slow', 'G oldSchool|Sees it late, gets there later', 'G warm|Reactions are not there yet', 'G numbers|Gives up too many high-danger chances'],
  gSlides: ['G|Slow side to side', 'G|Cannot cover the cross-crease play', 'G|Left behind on east-west plays', 'G|Pushes are late and loose', 'G blunt|Cannot get across', 'G oldSchool|Seam passes beat him all day', 'G warm|Still raw side to side', 'G numbers|Cross-ice goals against are a trend'],
  gOutOfPos: ['G|Plays too deep in his net', 'G|Shaky on his angles', 'G|Stands too far back', 'G|A step off the post', 'G blunt|Bad angles', 'G oldSchool|Out of position, again', 'G warm|Still learning his angles', 'G numbers|Leaves net open on shots he should stop'],
  gSpills: ['G|Spills rebounds', 'G|Leaves juicy rebounds', 'G|Cannot control the puck off his pads', 'G|Kicks it right back to the shooter', 'G blunt|Rebounds everywhere', 'G oldSchool|Gives them a second look every time', 'G warm|Needs to tidy up his rebounds', 'G numbers|Second-chance goals against pile up'],
  gSoftGlove: ['G|Soft glove', 'G|Pucks pop out of the glove', 'G|Misses with the glove high', 'G|Drops what he should hold', 'G blunt|Glove is weak', 'G oldSchool|Hands let him down', 'G warm|Glove is not there yet', 'G numbers|Glove-side goals against run high'],
  gWeakBlocker: ['G|Weak on the blocker side', 'G|Pucks off the blocker go to trouble', 'G|Blocker hand is slow', 'G|Beaten stick side', 'G blunt|Blocker leaks', 'G oldSchool|Shooters pick the stick side on him', 'G warm|Blocker side still needs polish', 'G numbers|Stick-side goals against run high'],
  gNoPuck: ['G|Poor with the puck', 'G|Gives it away when he plays it', 'G|Dump-ins cause him trouble', 'G|Should stay in his net', 'G blunt|Leave the puck alone', 'G oldSchool|Stops the puck, plays nothing', 'G warm|Still learning to play the puck', 'G numbers|Turns it over when he tries to play it'],
  gRattled: ['G|Loses his composure after a goal against', 'G|Does not recover from the soft one', 'G|Head drops after one goes in', 'G|Goals against come in bunches', 'G blunt|One bad goal, bad night', 'G oldSchool|Wears every goal on his face', 'G warm|Needs a short memory after a goal against', 'G numbers|Second goal follows the first too often'],

  // ---- character
  'work+': ['Works hard all summer', 'First on the ice, last to leave', 'Takes the work seriously', 'Goes at it every off-season', 'blunt|Lives in the gym', 'oldSchool|Hardest worker I have seen in years', 'warm|Great attitude, first one in the rink', 'numbers|Puts in the extra hours and it shows'],
  'work-': ['Coasts on talent', 'Needs pushing in the off-season', 'Effort comes and goes', 'Does not use his summers well', 'blunt|Has the talent, not the work', 'oldSchool|Talent runs out without the work', 'warm|Needs someone to push him', 'numbers|Puts in fewer hours than the rest'],
  lazy: ['Lazy, plain and simple', 'Does not like the work', 'Skips what he does not enjoy', 'Does the minimum', 'blunt|Lazy', 'oldSchool|Does the minimum, always has', 'warm|Easygoing to a fault, does not push himself', 'numbers|Skips the extra work, every time'],
  early: ['Developing early', 'Further along than his age', 'Close to ready', 'Matured early', 'blunt|Ahead of the curve already', 'oldSchool|Grown up early, ahead of the boys around him', 'warm|Matured early and carries it well', 'numbers|Months ahead of his age group'],
  late: ['Slow to develop', 'Needs time', 'A few years from pro ready', 'Late developer', 'blunt|Years away', 'oldSchool|A slow burn, give him time', 'warm|Still growing into himself, worth the wait', 'numbers|Behind his age curve for now'],
  bloom: ['Could take a big step late', 'Late bloom in him', 'May surprise in a few years', 'Upside shows up later', 'blunt|Gets better late, wait for it', 'oldSchool|The best of him is ahead of him', 'warm|Has a big step left in him', 'numbers|Fits the late-bloom profile'],
  even: ['Nothing stands out, good or bad', 'Even keel, no surprises', 'Steady, no surprises', 'Nothing to worry about off the ice', 'blunt|No problems, no stories', 'oldSchool|Quiet professional, no fuss', 'warm|Good kid, no worries', 'numbers|Nothing separates him from the group off the ice'],
  lead: ['Natural leader, others follow', 'Captain material', 'Takes charge in the room', 'The group looks to him', 'blunt|Leader', 'oldSchool|Wears the letter, whether or not he has one', 'warm|The other kids look up to him', 'numbers|Has been captain everywhere he has played'],
  loyal: ['Loyal to the end', 'Sticks with his teammates', 'One-team man in the making', 'Goes to bat for his people', 'blunt|Will not jump ship', 'oldSchool|You can count on him, always', 'warm|Loyal friend, the guys trust him', 'numbers|Has stayed put with every team'],
  disloyal: ['Looks out for himself first', 'Would jump if a better offer came', 'Loyal to the next contract', 'Does not stay put', 'blunt|Will leave when it suits him', 'oldSchool|No loyalty to anything but himself', 'warm|Still growing out of putting himself first', 'numbers|Moves on when the next team offers'],
  ego: ['Big ego, needs the spotlight', 'Thinks he is the star already', 'Has the answers before the question', 'Full of himself', 'blunt|Full of himself', 'oldSchool|Thinks he has made it already', 'warm|Confident to the point of cocky', 'numbers|Talks about his own numbers a lot'],
  humble: ['Humble, credits his linemates', 'No ego, wants to learn', 'Polite and low-key', 'Quick to give credit away', 'blunt|No ego at all', 'oldSchool|Carries his own bag and says thank you', 'warm|Humble, polite, a pleasure to deal with', 'numbers|Never talks about his own numbers'],
  room: ['Everybody loves him in the dressing room', 'Great in the room', 'The guys love him', 'Brings the group together', 'blunt|The room likes him', 'oldSchool|The glue in a dressing room', 'warm|Life of the dressing room', 'numbers|Every coach said the same about him'],
  trouble: ['Causes problems in the room', 'Teammates tire of him', 'Hard to have in a dressing room', 'Rubs people the wrong way', 'blunt|Poison in the room', 'oldSchool|Spoils a dressing room', 'warm|Struggles to get along with the group', 'numbers|Each team he left breathed easier'],
  heart: ['Wears his heart on his sleeve', 'Cares so much it shows on his face', 'Emotional, for better and worse', 'Can be seen fuming on the bench', 'blunt|Cannot hide how he feels', 'oldSchool|Emotion is his fuel', 'warm|Passionate kid, everything matters to him', 'numbers|Visibly upset after a loss'],
  keel: ['Never too high or too low', 'Same man win or lose', 'Handles the ups and downs evenly', 'Level head, nothing changes him', 'blunt|Does not get rattled', 'oldSchool|Same player on the best and worst days', 'warm|Calm, steady presence', 'numbers|No swings in how he plays after a loss'],
  quiet: ['Quiet, leads by example', 'Keeps to himself, says little', 'Shy off the ice', 'Lets his play talk', 'blunt|Says little', 'oldSchool|Speaks with his game', 'warm|Shy off the ice, comes out slowly', 'numbers|Few words, plenty of production'],
  vocal: ['Talks all game long', 'Loud voice on the bench', 'Always chirping', 'Plenty to say, and says it', 'blunt|Never shuts up', 'oldSchool|Talks a good game, backs it up', 'warm|Chatty, brings the energy', 'numbers|First to speak up at every meeting'],
  dog: ['Dog on a bone, will not let go', 'Does not quit on a puck', 'Stubborn in the best way', 'Keeps going after it', 'blunt|Will not let go', 'oldSchool|Hangs on until he wins it', 'warm|Stubborn kid, loves a fight for the puck', 'numbers|Keeps going back at the puck'],
};

/** Every key's wordings, read. */
export const WORDINGS: Record<string, readonly Wording[]> = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, v.map(parseWording)]));
/** The text of every wording of each key (the first version's shape). */
export const LINES: Record<string, readonly string[]> = Object.fromEntries(Object.entries(WORDINGS).map(([k, v]) => [k, v.map((w) => w.text)]));

/** The words of a character line. */
export const CHARACTER_WORDS = {
  work: { up: 'Driven', down: 'Casual', mid: 'Steady', lazy: 'Lazy' }, timing: { up: 'Early', down: 'Late', mid: 'On time' }, bloom: 'Late bloomer', none: 'Neither here nor there',
  person: {
    lead: 'Leader', loyal: 'Loyal', disloyal: 'Looks out for himself', ego: 'Egotistical', humble: 'Humble', room: 'Loved in the room', trouble: 'Trouble in the room',
    heart: 'Heart on his sleeve', keel: 'Even keel', quiet: 'Quiet', vocal: 'Vocal', dog: 'Dog on a bone',
  },
} as const;

/**
 * A scout's own one-line word, by leaning, direction and character, the fallback when no template of the occasion fits the man (a template may carry conditions, `tall|...`, and is only said of a man it
 * fits). Only `up`, `down`, `sleeper`, `agree` and `top` speak of rank, and they are told by standing.
 */
export const WORD: Record<string, readonly string[]> = {
  size: ['tall|Big men win, and he is big', 'tall|Size matters to me, and he has it', 'tall|You cannot teach his size'],
  skill: ['Skill like his is rare', 'I love the hands', 'He is skilled, and that comes first for me'],
  numbers: ['The numbers do not lie', 'I go by what he produces', 'He produces, and that is enough for me'],
  small: ['short|Too small for my liking', 'short|Small men get broken', 'short|He is small, and that worries me'],
  home: ['I know his people, I saw him all year', 'One of ours, I saw a lot of him', 'I know him from home'],
  up: ['I rate him ahead of the rest', 'Higher than the board has him'],
  sleeper: ['Others sleep on him', 'A steal where he is ranked'],
  agree: ['The board has him about right', 'No quarrel with the board'],
  top: ['The board has him right. Top of the class', 'As good as they say'],
  down: ['Lower than the board for me', 'Not sold on him', 'I would pass at that slot'],
  'work+': ['Works harder than anyone I saw', 'Never seen a man want it more', 'He lives in the gym'],
  'work-': ['Does not love the work', 'Talent is not enough without the work', 'Has to want it more'],
  early: ['He is ready sooner than they think', 'Grown up early, he could jump in', 'Ahead of the other kids'],
  late: ['Give him time, he will come', 'Do not judge him too soon', 'A slow burn, be patient'],
  bloom: ['Watch him in three years', 'Something is still coming', 'The best of him is ahead'],
};

/** One wording of `list`, fixed by the scout, the prospect and the key. */
export const pickLine = (list: readonly string[], scoutId: string, prospectId: string, key: string): string => list[hashString(`${scoutId}|${prospectId}|${key}`) % list.length]!;

/**
 * The wording of `key` for this scout: those that fit the man's body, then the ones tagged to the scout's voice when there are any, else the untagged ones (else any that fits).
 * Fixed by the scout, the prospect and the key.
 */
export function wordingFor(key: string, voice: Voice, body: Body, scoutId: string, prospectId: string): string {
  const allowed = WORDINGS[key]!.filter((w) => fits(w.need, body));
  const mine = allowed.filter((w) => w.voice === voice), plain = allowed.filter((w) => w.voice === undefined);
  const pool = mine.length > 0 ? mine : plain.length > 0 ? plain : allowed;
  return pool[hashString(`${scoutId}|${prospectId}|${key}`) % pool.length]!.text;
}

/** The voice a scout writes in, fixed by who he is (not saved): a numbers leaning is always numbers, a size leaning is old school or blunt, the rest by a hash of his id and name. */
export function voiceOf(scout: { id: string; name: string; leaning: Leaning }): Voice {
  const h = hashString(`voice|${scout.id}|${scout.name}`);
  if (scout.leaning === 'numbers') return 'numbers';
  if (scout.leaning === 'size') return h % 2 === 0 ? 'oldSchool' : 'blunt';
  return VOICES[h % VOICES.length]!;
}

/**
 * A scout's own word, by occasion then voice. A template may start with conditions (`tall|...`) and has slots filled from the man: `{last}` his last name, `{height}` (5'7"), `{team}`, `{league}`,
 * `{points}` and `{games}` (this season's line), `{comp}`. Occasions: `read:up` / `read:down` / `read:agree` / `read:top` (his read far from the public's, or at it), `lean:*` (his leaning), `char:*` (a strong
 * character finding), `like:*` / `worry:*` (the finding itself: `OCCASION_OF` maps each key to its occasion, and a template says only what is true of every key that shares it), `gem`, `comp`.
 * Standing: only the `read:*` and `gem` occasions speak of where he is ranked or picked: `read:up` is told only of a man our staff ranks clearly ahead of the board (the `gem` distance) and outside the
 * consensus top 10, the sleeper words of `gem` only outside the first round (consensus 33 or later); `read:down` only where our rank is clearly worse; `read:agree` / `read:top` where the two agree. Every
 * other template speaks of the man and the scout's taste, never of a rank, a slot, taking or passing. A voice with no template for an occasion writes the plain one.
 */
export const TEMPLATES: Record<string, Partial<Record<Voice, readonly string[]>>> = {
  'read:up': {
    plain: ['I have {last} well above where the board has him.', 'The board has {last} wrong. I would move him up.', 'I like {last} better than the board does.', 'Look again at {last}. The board is low on him.', '{last} is a better player than his place on the board.', 'The board is missing something with {last}.'],
    blunt: ['{last} is too low on the board. Take him earlier.', 'The board has {last} too low. Plain as that.', 'Move {last} up.', '{last} is better than the board says.'],
    oldSchool: ['I watched {last} all winter and I would take him well before the board does.', 'The board never sat through a cold January game with {last}. I did.', 'The board is a spreadsheet. {last} is a player, and a better one than that.', 'A man like {last} should go well before the board has him.'],
    numbers: ['{points} in {games} for {team}, and the board does not see it.', 'Every way I count {last}, he comes out ahead of the board.', 'The board undersells {last}. The gap is clear.', 'Count it however you like, the board has {last} low.'],
    warm: ['I keep thinking about {last}. Better every time I see him.', 'I would be glad to see {last} go well above where the board has him.', 'Nobody sees it yet, but I love {last}.', 'The more I see of {last}, the more the board looks wrong.'],
  },
  'read:agree': {
    plain: ['The board has {last} about right.', 'I see {last} where the board does.', 'No quarrel with the board on {last}.', 'The board and I agree on {last}.', '{last} is about where he should be.', 'Nothing to fix on the board with {last}.'],
    blunt: ['{last} is where he should be. No argument.', 'The board has {last} right.', 'I agree with the board on {last}.', 'Fair spot for {last}.'],
    oldSchool: ['I watched {last} all winter and the board has him where I would.', 'The board has {last} where an old scout would put him.', 'I came to the same place the board did with {last}.', 'No surprises with {last}. He is where he belongs.'],
    numbers: ['Every way I count {last}, he lands where the board has him.', '{points} in {games} for {team} fits his slot on the board.', 'My numbers match the board on {last}.', 'The board and my count agree on {last}.'],
    warm: ['I like {last}, and the board is right about him.', 'The board has {last} about where I feel he is.', 'I am happy with where the board has {last}.', 'A fair place for a good player, {last}.'],
  },
  'read:top': {
    plain: ['The board has {last} right. He belongs at the top of the class.', 'No argument with the board. {last} is one of the best in the class.', '{last} is every bit as good as the board says.', 'Top of the class, and {last} earned it.'],
    blunt: ['The board has {last} right. Top of the class.', '{last} is as good as they say.', 'No debate. {last} is near the top.'],
    oldSchool: ['I watched {last} all winter. He is every bit the player the board says.', 'You rarely see a boy like {last}. The board is right.'],
    numbers: ['Every way I count {last}, he is at the top, where the board has him.', 'My count puts {last} where the board does, at the top.'],
    warm: ['{last} is as good as everyone says, and I am glad to see him.', 'The best of the class, {last}, and a pleasure to watch.'],
  },
  'read:down': {
    plain: ['I have {last} lower than the board does.', 'Not sold on {last}. I would pass at that slot.', 'The board is a little high on {last}.', 'I see less in {last} than the board does.', '{last} has not shown me enough for that spot.'],
    blunt: ['{last} is overrated. I would pass.', 'The board is too high on {last}.', 'Not {last}. Not that high.', '{last} is not that good.'],
    oldSchool: ['I have seen {last} fade when the game gets hard. Not for me at that slot.', 'The board loves a number. I watched {last} play and I am not sold.', '{last} looked a lot better on paper than in January.', 'Too high for {last}. I have seen what he does against a good team.'],
    numbers: ['{points} in {games} in the {league} looks better than he plays.', 'Every way I count {last}, he comes out behind the board.', 'The board is generous with {last}. My count is lower.', 'Strip out the {league} and the numbers on {last} shrink.'],
    warm: ['I like the player, {last}, but I cannot put him that high.', 'I wish I could rank {last} higher. I just do not see it.', 'I like {last}, but the board is kinder than I am.', '{last} has the talent. Not that good a player yet.'],
  },
  'lean:size': {
    plain: ['tall|Size matters, and {last} has it.', 'tall|{last} has the frame for the pro game.'],
    blunt: ['tall|{height} is a lot of man.', 'tall|Big men win. {last} is big.', 'tall|Size matters. {last} has it.'],
    oldSchool: ['tall|You win in the spring with men like {last}.', 'tall|You cannot teach a frame like {last} has.', 'tall|{last} is built for the long grind.'],
  },
  'lean:small': {
    plain: ['short|{height} is too small for me, and I worry about {last}.', 'short|Small men get broken. I worry about {last}.'],
    blunt: ['short|{height}. That is the problem with {last}.', 'short|Too small. I cannot get past it.'],
    oldSchool: ['short|The NHL is hard on small men, and {last} is small.'],
    warm: ['short|I like {last}, but {height} worries me.'],
    numbers: ['short|Players of {height} rarely hold up. That is my worry with {last}.'],
  },
  'lean:skill': {
    plain: ['{last} is skilled, and that comes first for me.', 'Skill like {last} has is hard to find.'],
    blunt: ['Skill wins. {last} has it.', '{last} has the hands. That is the whole pitch.'],
    oldSchool: ['Hands win games in April. {last} has them.'],
    warm: ['I love watching {last} with the puck. Every shift.'],
    numbers: ['Skill like {last} has shows up in the numbers sooner or later.'],
  },
  'lean:numbers': {
    plain: ['{points} in {games} for {team}. He produces, and that is enough for me.', 'The numbers on {last} do not lie: {points} in {games}.'],
    blunt: ['{points} in {games}. Production does not lie.'],
    oldSchool: ['{points} in {games} in the {league}. A man either scores or he does not.'],
    numbers: ['{points} in {games} in the {league}. That is not luck.', '{last} produces: {points} in {games} for {team}.', 'I go by what he produces. {points} in {games} says plenty.'],
    warm: ['{last} scored {points} in {games} and never made a thing of it.'],
  },
  'lean:home': {
    plain: ["I know {last}'s people, and I saw him play all year.", 'One of ours. I saw a lot of {last} at home.'],
    blunt: ['I have watched {last} since he was a boy.'],
    oldSchool: ['I know his family and his coaches back home. I have seen {last} play for years.'],
    warm: ['I have known {last} and his family a long time.'],
    numbers: ['I saw {last} in the {league} all year. I know his game.'],
  },
  'char:work+': {
    plain: ['Nobody works harder than {last} in the summer.', '{last} lives in the gym. I never saw a man want it more.'],
    blunt: ['{last} works. That is the whole story.', '{last} works harder than anyone.', 'Hard worker, {last}.'],
    oldSchool: ['First on the ice and last off, that is {last}.', '{last} is the first one in the rink and the last one out.', 'You do not see work like {last} puts in very often.'],
    warm: ['Good kid, {last}. His billets say he is first up every morning.', '{last} loves the work, and it shows.'],
    numbers: ['Everyone I ask says the same about {last}: no one trains more.', '{last} logs more hours than anyone I looked at.'],
  },
  'char:work-': {
    plain: ['{last} has the talent, but I do not love the work.', 'Talent is not enough without the work, and {last} knows it.'],
    blunt: ['{last} coasts. That worries me.', '{last} has talent and no work. That is a problem.'],
    oldSchool: ['Talent fades when a man does not work, and {last} has to want it more.', '{last} does not love the work. I have seen that end careers.'],
    warm: ['{last} has the talent, but needs someone to push him in the summer.', '{last} could be so good if the work was there.'],
    numbers: ['Count the hours: {last} puts in fewer than the rest.', '{last} logs fewer hours than anyone I looked at.'],
  },
  'char:early': {
    plain: ['{last} is further along than his age. He could jump in sooner than they think.', '{last} is ready sooner than most would guess.'],
    blunt: ['{last} is close. Ahead of the curve.', '{last} is ready sooner than the rest.', '{last} is further along than his age.'],
    oldSchool: ['Grown up early, {last}. He could be in a lineup soon.', '{last} is a man among boys already, and he is ready sooner than most.', '{last} has grown up fast. You can see it every shift.'],
    warm: ['{last} matured early and carries it well.', '{last} has grown up quickly, and I like how he carries it.'],
    numbers: ['{last} is months ahead of his age group in everything I measure.', '{last} grades ahead of his age group on most of what I measure.'],
  },
  'char:late': {
    plain: ['Give {last} time. He will come.', 'Do not judge {last} too soon.'],
    blunt: ['{last} is a few years off. Be patient.', '{last} needs time. Years, maybe.', 'Not yet, {last}. Wait for it.'],
    oldSchool: ['A slow burn, {last}. Give him until twenty-two.', '{last} is a slow burn. I have seen those turn out.', 'Some boys take a while to grow into themselves. {last} is one.'],
    warm: ['{last} is still growing into himself. Worth the wait.', '{last} is not there yet, but I think the wait is worth it.'],
    numbers: ['{last} sits behind his age curve for now. Odds favour a later jump.', '{last} grades behind his age group for now. The curve is long.'],
  },
  'char:bloom': {
    plain: ['Watch {last} in three years.', 'Something is still coming with {last}.'],
    blunt: ['{last} gets better late. Wait for it.', '{last} will be better in three years.'],
    oldSchool: ['The best of {last} is still ahead of him.', 'There is more in {last} than he shows now.'],
    warm: ['I think {last} has a big step left in him. He will surprise people.', 'I would not give up on {last}. A late step is coming.'],
    numbers: ['{last} fits the late-bloom profile. Expect a jump in two or three years.', '{last} grades like a man who jumps late.'],
  },
  'char:lead': {
    plain: ['The room listens when {last} talks.', '{last} is a captain. That counts for a lot.'],
    blunt: ['{last} leads. The others follow.', '{last} takes charge.'],
    oldSchool: ['Every team needs one like {last}, a man who takes charge.', 'The others listen to {last}. That cannot be taught.'],
    warm: ['The other kids look up to {last}, and he is good with it.', '{last} is the one the other kids follow.'],
    numbers: ['{last} has worn a letter everywhere he has played.', '{last} has been named a captain at every stop.'],
  },
  'char:trouble': {
    plain: ['I worry about {last} in a dressing room.', 'Talent is there with {last}, but the room is a question.'],
    blunt: ['{last} is trouble in the room. Be careful.', 'Be careful with {last} in a room.'],
    oldSchool: ['A man like {last} can spoil a dressing room. I have seen it.', 'I have seen a man like {last} split a team in two.'],
    warm: ['I like {last} as a player. I am less sure about the room.', '{last} has a lot of talent, and a lot of friction around him.'],
    numbers: ['Every team {last} left was quieter after. That counts.', '{last} has left every team a little quieter.'],
  },

  // ---- a skater's likes: told in the words of the finding itself
  'like:shot': {
    plain: ['{last} can really shoot it.', 'A shot like {last} has does not come around often.', '{last} has a goal scorer\'s shot.'],
    blunt: ['{last} shoots, the goalie is in trouble.'],
    oldSchool: ['Goalies will not enjoy {last}. He finds the net.', 'The shot is the first thing you see with {last}.'],
    numbers: ['{points} in {games} makes sense when you see the shot.', '{last} gets the shot on net, and that is a skill.'],
    warm: ['I love watching {last} shoot. It looks so easy.'],
  },
  'like:passer': {
    plain: ['{last} sees the pass before anyone else does.', 'The pass is the best thing about {last}.', '{last} always finds the open man.'],
    blunt: ['{last} passes. That is the pitch.'],
    oldSchool: ['Eyes in the back of his head, {last}. The pass is always there.'],
    numbers: ['{last} sets up a chance nearly every shift.', '{points} in {games} for {team}, and most of it on the pass.'],
    warm: ['I could watch {last} make a pass all day.'],
  },
  'like:hands': {
    plain: ['{last} has hands you cannot teach.', 'Few in the group handle the puck like {last}.', '{last} stickhandles his way out of trouble.'],
    blunt: ['{last} has the hands. That is the pitch.'],
    oldSchool: ['Soft hands, {last}. Good in traffic.'],
    numbers: ['{last} rarely loses the puck. The tape shows it.'],
    warm: ['{last} has the nicest touch. A joy to watch.'],
  },
  'like:netFront': {
    plain: ['{last} gets his stick on everything around the net.', 'Pucks find {last} at the net. That is hand-eye.', '{last} cashes in the dirty goals.'],
    blunt: ['{last} lives at the net. Deflections.'],
    oldSchool: ['Park {last} in front and he scores. Always has.'],
    numbers: ['{last} tips and deflects at a high rate.'],
    warm: ['{last} has wonderful hands around the net.'],
  },
  'like:poise': {
    plain: ['{last} is never in a hurry with the puck.', '{last} waits for the play to open, and it does.', 'Nothing rattles {last} with the puck.'],
    blunt: ['{last} is cool with the puck.'],
    oldSchool: ['{last} does not panic. Big game or not.'],
    numbers: ['{last} makes the right play when the lane closes.'],
    warm: ['{last} is so calm with the puck. I like that.'],
  },
  'like:smart': {
    plain: ['{last} thinks the game faster than most.', '{last} is always in the right spot.', '{last} reads the play before it happens.'],
    blunt: ['{last} is smart and steady.', '{last} has the hockey brain.'],
    oldSchool: ['{last} has the head for it. You cannot teach that.', 'Knows where the puck is going, {last}.'],
    numbers: ['{last} makes the right play more often than not.', '{points} in {games} comes from the head more than the legs.'],
    warm: ['{last} has a real feel for the game. I like him.'],
  },
  'like:compete': {
    plain: ['{last} battles on every shift.', '{last} wins the puck battles nobody else wants.', 'There is a lot of fight in {last}.'],
    blunt: ['{last} does not quit on a puck.', '{last} competes. Simple.'],
    oldSchool: ['{last} hates to lose. You can see it every shift.', 'He will go through a wall, {last}.'],
    numbers: ['{last} wins his share of 50-50 pucks, and then some.', 'Count the loose pucks {last} comes away with.'],
    warm: ['{last} gives everything, even in a lost game.'],
  },
  'like:disciplined': {
    plain: ['{last} stays out of the box.', '{last} plays hard and plays it clean.', 'Refs do not notice {last}, and that is a compliment.'],
    blunt: ['{last} keeps his stick down.'],
    oldSchool: ['Hard but fair, {last}. Rarely a penalty.'],
    numbers: ['{last} is almost never in the box for his minutes.'],
    warm: ['{last} plays hard, and always fair.'],
  },
  'like:skating': {
    plain: ['{last} can really skate.', '{last} skates better than most of the class.', '{last} is quick, and it shows every shift.'],
    blunt: ['{last} is fast. That is real.'],
    oldSchool: ['He skates like the wind. You cannot teach that, {last}.'],
    numbers: ['{last} wins the race to the puck more than he loses it.'],
    warm: ['{last} is a pleasure to watch on skates. So smooth.'],
  },
  'like:strong': {
    plain: ['{last} is strong on the puck.', '{last} wins the battles along the boards.', 'Hard to knock {last} off the puck.'],
    blunt: ['{last} is stronger than he looks.'],
    oldSchool: ['A man among boys on the puck, {last}.'],
    numbers: ['{last} rarely goes down and rarely loses the puck in a battle.'],
    warm: ['{last} is strong, and he knows how to use it.'],
  },
  'like:usesSize': {
    plain: ['tall|{last} uses his size every shift.', 'tall|{last} finishes his checks.', 'tall|Nobody enjoys playing against {last}.'],
    blunt: ['tall|{last} is big and he hits.'],
    oldSchool: ['tall|{last} hits everything and takes his time doing it.'],
    numbers: ['tall|{last} finishes every check he can reach.'],
    warm: ['tall|{last} is a big body that plays like it.'],
  },
  'like:pest': {
    plain: ['{last} gets under the other team\'s skin.', '{last} is a pest, in the best sense.', '{last} is in somebody\'s face every shift.'],
    blunt: ['{last} is annoying to play against. Good.'],
    oldSchool: ['A rat, {last}, and a good one.'],
    numbers: ['A crowd gathers around {last} most nights.'],
    warm: ['{last} loves to stir it up, then smiles about it.'],
  },
  'like:durable': {
    plain: ['{last} rarely misses a game.', '{last} plays through the bumps.', '{last} is hard to hurt.'],
    blunt: ['{last} does not get hurt.'],
    oldSchool: ['{last} takes a hit and gets right back up.'],
    numbers: ['Availability will not be a problem with {last}.'],
    warm: ['{last} takes his bumps and carries on.'],
  },
  'like:positioning': {
    plain: ['{last} is always in the right spot.', '{last} is rarely out of position in his own end.', '{last} is reliable without the puck.', 'You never worry when {last} is out there.'],
    blunt: ['{last} does not get beat.', '{last} is in the right spot. Every time.', '{last} defends. Simple.'],
    oldSchool: ['{last} knows how to play without the puck. That wins in the spring.', '{last} knows his job and does it right.', 'A man who is always in the right spot, {last}. That wins games.'],
    numbers: ['{last} is on the ice for few chances against.', 'Shots against drop when {last} is out there.', 'Few chances against with {last} on the ice.'],
    warm: ['{last} is so good in his own end. I like that.', 'I love how {last} plays without the puck.', '{last} is a pleasure to watch in his own end.'],
  },
  'like:stick': {
    plain: ['{last} breaks up plays with his stick.', '{last} strips the puck with a quick poke.', 'Plays die on the stick of {last}.'],
    blunt: ['{last} has a great stick.', '{last} takes the puck away.'],
    oldSchool: ['Stick on the ice, {last} pokes it away clean.', '{last} always has his stick in the lane.'],
    numbers: ['{last} takes the puck away more than most.', 'Takeaways pile up for {last} in his minutes.'],
    warm: ['I love the little things {last} does with his stick.', '{last} has a neat little poke check.'],
  },
  'like:blocks': {
    plain: ['{last} puts his body in front of shots.', '{last} pays the price in his own end.', '{last} blocks shots and does not flinch.'],
    blunt: ['{last} blocks shots. Simple.', '{last} gets in the lane and stays there.'],
    oldSchool: ['{last} dives in front of anything.', '{last} pays the price in front of his goalie.'],
    numbers: ['Plenty of blocks for {last} in his minutes.', '{last} is in the shooting lane again and again.'],
    warm: ['I love how {last} gets in front of a shot.', '{last} will pay the price for his goalie.'],
  },
  'like:faceoffs': {
    plain: ['C|{last} wins draws, and that matters.', 'C|{last} is strong in the dot.', 'C|{last} starts the shift with the puck.'],
    blunt: ['C|{last} wins the draw.'],
    oldSchool: ['C|A real centre, {last}. He owns the dot.'],
    numbers: ['C|{last} wins more than half his draws.'],
    warm: ['C|{last} is smart in the circle.'],
  },
  'like:motor': {
    plain: ['{last} never slows down.', '{last} has the same legs in the third period.', '{last} has a good gas tank.'],
    blunt: ['{last} never tires.'],
    oldSchool: ['{last} runs all night and never complains.'],
    numbers: ['Sixty minutes in and {last} is still at the same pace.'],
    warm: ['{last} always has more in the tank.'],
  },
  // ---- a goalie's likes
  'like:gReflex': {
    plain: ['G|{last} is quick in the crease.', 'G|{last} gets across and gets to everything.', 'G|{last} makes the save he has no business making.'],
    blunt: ['G|{last} is quick. Really quick.'],
    oldSchool: ['G|{last} stops pucks he has no business stopping.'],
    numbers: ['G|{last} stops the high-danger chances at a good rate.'],
    warm: ['G|{last} is exciting to watch in the crease.'],
  },
  'like:gPosition': {
    plain: ['G|{last} is sound in the crease.', 'G|{last} is always where the puck is going.', 'G|{last} makes the save look easy.'],
    blunt: ['G|{last} is in the right spot.'],
    oldSchool: ['G|{last} plays the position the right way.'],
    numbers: ['G|{last} gives shooters little to hit.'],
    warm: ['G|{last} is tidy and calm in the crease.'],
  },
  'like:gHands': {
    plain: ['G|{last} has good hands in the crease.', 'G|{last} catches or blocks almost everything.', 'G|{last} does not let the first shot go by.'],
    blunt: ['G|{last} has hands. Nothing gets by.'],
    oldSchool: ['G|{last} has hands like a trap.'],
    numbers: ['G|{last} rarely loses a puck off the glove or the blocker.'],
    warm: ['G|{last} has lovely hands.'],
  },
  'like:gPuck': {
    plain: ['G|{last} moves the puck out quickly.', 'G|{last} handles the puck like a third defenceman.', 'G|{last} starts the breakout from the net.'],
    blunt: ['G|{last} is good with the stick.'],
    oldSchool: ['G|{last} stops the dump-in and starts the breakout.'],
    numbers: ['G|{last} gets the puck to his defence cleanly.'],
    warm: ['G|I like how {last} plays the puck.'],
  },
  'like:gCalm': {
    plain: ['G|{last} does not rattle.', 'G|{last} shakes off a goal in seconds.', 'G|Even after a bad goal, {last} is the same goalie.'],
    blunt: ['G|{last} does not blink.'],
    oldSchool: ['G|Ice in his veins, {last}.'],
    numbers: ['G|{last} bounces back after a goal against.'],
    warm: ['G|{last} is unflappable. Nothing bothers him.'],
  },

  // ---- a skater's worries
  'worry:weakShot': {
    plain: ['{last} does not scare a goalie yet.', '{last} needs more on the shot.', 'There is not much heat on the shot of {last}.'],
    blunt: ['{last} has no shot to speak of.', 'The shot of {last} is soft.'],
    oldSchool: ['{last} will not scare a pro goalie with that shot.', 'Goalies will like facing {last}.'],
    numbers: ['Shots from {last} reach the goalie with little pace.', 'The pace of the shot is the problem with {last}.'],
    warm: ['The shot has no sting yet, {last}.', 'More power on the shot is the work ahead for {last}.'],
  },
  'worry:noFinish': {
    plain: ['{last} does not finish his chances.', '{last} shoots it into the goalie.', 'The finish is missing with {last}.'],
    blunt: ['{last} cannot finish.', '{last} gets the chances and wastes them.'],
    oldSchool: ['{last} gets the looks and the puck stays out.', 'Hands go cold in front of the net, {last}.'],
    numbers: ['Too few of the good chances go in for {last}.', 'Chances in, goals out, the ratio is poor for {last}.'],
    warm: ['Great looks, {last}, and the puck just will not go in.', '{last} gets the looks. The goals have not come.'],
  },
  'worry:wildSlap': {
    plain: ['The slapshot of {last} sprays all over.', '{last} winds up and misses the net.', 'The one-timer of {last} is not on target.'],
    blunt: ['{last} cannot hit the net with a slapper.', 'The slapper of {last} is a wild one.'],
    oldSchool: ['Long wind-up, nothing to show for it, {last}.', 'The slapper of {last} is loud and loose.'],
    numbers: ['{last} misses the net often on the one-timer.', 'Too many slappers from {last} miss the net.'],
    warm: ['The slapper of {last} is not on target yet.', '{last} has a loud slapper and not much aim yet.'],
  },
  'worry:turnovers': {
    plain: ['{last} gives the puck away too much.', '{last} turns the puck over when it matters.', '{last} forces plays that are not there.'],
    blunt: ['{last} gives it away. Too often.'],
    oldSchool: ['{last} is careless with the puck.', 'Pro forecheckers will eat {last} alive with the puck like that.'],
    numbers: ['{last} loses the puck too often when pressed.', 'Too many giveaways for his minutes, {last}.'],
    warm: ['The puck gets away from {last} too often.', '{last} gives the puck away more than he should.'],
  },
  'worry:noPass': {
    plain: ['{last} does not complete enough passes.', 'The passing is the worry with {last}.', 'Hard to receive a pass from {last}.'],
    blunt: ['{last} cannot pass.'],
    oldSchool: ['{last} hits the other team\'s stick as often as his own.'],
    numbers: ['{last} completes too few passes under pressure.', 'The pass is off the tape too often with {last}.'],
    warm: ['{last} is still learning to find the open man.', 'Passing is not his strength yet, {last}.'],
  },
  'worry:offAwareness': {
    plain: ['{last} does not see the play develop.', '{last} misses the open man.', 'The offensive instincts are a question with {last}.'],
    blunt: ['{last} does not see the ice.'],
    oldSchool: ['{last} plays with his head down and misses the play.'],
    numbers: ['{last} misses the open man too often.', '{points} in {games} comes from instinct, not vision.'],
    warm: ['{last} is still learning where to be in the offensive zone.', 'The game is not slowing down for {last} yet.'],
  },
  'worry:noTips': {
    plain: ['{last} cannot get a stick on pucks around the net.', '{last} misses the deflection.', 'The hand-eye is not there with {last}.'],
    blunt: ['{last} cannot tip a puck.'],
    oldSchool: ['{last} is lost around the crease. No touch.', 'Nothing around the net for {last}. Hands are not there.'],
    numbers: ['{last} misses the tip more than he gets it.', 'Few deflections for a man who stands at the net, {last}.'],
    warm: ['{last} is still finding his hands around the net.'],
  },
  'worry:oneTrick': {
    plain: ['{last} cannot beat a man one on one.', '{last} is predictable with the puck.', '{last} has no moves to get around anyone.'],
    blunt: ['{last} has no moves.'],
    oldSchool: ['{last} plays it straight, so they play him straight.'],
    numbers: ['{last} loses most of his one-on-one battles with the puck.', 'Rarely gets by a defender, {last}.'],
    warm: ['{last} is not creative enough with the puck yet.', 'The moves are not there yet with {last}.'],
  },
  'worry:nervous': {
    plain: ['{last} gets nervous with the puck.', '{last} hurries the play when a man closes.', '{last} gets tight in the big moments.'],
    blunt: ['{last} panics with the puck.'],
    oldSchool: ['{last} cannot wait to get rid of the puck.'],
    numbers: ['{last} makes mistakes when a man closes on him.', 'Pressure makes {last} turn it over.'],
    warm: ['{last} is still learning to stay calm out there.', 'The game moves fast for {last} under pressure.'],
  },
  'worry:needsPush': {
    plain: ['{last} gives up on plays.', '{last} fades out of the battles.', 'The compete level comes and goes with {last}.'],
    blunt: ['{last} needs a push.'],
    oldSchool: ['{last} has to be told to compete.', 'You wonder how much {last} wants it in the corners.'],
    numbers: ['{last} disappears for stretches of games.', 'Too many shifts where {last} is not in the play.'],
    warm: ['{last} needs to play harder, and he can.', 'A nudge and {last} would battle more.'],
  },
  'worry:dull': {
    plain: ['{last} is slow to read the play.', '{last} thinks the game a step behind.', 'The hockey sense is the question with {last}.'],
    blunt: ['{last} is not smart with the puck.'],
    oldSchool: ['{last} plays on instinct, with no plan.'],
    numbers: ['{last} makes the wrong read a little too often.', 'The wrong read costs {last} chances every night.'],
    warm: ['The game comes fast for {last} right now.', 'Reading the play is the work ahead for {last}.'],
  },
  'worry:badPenalties': {
    plain: ['{last} takes bad penalties.', '{last} hooks and holds when he is beaten.', 'Too many trips to the box for {last}.'],
    blunt: ['{last} sits in the box too much.'],
    oldSchool: ['{last} plays hot and pays for it in the box.', '{last} takes the second shot, the one the ref sees.'],
    numbers: ['Too many penalties for his minutes, {last}.', '{last} gives the other team too many power plays.'],
    warm: ['{last} pushes it a little too far and pays for it.'],
  },
  'worry:skating': {
    plain: ['{last} needs to skate better.', '{last} is a step slow for me.', 'The skating is the question with {last}.'],
    blunt: ['{last} is not a good enough skater.', 'The feet are the problem with {last}.'],
    oldSchool: ['The pro game is faster. {last} will get caught.', '{last} gets caught flat-footed against quick men.'],
    numbers: ['{last} loses races to the puck more than he wins them.', 'Quick forwards get a step on {last}.'],
    warm: ['{last} is still a step slow on his skates.', 'The feet are not quick enough yet, {last}.'],
  },
  'worry:weak': {
    plain: ['{last} gets pushed around.', '{last} loses battles along the boards.', 'I worry about {last} against pro men.'],
    blunt: ['{last} is too soft on the puck.'],
    oldSchool: ['{last} will get knocked off the puck by grown men.'],
    numbers: ['{last} loses most of the puck battles I counted.', 'Stronger men win the puck from {last} most nights.'],
    warm: ['{last} will get stronger, and he needs to.', 'A few summers in the gym and {last} will win more battles.'],
  },
  'worry:softForSize': {
    plain: ['tall|{last} does not play to his size.', 'tall|{last} has the body, not the edge.', 'tall|{last} avoids contact for a man his size.'],
    blunt: ['tall|{last} is big and soft.'],
    oldSchool: ['tall|{last} wants no part of the corners.'],
    numbers: ['tall|{last} should be hitting more, and he is not.', 'tall|Few hits for a man of {height}, {last}.'],
    warm: ['tall|{last} has the body and not yet the edge.'],
  },
  'worry:shyContact': {
    plain: ['{last} avoids contact.', '{last} plays on the outside.', '{last} shies away from the corners.'],
    blunt: ['{last} stays out of the corners.'],
    oldSchool: ['Hits? Not {last}.'],
    numbers: ['{last} rarely finishes a check.', 'Few hits and few battles won for {last}.'],
    warm: ['{last} steers clear of the rough stuff.', '{last} plays on the outside, away from the corners.'],
  },
  'worry:fragile': {
    plain: ['{last} gets banged up too often.', '{last} misses too much time.', 'The body has let {last} down before.'],
    blunt: ['{last} is hurt too often.'],
    oldSchool: ['{last} cannot stay in the lineup.'],
    numbers: ['Games missed add up for {last}.', 'Injuries cost {last} a lot of games.'],
    warm: ['{last} has been unlucky with the bumps and bruises.'],
  },
  'worry:foldsUp': {
    plain: ['{last} goes down easy.', '{last} wilts when the game turns physical.', '{last} does not like it when it gets rough.'],
    blunt: ['{last} gets knocked down and stays there.'],
    oldSchool: ['{last} goes soft when the playoffs get tough.'],
    numbers: ['{last} comes off the puck when a man leans on him.', 'Contact takes {last} out of the play.'],
    warm: ['{last} needs to toughen up, and I think he will.'],
  },
  'worry:caughtOut': {
    plain: ['{last} gets caught out too often.', '{last} chases the puck and loses his man.', '{last} is not reliable in his own end.'],
    blunt: ['{last} is out of position again.'],
    oldSchool: ['{last} hangs around the puck and leaves his man.', 'A man who cannot play without the puck does not stay in the lineup. That is {last}.'],
    numbers: ['{last} is caught up the ice on too many goals against.', '{last} is on the ice for too many chances against.'],
    warm: ['{last} ends up in the wrong spot more often than not.', '{last} is not in the right spot often enough yet.'],
  },
  'worry:blocks': {
    plain: ['{last} does not block shots.', '{last} gets out of the lane.', '{last} ducks out of the way of a shot.'],
    blunt: ['{last} will not block a shot.', '{last} wants no part of the lane.'],
    oldSchool: ['{last} will not step in front of a slapshot.', '{last} does not pay the price in front of his goalie.'],
    numbers: ['Few blocks for a man of his minutes, {last}.', '{last} blocks almost nothing.'],
    warm: ['Blocking shots is not his strength yet, {last}.', 'Getting in front of the shot is the work ahead for {last}.'],
  },
  'worry:poorStick': {
    plain: ['The stick of {last} does not break up plays.', 'Passes go right through the stick of {last}.', 'The stick is no help in his own end, {last}.'],
    blunt: ['The stick of {last} does nothing.', '{last} cannot take the puck away.'],
    oldSchool: ['Stick on the ice? Not {last}.', 'Plays go right by the stick of {last}.'],
    numbers: ['Few takeaways from {last}.', '{last} rarely takes the puck away.'],
    warm: ['His stick is not much help yet, {last}.', 'The stick is not his strength yet, {last}.'],
  },
  'worry:drawsLost': {
    plain: ['C|{last} loses too many faceoffs.', 'C|{last} starts shifts without the puck.', 'C|{last} gets beaten in the dot.'],
    blunt: ['C|{last} cannot win a draw.'],
    oldSchool: ['C|A centre who loses the draw, {last}.'],
    numbers: ['C|{last} wins well under half his draws.', 'C|The draw is a problem for {last}.'],
    warm: ['C|{last} is still learning the dot.', 'C|Faceoffs are not his strength yet, {last}.'],
  },
  'worry:fades': {
    plain: ['{last} fades late in games.', '{last} runs out of gas.', 'The legs go in the third period with {last}.'],
    blunt: ['{last} tires.'],
    oldSchool: ['{last} cannot go sixty minutes yet.'],
    numbers: ['{last} loses a step in the third period.', 'Shifts get shorter as the night goes on for {last}.'],
    warm: ['{last} needs to build his legs for the long season.', 'Conditioning is the work ahead for {last}.'],
  },
  // ---- a goalie's worries
  'worry:gReflex': {
    plain: ['G|{last} is slow to react.', 'G|{last} gets beaten on the quick shot.', 'G|{last} is slow side to side.'],
    blunt: ['G|{last} is too slow.'],
    oldSchool: ['G|{last} sees it late and gets there later.'],
    numbers: ['G|{last} gives up too many high-danger chances.', 'G|Cross-ice goals against are a trend with {last}.'],
    warm: ['G|{last} is still raw in the crease.', 'G|The reactions are not there yet with {last}.'],
  },
  'worry:gPosition': {
    plain: ['G|{last} plays too deep in his net.', 'G|{last} leaves rebounds in play.', 'G|{last} is out of position too often.'],
    blunt: ['G|{last} has bad angles and loose rebounds.'],
    oldSchool: ['G|{last} gives them a second look every time.'],
    numbers: ['G|Second-chance goals against pile up for {last}.', 'G|{last} leaves the net open on shots he should stop.'],
    warm: ['G|{last} is still learning his angles.', 'G|{last} needs to tidy up the rebounds.'],
  },
  'worry:gHands': {
    plain: ['G|{last} has a weak side with his hands.', 'G|Pucks pop out of the glove with {last}.', 'G|{last} is beaten on the blocker side.'],
    blunt: ['G|{last} has soft hands.'],
    oldSchool: ['G|Shooters go to one side on {last}.'],
    numbers: ['G|Goals against run high on one side for {last}.', 'G|{last} drops what he should hold.'],
    warm: ['G|The hands are not there yet with {last}.', 'G|{last} has a soft spot with the glove or the blocker.'],
  },
  'worry:gPuck': {
    plain: ['G|{last} is poor with the puck.', 'G|{last} gives it away when he plays it.', 'G|Dump-ins cause {last} trouble.'],
    blunt: ['G|Leave the puck alone, {last}.'],
    oldSchool: ['G|{last} stops the puck and plays nothing.'],
    numbers: ['G|{last} turns it over when he tries to play it.'],
    warm: ['G|{last} is still learning to play the puck.', 'G|Playing the puck is not his strength yet, {last}.'],
  },
  'worry:gRattled': {
    plain: ['G|{last} loses his composure after a goal against.', 'G|{last} does not recover from the soft one.', 'G|Goals against come in bunches for {last}.'],
    blunt: ['G|One bad goal, bad night for {last}.'],
    oldSchool: ['G|{last} wears every goal on his face.'],
    numbers: ['G|The second goal follows the first too often with {last}.', 'G|A goal against turns into two with {last}.'],
    warm: ['G|{last} is sensitive and needs a short memory.', 'G|{last} gets down on himself after a goal.'],
  },

  gem: {
    plain: ['{last} is one the board is sleeping on.', 'I have {last} well ahead of his slot.', 'Nobody is talking about {last}, and they should be.', 'The board will miss on {last}.'],
    blunt: ['{last} is a steal if he lasts.', 'Nobody wants {last}. I do.', '{last} is going to be cheap.'],
    oldSchool: ['Guys like {last} turn out to be the pick of the draft.', 'Every draft has one like {last} that slips. I would be there when he does.'],
    numbers: ['The board has {last} too low by my count.', 'The gap on {last} is the biggest in the class.'],
    warm: ['Quietly, I think {last} is the best of the lot.', 'I want {last} on my team, and not many people do.'],
  },
  comp: {
    plain: ['{last} reminds me of {comp}.', '{comp} is the closest I can get to {last}.', 'Think {comp} when you watch {last}.', '{last} is a lot like {comp} at that age.', 'If you want a picture of {last}, it is {comp}.', '{last} has a lot of {comp} in him.', '{last} plays a lot like {comp}.', 'The best comparison for {last} is {comp}.'],
    blunt: ['Think {comp}. That is {last}.', '{last} is {comp}, more or less.', '{comp}. That is who {last} is.', 'Same player as {comp}, {last}.', 'Picture {comp}. Now you have {last}.', '{last} looks like {comp}.', '{last} is close to {comp}.', 'It is {comp}. No doubt.'],
    oldSchool: ['I watched {comp} at that age. {last} is close.', '{last} plays like {comp} did.', 'I have seen this player before. His name was {comp}.', '{comp} played it the same way {last} does.', 'The old hands will say {comp} when they see {last}.', '{last} is {comp} with a new name.', 'I saw {comp} at that age too. {last} is the same sort.', 'Take {comp} and add a few years. That is {last}.'],
    numbers: ['{last} and {comp} grade close on size and level.', 'On size and level, {comp} is the nearest match for {last}.', 'Measure {last} and {comp} the same way and you get the same man.', '{comp} grades the closest to {last} in my file.', 'My nearest match for {last} is {comp}, size and level.', 'The numbers put {last} next to {comp}.', 'Size, level, style: {comp} is the match for {last}.', 'My model says {comp} when it reads {last}.'],
    warm: ['There is something of {comp} in {last}. I like that.', '{last} reminds me of {comp}, and I loved watching {comp}.', 'I smile when I see {last}. He has some of {comp} in him.', 'A little bit of {comp} in {last}, and that is a good thing.', 'Every time {last} makes a play I think of {comp}.', '{last} is a {comp} type, and I like that type.', '{comp} was a joy to watch. So is {last}.', 'You can see a bit of {comp} in {last}.'],
  },
};

/** The occasion each like or worry key is told in (several keys share one only where its words are true of every one of them). A fact, a character finding and `sticksUp` have none. */
export const OCCASION_OF: Record<string, string> = {
  quickRelease: 'like:shot', heavyShot: 'like:shot', passer: 'like:passer', hands: 'like:hands', netFront: 'like:netFront', poise: 'like:poise', smart: 'like:smart', compete: 'like:compete',
  disciplined: 'like:disciplined', speed: 'like:skating', firstStep: 'like:skating', bigAndMoves: 'like:skating', strong: 'like:strong', usesSize: 'like:usesSize', pest: 'like:pest',
  durable: 'like:durable', bodyOnLine: 'like:blocks', stick: 'like:stick', positioning: 'like:positioning', faceoffs: 'like:faceoffs', motor: 'like:motor',
  gQuick: 'like:gReflex', gLateral: 'like:gReflex', gSquare: 'like:gPosition', gRebounds: 'like:gPosition', gGlove: 'like:gHands', gBlocker: 'like:gHands', gPlaysPuck: 'like:gPuck', gCalm: 'like:gCalm',
  weakShot: 'worry:weakShot', noFinish: 'worry:noFinish', wildSlap: 'worry:wildSlap', turnovers: 'worry:turnovers', noPass: 'worry:noPass', offAwareness: 'worry:offAwareness', noTips: 'worry:noTips',
  oneTrick: 'worry:oneTrick', nervous: 'worry:nervous', needsPush: 'worry:needsPush', dull: 'worry:dull', badPenalties: 'worry:badPenalties', slowFeet: 'worry:skating', noTopGear: 'worry:skating',
  unsteady: 'worry:skating', weak: 'worry:weak', softForSize: 'worry:softForSize', shyContact: 'worry:shyContact', fragile: 'worry:fragile', foldsUp: 'worry:foldsUp', caughtOut: 'worry:caughtOut',
  noBlocks: 'worry:blocks', poorStick: 'worry:poorStick', drawsLost: 'worry:drawsLost', fades: 'worry:fades',
  gSlowReact: 'worry:gReflex', gSlides: 'worry:gReflex', gOutOfPos: 'worry:gPosition', gSpills: 'worry:gPosition', gSoftGlove: 'worry:gHands', gWeakBlocker: 'worry:gHands', gNoPuck: 'worry:gPuck', gRattled: 'worry:gRattled',
};

/** The occasion of a strong character finding's word. */
export const CHAR_OCCASION: Record<string, string> = { 'work+': 'char:work+', 'work-': 'char:work-', lazy: 'char:work-', early: 'char:early', late: 'char:late', bloom: 'char:bloom', lead: 'char:lead', trouble: 'char:trouble' };

/** The subject of a fact: a report shows one fact of each subject, and two of different subjects together. */
export const SUBJECT: Record<string, string> = { big: 'size', small: 'size', thin: 'size', young: 'age', old: 'age', strongLeague: 'league', weakLeague: 'league', producer: 'numbers', light: 'numbers' };

/**
 * Findings that cannot sit in one report (a like and a worry that read opposite, a body fact against a body like, a character word against a like): when both are found the weaker is dropped
 * (`findingsOf`). `dog` (Dog on a bone), `work+` (Driven), and the likes `compete` (competes) and `motor` (never tires) against `work-` / `lazy` (Casual, Lazy) are the character ones; every key is a finding's key.
 */
export const CLASH: readonly (readonly [string, string])[] = [
  ['strong', 'thin'], ['big', 'thin'], ['old', 'late'], ['old', 'bloom'], ['old', 'young'], ['selfFirst', 'humble'], ['pest', 'disciplined'], ['lovedInRoom', 'trouble'], ['sticksUp', 'trouble'],
  ['notTeam', 'room'], ['notTeam', 'lovedInRoom'], ['notTeam', 'sticksUp'], ['hotHead', 'keel'], ['hotHead', 'disciplined'], ['dog', 'lazy'], ['dog', 'work-'], ['dog', 'needsPush'], ['work+', 'lazy'], ['work+', 'work-'],
  ['compete', 'lazy'], ['compete', 'work-'], ['motor', 'lazy'], ['motor', 'work-'], ['early', 'late'], ['loyal', 'disloyal'], ['ego', 'humble'], ['room', 'trouble'], ['heart', 'keel'], ['quiet', 'vocal'],
];
