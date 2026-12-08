/**
 * The words of a report: plain hockey language, short phrases (under 70 characters), no real names. `LINES` holds the wordings of every finding key (a trait or a like reads
 * the positive key, a worry its own): at least five a key, a line fixed by the scout, the prospect and the key, so a player's report does not change wording between visits.
 * A wording may carry tags (`tags|text`): a voice (`plain`, `blunt`, `oldSchool`, `numbers`, `warm`: a scout of that voice uses the wordings of his voice for a key when it has any, the
 * untagged ones otherwise) and conditions on the man's visible facts (`tall`: 74 in or more, `short`: 71 in or less, `F` forward, `D` defenceman, `C` centre, `W` winger, `G` goalie, `S` skater):
 * a wording that names a body, a position or a role is only said of a man it is true of. `TEMPLATES` hold a scout's own word, by occasion and voice.
 */
import type { Leaning } from './types';
import { hashString } from './util';

export type Voice = 'plain' | 'blunt' | 'oldSchool' | 'numbers' | 'warm';
export const VOICES: readonly Voice[] = ['plain', 'blunt', 'oldSchool', 'numbers', 'warm'];
export type Cond = 'tall' | 'short' | 'F' | 'D' | 'C' | 'W' | 'G' | 'S';
export type Body = { height: number; position: string };
export type Wording = { text: string; voice?: Voice; need: Cond[] };

/** Whether a man of this body satisfies every condition. */
export function fits(need: readonly Cond[], body: Body): boolean {
  const pos = body.position;
  return need.every((c) => {
    switch (c) {
      case 'tall': return body.height >= 74;
      case 'short': return body.height <= 71;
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
  '+shot': ['Heavy, accurate shot', 'Quick release, finds the corners', 'F|Scores from the slot and off the rush', 'Shot is a real weapon', 'blunt|Shoots it hard and hits the net', 'oldSchool|Goalies hate seeing him with the puck', 'warm|Has a real nose for the net', 'numbers|Gets pucks on net and they go in'],
  '-shot': ['Shot lacks power', 'Does not finish his chances', 'Release needs work', 'Accuracy comes and goes'],
  '+hands': ['Soft hands, sees the ice', 'Makes plays through traffic', 'Slick with the puck', 'Passes cleanly under pressure', 'blunt|Skilled with the puck, sees everything', 'oldSchool|Hands like silk, never rushed', 'warm|Creative, a joy to watch with the puck', 'numbers|Completes the pass, keeps the puck'],
  '-hands': ['Hands are average', 'Struggles to make plays at pace', 'Turns the puck over in tight', 'Vision is limited'],
  '+skating': ['Skates well, quick first step', 'Strong edges, hard to catch', 'Real speed through the neutral zone', 'Mobile and balanced on his skates', 'blunt|Skating is the best part of his game', 'oldSchool|Skates like he was born on it', 'warm|Floats across the ice, so smooth', 'numbers|Gets there first, shift after shift'],
  '-skating': ['Stride needs work', 'A step slow', 'Slow to turn and get going', 'Heavy feet, loses races'],
  '+physical': ['Strong on the puck, wins battles', 'Plays a hard, heavy game', 'Hard to move off the puck', 'tall|Throws his weight around', 'blunt|Hard to play against, and he knows it', 'oldSchool|Plays the game the hard way', 'warm|Tough as nails and a good teammate', 'numbers|Wins the battles that decide a game'],
  '-physical': ['Gets pushed around', 'Needs to get stronger', 'Light along the boards', 'Avoids contact'],
  '+defence': ['Reads the play well without the puck', 'Good stick, breaks up plays', 'Blocks shots and closes lanes', 'Responsible in his own zone', 'blunt|Defends well and keeps it simple', 'oldSchool|Does the dirty work in his own end', 'warm|A coach will love him, always in the right spot', 'numbers|Shuts down chances before they start'],
  '-defence': ['Loose in his own end', 'Gives up chances away from the puck', 'Defending needs a lot of work', 'Poor stick in coverage'],
  '+mind': ['Smart player who competes hard', 'High hockey sense', 'Calm under pressure', 'Plays with an edge, never quits', 'blunt|Smart, tough, never quits', 'oldSchool|Thinks the game and fights for every inch', 'warm|Bright kid who plays with his heart', 'numbers|Makes the right play and keeps fighting'],
  '-mind': ['Hockey sense is a question', 'Takes bad penalties', 'Presses and forces plays', 'Compete level comes and goes'],
  '+reflex': ['Quick in the crease, makes the big save', 'Fast side to side', 'Reflexes are a real strength', 'Tracks and reacts to every shot', 'blunt|Quick. Gets across and gets to everything', 'oldSchool|Stops pucks he has no business stopping', 'warm|Exciting to watch, springs across the crease', 'numbers|Stays with the play side to side, rarely beaten clean'],
  '-reflex': ['Slow to recover after a save', 'Beaten on quick plays', 'Lateral movement is a concern', 'Reflexes are average'],
  '+position': ['Square to the shooter, sound angles', 'Controls his rebounds', 'Positioning is a strength', 'Rarely out of position', 'blunt|Always in the right spot, rebounds are dead', 'oldSchool|Plays the angles like a veteran', 'warm|Tidy and calm in the crease', 'numbers|Gives shooters little to hit, controls the second chance'],
  '-position': ['Leaves rebounds in play', 'Out of position too often', 'Positioning needs polish', 'Gives up second chances'],
  '+glove': ['Strong glove, sticks to pucks', 'Blocker side is sharp', 'Good hands, tracks the puck in', 'Catches almost everything', 'blunt|Soft hands in the crease, nothing gets by', 'oldSchool|Hands like a trap, glove and blocker both', 'warm|Great hands, loves to snatch one out of the air', 'numbers|Holds on to the puck on both sides'],
  '-glove': ['Glove hand is a weakness', 'Fights the puck at times', 'Soft on the blocker side', 'Hands lack polish'],
  '+poise': ['Calm in the big moments', 'Plays the puck well', 'Never rattled', 'Plays the puck like a third defenceman', 'blunt|Does not rattle, handles the puck', 'oldSchool|Cool head, quiet in the crease', 'warm|Unflappable kid, a calming presence', 'numbers|Stays level after a goal, moves the puck cleanly'],
  '-poise': ['Rattled after a bad goal', 'Rarely plays the puck', 'Poise comes and goes', 'Lets in the soft one'],

  // ---- the facts
  big: ['tall|Big frame, grown into it', 'tall|Size to play in the NHL', 'tall|Long and strong for his age', 'tall|Imposing size', 'blunt|Big. Plain and simple', 'oldSchool|Has the frame to take punishment', 'warm|Grew into a strong young man, and still growing', 'numbers|Among the tallest in the class'],
  small: ['short|Undersized', 'short|Small for the pro game', 'Size is a worry', 'short|Light and short for his role', 'blunt short|Too small for the NHL', 'oldSchool|Bigger men will test him every night', 'warm|Plays bigger than the number on his height', 'numbers|Gives up size to most of the men he faces'],
  thin: ['Needs to add weight', 'Frame is thin', 'Has to fill out', 'Not much weight on his frame', 'blunt|Too thin for the pro game', 'oldSchool|Needs a few years of meals and weights', 'warm|Will fill out, he is still a boy', 'numbers|Lighter than most of the men he faces'],
  young: ['Young for the class', 'Born late, still growing', 'Has time to develop', 'Younger than most of the class', 'blunt|Still a kid, with years of growth to come', 'oldSchool|Birthday late in the year, plenty of runway', 'warm|Still growing into himself, a long road ahead', 'numbers|Months younger than most of the class'],
  old: ['Older than most of the class', 'Little room left to grow', 'Already an older prospect', 'Late to the draft', 'blunt|Older, what you see is what you get', 'oldSchool|Years older than the kids around him', 'warm|Mature, but there is not much left to add', 'numbers|Months older than most of the class'],
  strongLeague: ['Plays against strong competition', 'Tested in a top league', 'Produces against older players', 'Strong league, big minutes', 'blunt|Plays against men and stands out', 'oldSchool|Tough league, and he holds his own', 'warm|Thriving in a hard league', 'numbers|Plays well in a league that does not hand out points'],
  weakLeague: ['Weak league, hard to read', 'Plays in a lower league', 'Numbers come against weaker teams', 'League is a question', 'blunt|Weak league, so be careful', 'oldSchool|Beating up on kids, wait to see him against better', 'warm|Needs a stronger test to know where he is', 'numbers|Production is against weak teams, discount it'],
  producer: ['Numbers back up the eye test', 'The stats are there', 'Puts up strong numbers', 'S|Produces night after night', 'G|Stops more than his share', 'blunt S|He produces', 'blunt G|Stops pucks, and the numbers say so', 'oldSchool|Finds a way to get it done', 'warm|Putting up numbers and having fun doing it', "numbers|Well above his league's norm this season"],
  light: ['Numbers are light', 'The stats are modest', 'Not much to show on paper', 'S|Production has been hard to come by', 'G|Save percentage is modest', 'blunt S|Not producing', 'blunt G|Lets in too many', 'oldSchool S|Not enough on the scoresheet', 'oldSchool G|Gives up goals he should stop', 'warm|Numbers have not caught up with his game yet', "numbers|Under his league's norm this season"],

  // ---- likes
  quickRelease: ['Gets the puck off before the goalie sets', 'Sneaky release, goalies lose it', 'Release is a blink and it is gone', 'Picks his spot with a quick snap', 'blunt|Quickest release in the group', 'oldSchool|Snaps it off with no windup', 'warm|Lovely release, you hardly see it coming', 'numbers|Gets it on target on the first look, shift after shift'],
  heavyShot: ['Hard shot, the puck arrives in a hurry', 'Shot has real weight behind it', 'Rips it from distance', 'Goalies hear it before they see it', 'blunt|Shoots it through people', 'oldSchool|Shot that stings through the pads', 'warm|You hear his shot from the stands', 'numbers|Velocity on every shot, wrist or slap'],
  passer: ['Sees the pass before it is there', 'Puts the puck on the tape', 'Threads it through the seam', 'Always has the next play in his head', 'blunt|Best passer in the group', 'oldSchool|Finds the open man with eyes in the back of his head', 'warm|Makes everyone on his line better', 'numbers|Sets up a chance nearly every shift'],
  hands: ['Hands in tight, beats men one on one', 'Dangles out of trouble', 'Slippery with the puck', 'Pulls the puck through a stick and a skate', 'blunt|Stickhandles through anyone', 'oldSchool|Never loses the puck in a scrum', 'warm|Fun to watch with the puck', 'numbers|Rarely loses the puck, wins most one-on-ones'],
  poise: ['Never in a hurry with the puck', 'Waits for the play to open', 'Holds it a beat longer and makes the play', 'Poised, patient, and confident with the puck', 'blunt|Cool as anything', 'oldSchool|Does not panic, big game or not', 'warm|Calm kid, nothing rattles him', 'numbers|Makes the right play when the lane closes'],
  smart: ['Thinks the game a step ahead', 'Always in the right spot', 'Good hockey brain', 'Reads the ice before the play happens', 'blunt|Smart, simple as that', 'oldSchool|Knows where the puck is going', 'warm|Reads the game like a coach on the ice', 'numbers|Makes the right read most nights'],
  speed: ['Real jets, gets behind the defence', 'F|Flies up the wing', 'Top speed to burn', 'Wears men out chasing him', 'blunt|Fast. Faster than anyone here', 'oldSchool|Can really skate, the other team cannot catch him', 'warm|Pure joy watching him skate', 'numbers|Wins the race to the puck almost every time'],
  firstStep: ['Explosive first three steps', 'Quick feet, turns on a dime', 'Quick off the mark and shifty on his edges', 'Gets to the puck before anyone sets', 'blunt|Gets going in a blink', 'oldSchool|Lightning out of the corner', 'warm|Light on his feet and fun to watch', 'numbers|Wins the first three strides, again and again'],
  strong: ['Strong on his skates, hard to knock down', 'Wins the board battles with leverage', 'Built solid, and he knows how to use it', 'Bounces off checks and keeps going', 'blunt|Stronger than he looks', 'oldSchool|A man among boys on the puck', 'warm|Solid kid, strong in the legs and the core', 'numbers|Rarely goes down, rarely moved off the puck'],
  bigAndMoves: ['Skates well for his size', 'Big man who can really move', 'Long strides cover the ice in a hurry', 'Size and feet together, a rare mix', 'blunt|Big, and he skates', 'oldSchool|Size and feet, you cannot teach either', 'warm|Gentle giant on skates, moves beautifully', 'numbers|Keeps up with the fast ones despite his reach'],
  usesSize: ['Uses his size, finishes his checks', 'Makes the other team pay for coming near him', 'Wins the corner with size and a stick', 'Plays big every shift', 'blunt|Big and he hits', 'oldSchool|Hits everything and takes his time doing it', 'warm|Big body that plays like it, nice kid off the ice', 'numbers|Finishes every check he can reach'],
  bodyOnLine: ['Puts his body on the line', 'Eats pucks for his goalie', 'Gets in the lane and stays there', 'Hurts and keeps going', 'blunt|Blocks shots and does not flinch', 'oldSchool|Dives in front of anything', 'warm|Does whatever it takes to help his team', 'numbers|In the lane again and again'],
  compete: ['Drags his team into the fight', 'Wins the puck battles nobody else wants', 'Battles on every shift', 'Fights for every inch of ice', 'blunt|Never stops competing', 'oldSchool|Hates losing more than he likes winning', 'warm|Gives everything, even in a lost game', 'numbers|Wins his share of 50-50 pucks, and then some'],
  motor: ['Motor does not stop', 'Looks fresh in the third period', 'Good gas tank', 'Same legs at the end as at the start', 'blunt|Never tires', 'oldSchool|Runs all night and never complains', 'warm|Always has more in the tank', 'numbers|Sixty minutes in and still the same pace'],
  disciplined: ['Stays out of the box', 'Clean player, no silly penalties', 'Plays the whistle right', 'Hard but fair, refs know him', 'blunt|Keeps his stick down', 'oldSchool|Plays hard and plays it clean', 'warm|Plays hard but fair, a coach\'s favourite', 'numbers|Almost never in the box for his minutes'],
  pest: ["Gets under opponents' skin", 'A rat, and proud of it', 'Chippy, makes the other team lose focus', 'Gets in the way and in their heads', 'blunt|Annoying to play against, in a good way', 'oldSchool|Pest in the best sense, always in someone\'s face', 'warm|Loves to stir it up, then smiles about it', 'numbers|A crowd gathers and a penalty follows, most nights'],
  stick: ['Active stick, breaks up plays', 'Strips the puck with a quick poke', 'Takes away time and space with his stick', 'Stick is always in the lane', 'blunt|Great stick', 'oldSchool|Stick on the ice, pokes it away clean', 'warm|Neat little poke checks, clean as can be', 'numbers|Takes the puck away more than most'],
  positioning: ['Always between his man and the net', 'Defends smart, rarely caught', 'Reads the rush early and closes the gap', 'Reliable in his own end', 'blunt|Does not get beat', 'oldSchool|Knows his job and does it right', 'warm|Dependable, you never worry when he is out', 'numbers|Rarely out of position in his own end'],
  faceoffs: ['C|Wins draws, gives his team the puck', 'C|Strong on faceoffs', 'C|Good in the dot', 'C|Cleans up the draw with his stick and body', 'C blunt|Wins the draw', 'C oldSchool|Real centre, owns the dot', 'C warm|Smart in the circle, a pleasure to line up against', 'C numbers|Wins more than half his draws'],
  netFront: ['Good hands around the net, tips and rebounds', 'Finds the loose puck in the crease', 'Eyes and hands in sync at the net', 'Gets a stick on shots from the point', 'blunt|Deflections. He gets them', 'oldSchool|Parks in front and cashes in', 'warm|Great hand-eye, tips pucks you cannot see', 'numbers|Tips and deflects at a high rate'],
  durable: ['Built to last, plays through bumps', 'Rarely hurt', 'Sturdy, takes a hit and bounces back up', 'Durable body', 'blunt|Does not get hurt', 'oldSchool|Plays through the bumps, never misses a game', 'warm|Sturdy as a post', 'numbers|Availability will not be his problem'],
  sticksUp: ['Sticks up for teammates', "Has his teammates' backs", 'Teammates know he is coming to help', 'Answers the bell for his line', 'blunt|Touch his linemate and you answer to him', 'oldSchool|First one in when a teammate is in trouble', 'warm|Looks after the others, big heart', 'numbers|Steps in every time a teammate is hit'],
  lovedInRoom: ['The room loves him', 'Teammates gravitate to him', 'Glue in the dressing room', 'Everyone wants him on their team', 'blunt|Everybody likes him. Everybody', 'oldSchool|Glue guy, good in the room', 'warm|Great teammate, always laughing with the group', 'numbers|Every team he has played on says the same thing'],

  // ---- worries
  softForSize: ['tall|Does not use his size', 'tall|Plays smaller than his frame', 'tall|Avoids contact for a man his size', 'tall|Has the body, not the edge', 'tall blunt|Big and soft', 'tall oldSchool|Wants no part of the corners', 'tall warm|Lovely kid, too polite on the ice', 'tall numbers|Should be hitting more, and is not'],
  nervous: ['Nervous with the puck', 'Rushes when the pressure is on', 'Gets tight in big moments', 'Hurries the play when a man closes', 'blunt|Panics with the puck', 'oldSchool|Hot potato, cannot wait to pass it', 'warm|Still learning to stay calm out there', 'numbers|Makes mistakes when a man closes on him'],
  needsPush: ['Needs a bit of pushing', 'Gives up on plays', 'Fades out of the battles', 'Does not always pay the price', 'blunt|Needs a push', 'oldSchool|Has to be told to compete', 'warm|Good kid, needs a nudge to play harder', 'numbers|Disappears for stretches of games'],
  slowFeet: ['Slow feet', 'Heavy first step, hard to turn', 'Stuck in mud on the first three strides', 'Cannot turn quickly enough for the pro game', 'blunt|Feet are slow', 'oldSchool|Gets caught flat-footed against quick men', 'warm|Working on his skating, still a step slow', 'numbers|Gets beat to pucks by a stride'],
  noTopGear: ['No top gear', 'Cannot beat the defence wide', 'Not a burner', 'Straight-line speed is average at best', 'blunt|Not fast enough', 'oldSchool|Will get caught from behind', 'warm|Hard worker, but not a burner', 'numbers|Top speed sits below the group'],
  offAwareness: ['Poor offensive awareness', 'Does not see the play developing', 'Misses the open man', 'Offence comes from instinct only', 'blunt|Does not see the ice', 'oldSchool|Head down, misses the play', 'warm|Still learning where to be in the offensive zone', 'numbers|Misses the open teammate too often'],
  caughtOut: ['Gets caught out', 'Chases the puck and loses his man', 'Wanders out of position', 'Caught up the ice when it turns over', 'blunt|Out of position again', 'oldSchool|Hangs around the puck and leaves his man', 'warm|Means well, ends up in the wrong spot', 'numbers|Caught up ice on too many goals against'],
  turnovers: ['Turns the puck over too much', 'Gives it away in his own end', 'Coughs it up under pressure', 'Forces plays that are not there', 'blunt|Gives it away', 'oldSchool|Careless with the puck', 'warm|Tries too much and loses it', 'numbers|Too many giveaways for his minutes'],
  badPenalties: ['Takes bad penalties', 'Retaliates', 'Hooks and holds when he is beaten', 'Hurts his team in the box', 'blunt|Sits in the box too much', 'oldSchool|Takes the second shot, the one the ref sees', 'warm|Competes hard but crosses the line', 'numbers|Too many penalties for his minutes'],
  weakShot: ['Shot lacks power', 'Goalies are not scared of his shot', 'Not much heat on the shot', 'Needs more zip on the shot', 'blunt|No shot to speak of', 'oldSchool|Soft shot, the goalie eats it', 'warm|Shot will come with strength', 'numbers|Shots reach the goalie with little pace'],
  noFinish: ['Does not finish his chances', 'Shoots it into the goalie', 'Hands go cold in front of the net', 'Gets the looks, misses the net', 'blunt|Cannot finish', 'oldSchool|Gets the chances and wastes them', 'warm|Great looks, the puck just will not go in', 'numbers|Chances in, goals out, the ratio is poor'],
  weak: ['Gets pushed around', 'Needs to get stronger', 'Loses puck battles to stronger men', 'Thin through the legs and core', 'blunt|Too light', 'oldSchool|Will get knocked off the puck in a man\'s league', 'warm|Needs a few summers in the gym', 'numbers|Loses most of his board battles'],
  shyContact: ['Avoids contact', 'Shies away from the corners', 'Plays on the outside', 'Does not like the rough stuff', 'blunt|Stays out of the corners', 'oldSchool|Hits? Not him', 'warm|Gentle player, steers clear of the rough stuff', 'numbers|Rarely finishes a check'],
  fragile: ['Injury prone', 'Gets banged up', 'Body has let him down before', 'Misses too much time', 'blunt|Hurt too often', 'oldSchool|Cannot stay in the lineup', 'warm|Unlucky with the bumps and bruises', 'numbers|Games missed add up'],
  fades: ['Fades late in games', 'Runs out of gas', 'Legs go in the third', 'Shifts get shorter as the night goes on', 'blunt|Tires', 'oldSchool|Cannot go sixty minutes yet', 'warm|Needs to build his legs for the long season', 'numbers|Third-period legs are not there'],
  drawsLost: ['C|Loses draws', 'C|Loses too many faceoffs', 'C|Starts shifts without the puck', 'C|Beaten on the dot by stronger men', 'C blunt|Cannot win a draw', 'C oldSchool|Centre who gets beaten on the dot', 'C warm|Still learning the dot', 'C numbers|Wins well under half his draws'],
  notTeam: ['Not a team player', 'Plays his own game', 'Keeps to himself, away from the group', 'Does not make his linemates better', 'blunt|Teammates do not enjoy playing with him', 'oldSchool|Lone wolf, not one for the team', 'warm|Needs to learn to lean on his teammates', 'numbers|Passes up the extra pass when he can'],
  selfFirst: ['Plays for his own numbers', 'Chases points', 'Plays for the highlight', 'Wants the credit', 'blunt|Cares about his stats, not the win', 'oldSchool|Me first, team second', 'warm|Wants the spotlight, will grow out of it', 'numbers|Stats matter to him more than results'],
  foldsUp: ['Goes down easy', 'Wilts when the game gets heavy', 'Does not like it when it gets rough', 'Bounces off the boards and stays down', 'blunt|Gets knocked down and stays there', 'oldSchool|Goes soft when the playoffs get heavy', 'warm|Needs to toughen up, and he will', 'numbers|Comes off the puck when a man leans on him'],
  noBlocks: ['Does not block shots', 'Gets out of the lane', 'Ducks out of the way', 'Not one to pay the price in front of his goalie', 'blunt|Will not block a shot', 'oldSchool|Will not step in front of a slapshot', 'warm|Not his strength yet, but he is working on it', 'numbers|Few blocks for his minutes'],
  poorStick: ['Stick is dead in coverage', 'Does not break up plays', 'Passes go right through his stick', 'Stick is no help in his own end', 'blunt|Stick does nothing', 'oldSchool|Stick on the ice? Not him', 'warm|Working on his stick and getting better', 'numbers|Rarely takes the puck away'],
  dull: ['Slow to read the play', 'Thinks the game a step behind', 'Reacts instead of anticipating', 'Hockey sense is a question', 'blunt|Not smart with the puck', 'oldSchool|Plays on instinct, no plan', 'warm|Bright kid, but the game is quick for him', 'numbers|Makes the wrong read too often'],
  noPass: ['Passes miss the tape', 'Hard to receive his passes', 'Forces the pass that is not there', 'Passes are off target', 'blunt|Cannot pass', 'oldSchool|Hits the other team\'s stick more than his own', 'warm|Still learning to find the open man', 'numbers|Completes too few passes under pressure'],
  noTips: ['Cannot get a stick on pucks around the net', 'Misses the deflection', 'Hand-eye is not there', 'Fans on the puck in tight', 'blunt|Cannot tip a puck', 'oldSchool|Lost around the crease, no touch', 'warm|Still finding his hands around the net', 'numbers|Misses the tip more than he gets it'],
  oneTrick: ['Cannot beat a man one on one', 'Predictable with the puck', 'Straight ahead, no moves', 'Does not have the dangle to get around anyone', 'blunt|No moves', 'oldSchool|Plays it straight, so they play him straight', 'warm|Wants to be more creative, still working at it', 'numbers|Loses most of his one-on-one battles with the puck'],
  hotHead: ['Lets his temper get the best of him', 'Loses his cool when things go wrong', 'Short fuse', 'Wears his frustration where everybody sees it', 'blunt|Short fuse', 'oldSchool|Boils over at the wrong time', 'warm|Cares a lot, sometimes too much', 'numbers|Penalties follow when he is angry'],
  unsteady: ['Off balance on his skates', 'Falls down too easily', 'Edges are shaky under contact', 'Loses his feet when a man leans on him', 'blunt|Falls down', 'oldSchool|Cannot stay on his skates in traffic', 'warm|Balance will come as he fills out', 'numbers|Goes down more than most on contact'],
  wildSlap: ['S|Slapshot sprays all over', 'S|Winds up and misses the net', 'S|One-timer is not on target', 'S|Slapper is loud and loose', 'S blunt|Cannot hit the net with a slapper', 'S oldSchool|Big wind-up, nothing to show for it', 'S warm|Slapper will tighten up with reps', 'S numbers|Misses the net often on the one-timer'],

  // ---- goalie likes
  gQuick: ['G|Makes the impossible save', 'G|Springs across the crease', 'G|Stops what he cannot see', 'G|Snaps out a pad or a glove at the last second', 'G blunt|Fastest goalie I saw', 'G oldSchool|Quick enough to rob a good shooter', 'G warm|Exciting to watch, comes up with the big one', 'G numbers|Stops the high-danger chances at a good rate'],
  gLateral: ['G|Gets across the crease in a flash', 'G|Seam passes do not beat him', 'G|Feet always moving, always set', 'G|Tight, quick pushes side to side', 'G blunt|Moves side to side like a cat', 'G oldSchool|Tracks the cross-ice pass every time', 'G warm|Glides across the crease so smoothly', 'G numbers|Cross-crease saves are routine for him'],
  gSquare: ['G|Square to the shooter every time', 'G|Plays the angles like a pro', 'G|Smart depth in the crease', 'G|Gives the shooter nothing to look at', 'G blunt|Always in position', 'G oldSchool|Stands tall, makes it look easy', 'G warm|Calm and tidy, always in the right spot', 'G numbers|Shooters have little net to hit'],
  gRebounds: ['G|Smothers or steers every rebound', 'G|Rarely gives a second chance', 'G|Soft pads, kills the puck dead', 'G|Leaves nothing on the doorstep', 'G blunt|No rebounds', 'G oldSchool|Eats the first shot and the second', 'G warm|Tidy goalie, nothing left in the slot', 'G numbers|Few goals against off a second chance'],
  gGlove: ['G|Quick glove, snatches pucks', 'G|Catches it clean', 'G|Robs shooters high glove side', 'G|Glove hand is a weapon', 'G blunt|Glove is money', 'G oldSchool|Glove like a trap', 'G warm|Pretty glove save, reaches out and grabs it', 'G numbers|Rarely loses a puck off the glove'],
  gBlocker: ['G|Blocker hand is sharp', 'G|Turns pucks aside with the blocker', 'G|Directs the puck to the corner', 'G|Rarely fooled on the stick side', 'G blunt|Blocker side is shut', 'G oldSchool|Never beaten on the stick side', 'G warm|Steady blocker, rarely fooled', 'G numbers|Blocker-side shots rarely beat him'],
  gPlaysPuck: ['G|Moves the puck out quickly', 'G|Handles dump-ins for his defence', 'G|Stickhandling is a real asset', 'G|Starts the breakout from his net', 'G blunt|Good with the stick', 'G oldSchool|Stops the dump-in and starts the breakout', 'G warm|Helps his team break out every time', 'G numbers|Gets the puck to his defence cleanly'],
  gCalm: ['G|Does not rattle', 'G|Shakes off a goal in seconds', 'G|Even after a bad one, he is the same', 'G|Next-save mindset', 'G blunt|Does not blink', 'G oldSchool|Ice in his veins', 'G warm|Unflappable kid, a calming presence', 'G numbers|Bounces back after a goal against'],

  // ---- goalie worries
  gSlowReact: ['G|Slow to react', 'G|Late on the quick shot', 'G|Eyes ahead of his hands', 'G|Beaten by a quick release', 'G blunt|Too slow', 'G oldSchool|Sees it late, gets there later', 'G warm|Reactions can be taught, but they are not there yet', 'G numbers|Gives up too many high-danger chances'],
  gSlides: ['G|Slow side to side', 'G|Cannot cover the cross-crease play', 'G|Left behind on east-west plays', 'G|Pushes are late and loose', 'G blunt|Cannot get across', 'G oldSchool|Seam passes beat him all day', 'G warm|Working on his slide, still raw', 'G numbers|Cross-ice goals against are a trend'],
  gOutOfPos: ['G|Plays too deep in his net', 'G|Shaky on his angles', 'G|Stands too far back', 'G|A step off the post', 'G blunt|Bad angles', 'G oldSchool|Out of position, again', 'G warm|Still learning his angles', 'G numbers|Leaves net open on shots he should stop'],
  gSpills: ['G|Spills rebounds', 'G|Leaves juicy rebounds', 'G|Cannot control the puck off his pads', 'G|Kicks it right back to the shooter', 'G blunt|Rebounds everywhere', 'G oldSchool|Gives them a second look every time', 'G warm|Needs to tidy up his rebounds', 'G numbers|Second-chance goals against pile up'],
  gSoftGlove: ['G|Soft glove', 'G|Pucks pop out of the glove', 'G|Misses with the glove high', 'G|Drops what he should hold', 'G blunt|Glove is weak', 'G oldSchool|Hands let him down', 'G warm|Glove needs work, nothing a summer cannot fix', 'G numbers|Glove-side goals against run high'],
  gWeakBlocker: ['G|Weak on the blocker side', 'G|Pucks off the blocker go to trouble', 'G|Blocker hand is slow', 'G|Beaten stick side', 'G blunt|Blocker leaks', 'G oldSchool|Shooters pick the stick side on him', 'G warm|Blocker side still needs polish', 'G numbers|Stick-side goals against run high'],
  gNoPuck: ['G|Poor with the puck', 'G|Gives it away when he plays it', 'G|Dump-ins cause him trouble', 'G|Should stay in his net', 'G blunt|Leave the puck alone', 'G oldSchool|Stops the puck, plays nothing', 'G warm|Still learning to play the puck', 'G numbers|Turns it over when he tries to play it'],
  gRattled: ['G|Loses his composure after a goal against', 'G|Does not recover from the soft one', 'G|Head drops after one goes in', 'G|Goals against come in bunches', 'G blunt|One bad goal, bad night', 'G oldSchool|Wears every goal on his face', 'G warm|Sensitive kid, needs a short memory', 'G numbers|Second goal follows the first too often'],

  // ---- character
  'work+': ['Works hard all summer', 'First on the ice, last to leave', 'Takes the work seriously', 'Goes at it every off-season', 'blunt|Lives in the gym', 'oldSchool|Hardest worker I have seen in years', 'warm|Great attitude, first one in the rink', 'numbers|Puts in the extra hours and it shows'],
  'work-': ['Coasts on talent', 'Needs pushing in the off-season', 'Effort comes and goes', 'Does not use his summers well', 'blunt|Has the talent, not the work', 'oldSchool|Talent runs out without the work', 'warm|Needs someone to light a fire under him', 'numbers|Puts in fewer hours than the rest'],
  lazy: ['Lazy, plain and simple', 'Does not like the work', 'Skips what he does not enjoy', 'Does the minimum', 'blunt|Lazy', 'oldSchool|Does the minimum, always has', 'warm|Easygoing to a fault, does not push himself', 'numbers|Trainers keep a short file on him'],
  early: ['Developing early', 'Further along than his age', 'Close to ready', 'Matured early', 'blunt|Pro body already', 'oldSchool|Grown up early, a man among boys', 'warm|Matured early and carries it well', 'numbers|Months ahead of his age group'],
  late: ['Slow to develop', 'Needs time', 'A few years from a pro body', 'Late developer', 'blunt|Years away', 'oldSchool|A slow burn, give him time', 'warm|Still growing into himself, worth the wait', 'numbers|Behind his age curve for now'],
  bloom: ['Could take a big step late', 'Late bloom in him', 'May surprise in a few years', 'Upside shows up later', 'blunt|Gets better late, wait for it', 'oldSchool|The best of him is ahead of him', 'warm|Has a big step left in him', 'numbers|Fits the late-bloom profile'],
  even: ['No flags, steady', 'Even keel, no surprises', 'Steady worker', 'Nothing to report on his character', 'blunt|Nothing to say about him off the ice', 'oldSchool|Quiet professional, no fuss', 'warm|Good kid, no worries', 'numbers|No notes in the file on his character'],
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

/** A scout's own line from before, by leaning and by character (kept; the occasions in `TEMPLATES` are used by the report). */
export const WORD: Record<string, readonly string[]> = {
  size: ['Big men win, and he is big', 'I will take size every time', 'You cannot teach his size'],
  skill: ['Skill like his is rare', 'I love the hands, rate him higher', 'Give me the skilled one'],
  numbers: ['The numbers do not lie', 'I go by what he produces', 'He produces, and that is enough for me'],
  small: ['Too small for my liking', 'Small men get broken', 'I worry about his size'],
  home: ['I know his people, he is the real thing', 'One of ours, I trust him', 'Know him from home, rate him higher'],
  up: ['I rate him ahead of the rest', 'Higher than the board has him'],
  sleeper: ['Others sleep on him', 'A steal where he is ranked'],
  agree: ['The board has him about right', 'No quarrel with the board'],
  top: ['The board has him right. Top of the class', 'As good as they say'],
  down: ['Lower than the board for me', 'Not sold on him', 'I would pass at that slot'],
  'work+': ['Works harder than anyone I saw', 'Never seen a man want it more', 'He lives in the gym'],
  'work-': ['Does not love the work', 'Talent is not enough without the work', 'Has to want it more'],
  early: ['He is ready sooner than they think', 'Grown up early, he could jump in', 'Ahead of the pack'],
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
 * `{points}` and `{games}` (this season's line), `{comp}`. Occasions: `read:up` / `read:down` (his read far from the public's), `lean:*` (his leaning), `char:*` (a strong character finding),
 * `like:g` / `worry:g` (his strongest like or worry, by the group it is from), `gem`, `comp`. Standing: `read:up` is told only of a man our staff ranks clearly ahead of the board (the `gem` distance) and outside the consensus top 10, the sleeper words of `gem` only outside the first round (consensus 33 or later); `read:down` only where our rank is clearly worse; `read:agree` / `read:top` where the two agree. A voice with no template for an occasion writes the plain one.
 */
export const TEMPLATES: Record<string, Partial<Record<Voice, readonly string[]>>> = {
  'read:up': {
    plain: ['I have {last} well above where the board has him.', 'The board has {last} wrong. I would move him up.'],
    blunt: ['{last} is too low on the board. Take him earlier.'],
    oldSchool: ['I watched {last} all winter and I would take him well before the board does.'],
    numbers: ['{points} in {games} for {team}, and the board does not see it.', 'Every way I count {last}, he comes out ahead of the board.'],
    warm: ['I keep thinking about {last}. Better every time I see him.'],
  },
  'read:agree': {
    plain: ['The board has {last} about right.', 'I see {last} where the board does.', 'No quarrel with the board on {last}.'],
    blunt: ['{last} is where he should be. No argument.', 'The board has {last} right.'],
    oldSchool: ['I watched {last} all winter and the board has him where I would.'],
    numbers: ['Every way I count {last}, he lands where the board has him.', '{points} in {games} for {team} fits his slot on the board.'],
    warm: ['I like {last}, and the board is right about him.'],
  },
  'read:top': {
    plain: ['The board has {last} right. He belongs at the top of the class.', 'No argument with the board. {last} is one of the best in the class.'],
    blunt: ['The board has {last} right. Top of the class.', '{last} is as good as they say.'],
    oldSchool: ['I watched {last} all winter. He is every bit the player the board says.'],
    numbers: ['Every way I count {last}, he is at the top, where the board has him.'],
    warm: ['{last} is as good as everyone says, and I am glad to see him.'],
  },
  'read:down': {
    plain: ['I have {last} lower than the board does.', 'Not sold on {last}. I would pass at that slot.'],
    blunt: ['{last} is overrated. I would pass.'],
    oldSchool: ['I have seen {last} fade when the game gets hard. Not for me at that slot.'],
    numbers: ['{points} in {games} in the {league} looks better than he plays.', 'Every way I count {last}, he comes out behind the board.'],
    warm: ['Nice kid, {last}, but I cannot put him that high.'],
  },
  'lean:size': {
    plain: ['tall|I will take size every time, and {last} has it.'],
    blunt: ['tall|{height} and he uses it. I would take him.', 'tall|Big men win. {last} is big.', 'tall|Give me {last}. Size matters.'],
    oldSchool: ['tall|You win in the spring with men like {last}.', 'tall|You cannot teach a frame like {last} has.', 'tall|{last} is built for the long grind. Take him.'],
  },
  'lean:small': {
    plain: ['short|{height} is too small for me. I would pass on {last}.', 'short|Small men get broken. I worry about {last}.'],
    blunt: ['short|{height}. That is the problem with {last}.', 'short|Too small. I cannot get past it.'],
    oldSchool: ['short|The NHL is hard on small men, and {last} is small.'],
    warm: ['short|I like {last}, but {height} worries me.'],
    numbers: ['short|Players of {height} rarely hold up. I am not betting on {last}.'],
  },
  'lean:skill': {
    plain: ['I will take the skilled one, and {last} is skilled.', 'Skill like {last} has is rare. I rate him higher.'],
    blunt: ['Skill wins. {last} has it.', '{last} has the hands. Take him.'],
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
    plain: ['I know {last}\'s people. He is the real thing.', 'One of ours. I trust what I saw of {last}.'],
    blunt: ['I have watched {last} since he was small. Rate him higher.'],
    oldSchool: ['I know his family and his coaches. {last} is the real thing.'],
    warm: ['Good family, {last}. I knew he would be somebody.'],
    numbers: ['I saw {last} in the {league} all year. He is the real thing.'],
  },
  'char:work+': {
    plain: ['Nobody works harder than {last} in the summer.', '{last} lives in the gym. I never saw a man want it more.'],
    blunt: ['{last} works. That is the whole story.'],
    oldSchool: ['First on the ice and last off, that is {last}.'],
    warm: ['Good kid, {last}. His billets say he is first up every morning.'],
    numbers: ['Everyone I ask says the same about {last}: no one trains more.'],
  },
  'char:work-': {
    plain: ['{last} has the talent, but I do not love the work.', 'Talent is not enough without the work, and {last} knows it.'],
    blunt: ['{last} coasts. That worries me.'],
    oldSchool: ['Talent fades when a man does not work, and {last} has to want it more.'],
    warm: ['{last} is a good kid, but he needs someone to push him in the summer.'],
    numbers: ['Count the hours: {last} puts in more than the rest.'],
  },
  'char:early': {
    plain: ['{last} is further along than his age. He could jump in sooner than they think.', '{last} is ready sooner than most would guess.'],
    blunt: ['{last} is close. Pro body already.'],
    oldSchool: ['Grown up early, {last}. He could be in a lineup soon.'],
    warm: ['{last} matured early and carries it well.'],
    numbers: ['{last} is months ahead of his age group in everything I measure.'],
  },
  'char:late': {
    plain: ['Give {last} time. He will come.', 'Do not judge {last} too soon.'],
    blunt: ['{last} is a few years off. Be patient or pass.'],
    oldSchool: ['A slow burn, {last}. Give him until twenty-two.'],
    warm: ['{last} is still growing into himself. Worth the wait.'],
    numbers: ['{last} sits behind his age curve for now. Odds favour a later jump.'],
  },
  'char:bloom': {
    plain: ['Watch {last} in three years.', 'Something is still coming with {last}.'],
    blunt: ['{last} gets better late. Wait for it.'],
    oldSchool: ['The best of {last} is still ahead of him.'],
    warm: ['I think {last} has a big step left in him. He will surprise people.'],
    numbers: ['{last} fits the late-bloom profile. Expect a jump in two or three years.'],
  },
  'char:lead': {
    plain: ['The room listens when {last} talks.', '{last} is a captain. I would sign him for that alone.'],
    blunt: ['{last} leads. The others follow.'],
    oldSchool: ['Every team needs one like {last}, a man who takes charge.'],
    warm: ['The other kids look up to {last}, and he is good with it.'],
    numbers: ['{last} has worn a letter everywhere he has played.'],
  },
  'char:trouble': {
    plain: ['I worry about {last} in a dressing room.', 'Talent is there with {last}, but the room is a question.'],
    blunt: ['{last} is trouble in the room. Be careful.'],
    oldSchool: ['A man like {last} can spoil a dressing room. I have seen it.'],
    warm: ['I like {last} as a player. I am less sure about the room.'],
    numbers: ['Every team {last} left was quieter after. That counts.'],
  },
  'like:shot': {
    plain: ['{last} can really shoot it.', 'A shot like {last} has does not come around often.'],
    blunt: ['{last} shoots, the goalie is in trouble.'],
    oldSchool: ['Goalies will not enjoy {last}. He finds the net.'],
    numbers: ['{points} in {games} makes sense when you see the shot.', '{last} gets the shot on net, and that is a skill.'],
    warm: ['I love watching {last} shoot. It looks so easy.'],
  },
  'like:hands': {
    plain: ['{last} has hands you cannot teach.', 'Few in the group handle the puck like {last}.'],
    blunt: ['{last} has the hands. That is the pitch.'],
    oldSchool: ['Soft hands, {last}. Good in traffic.'],
    numbers: ['{last} rarely loses the puck. The tape shows it.'],
    warm: ['{last} has the nicest touch. A joy to watch.'],
  },
  'like:skating': {
    plain: ['{last} can really skate.', '{last} skates better than most of the class.'],
    blunt: ['{last} is fast. That is real.'],
    oldSchool: ['He skates like the wind. You cannot teach that, {last}.'],
    numbers: ['{last} wins the race to the puck more than he loses it.'],
    warm: ['{last} is a pleasure to watch on skates. So smooth.'],
  },
  'like:physical': {
    plain: ['{last} plays the game the hard way.', '{last} wins the battles along the boards.'],
    blunt: ['{last} is hard to play against.'],
    oldSchool: ['He will go through a wall, {last}. You win with men like that.'],
    numbers: ['{last} wins his share of board battles, and then some.'],
    warm: ['{last} is tough on the ice and kind off it. Rare mix.'],
  },
  'like:defence': {
    plain: ['{last} is a man I trust in his own end.', '{last} does the little things right without the puck.'],
    blunt: ['{last} defends. Simple.'],
    oldSchool: ['{last} knows how to play without the puck. That wins in the spring.'],
    numbers: ['{last} is rarely out of position. It shows in the goals against.'],
    warm: ['{last} is the kind of player coaches trust. I like that.'],
  },
  'like:mind': {
    plain: ['{last} is the one I would trust late in a game.', '{last} thinks the game faster than most.'],
    blunt: ['{last} is smart and steady.'],
    oldSchool: ['{last} has the head for it. You cannot teach that.'],
    numbers: ['{last} makes the right play more often than not.'],
    warm: ['{last} has a calm head and a real feel for the game. I like him.'],
  },
  'like:goalie': {
    plain: ['{last} tracks the puck better than any goalie I saw.', '{last} is a goalie I would believe in.'],
    blunt: ['{last} stops pucks.'],
    oldSchool: ['You win with goalies like {last}. Steady in the crease.'],
    numbers: ['{last} stops what he should and some he should not.'],
    warm: ['Good kid in the crease, {last}. Calm and tidy.'],
  },
  'worry:shot': {
    plain: ['{last} has to find his shot.', 'I am not sold on the shot, {last}.'],
    blunt: ['{last} cannot finish.'],
    oldSchool: ['{last} does not scare a goalie yet.'],
    numbers: ['{points} in {games} does not hide the shot problem.', '{last} puts too few good shots on net.'],
    warm: ['{last} will shoot better with time. Not there yet.'],
  },
  'worry:hands': {
    plain: ['{last} turns the puck over when it matters.', 'I worry about the hands on {last}.'],
    blunt: ['{last} gives it away. Too often.'],
    oldSchool: ['{last} will be eaten alive by pro defencemen with the puck like that.'],
    numbers: ['{last} loses the puck too often when pressed.'],
    warm: ['{last} tries hard, but the puck gets away from him.'],
  },
  'worry:skating': {
    plain: ['{last} needs to skate better.', '{last} is a step slow for me.'],
    blunt: ['{last} cannot skate well enough.'],
    oldSchool: ['The pro game is faster. {last} will get caught.'],
    numbers: ['{last} loses races to the puck more than he wins them.'],
    warm: ['{last} works at his skating, and it will improve. Not yet.'],
  },
  'worry:physical': {
    plain: ['{last} gets pushed around.', 'I worry about {last} against pro men.'],
    blunt: ['{last} is too soft.'],
    oldSchool: ['{last} will get hurt in a man\'s league, or hide. Neither is good.'],
    numbers: ['{last} loses most of the board battles I counted.'],
    warm: ['{last} will fill out, and he needs to.'],
  },
  'worry:defence': {
    plain: ['{last} gets caught out too often.', '{last} is not reliable in his own end.'],
    blunt: ['{last} cannot defend.'],
    oldSchool: ['A man who cannot play without the puck does not stay in the lineup. That is {last}.'],
    numbers: ['{last} is on the ice for too many chances against.'],
    warm: ['{last} wants to do the right thing, he just is not in the right spot.'],
  },
  'worry:mind': {
    plain: ['I worry about {last}\'s head for the game.', '{last} forces plays that are not there.'],
    blunt: ['{last} is not smart enough with the puck.'],
    oldSchool: ['{last} plays hot and pays for it in the box.'],
    numbers: ['{last} makes the wrong play a little too often.'],
    warm: ['Good kid, {last}, but the game is a step ahead of him.'],
  },
  'worry:goalie': {
    plain: ['{last} is too inconsistent.', 'I am not sure {last} can handle the pro shot.'],
    blunt: ['{last} lets in the soft one.'],
    oldSchool: ['A goalie like {last} costs you games in the spring.'],
    numbers: ['{last} gives up the goal he should stop more than I like.'],
    warm: ['{last} is a hard-working kid, but he is still raw in the crease.'],
  },
  gem: {
    plain: ['{last} is one the board is sleeping on.', 'I have {last} well ahead of his slot.'],
    blunt: ['{last} is a steal if he lasts.'],
    oldSchool: ['Guys like {last} turn out to be the pick of the draft.'],
    numbers: ['The board has {last} too low by my count.'],
    warm: ['Quietly, I think {last} is the best of the lot.'],
  },
  comp: {
    plain: ['{last} reminds me of {comp}.', '{comp} is the closest I can get to {last}.'],
    blunt: ['Think {comp}. That is {last}.'],
    oldSchool: ['I watched {comp} at that age. {last} is close.'],
    numbers: ['{last} and {comp} grade close on size and level.'],
    warm: ['There is something of {comp} in {last}. I like that.'],
  },
};
