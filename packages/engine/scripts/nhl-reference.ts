/**
 * The NHL scorecard's reference column: for each total and "looks like hockey" measure, the NHL's value (null where
 * the league publishes nothing), our target band (the one Task 14 of the round-2a plan asserts), and where the number
 * comes from. Totals are per team per game (60 minutes, 5-on-5 where the league splits by strength), as our games are
 * 60 minutes of 5-on-5.
 *
 * Verification (2026-11-25, Task 14): a second try. The statistics hosts are still refused from the build session
 * (edge.nhl.com, hockey-reference.com: no route), but a web search quoted figures from them, used below and marked
 * `quoted` ("quoted by a web search, page not opened"): the NHL EDGE league-average team of 2023-24 (the league-average
 * column of edge.nhl.com/en/team/20232024-regular-PHI: 1,690.7 bursts over 20 mph and 77.3 over 22 mph a season, top
 * skating speed 23.60 mph, top shot speed 100.39 mph) and Hockey-Reference's league averages (2023-24: 3.08 goals, 30.1
 * shots, .903; 2024-25: 3.01, 28.1, .900; all situations). The 5-on-5 rates, hits, blocks, takeaways, giveaways,
 * faceoffs and icings were not found: still from memory, `verified: false`.
 *
 * Verification (2026-11-25, Task 14b): a third try. naturalstattrick.com, api.nhle.com, espn.com, moneypuck.com and
 * quanthockey.com do not resolve from the build session; web searches found no published league-average 5-on-5 rates,
 * takeaways, giveaways, faceoffs or icings. One search quoted 2023-24 team season totals from statmuse.com (page not
 * opened): hits from about 1,580 to 2,348 a team (19 to 29 a game) and blocked shots from about 1,104 to 1,533 (13.5
 * to 18.7 a game), consistent with the 22.5 and 14.5 below but not a check of a league average: those rows stay
 * `verified: false` with the range in their source. Nothing below was changed from a search's guess.
 *
 * Verification (2026-11-24): the session that wrote this file could not open the league's statistics pages (the
 * network refused nhl.com's API, hockey-reference.com and dailyfaceoff.com). A web search returned the 2024-25
 * all-situations league averages quoted in the `goals`, `shots` and `savePct` rows, but no 5-on-5 rates, so every NHL
 * number below is from memory and `verified: false`. Someone with access should check them (Natural Stat Trick, league
 * 5v5 per-60 rates; NHL.com team "Realtime" stats for hits, blocks, takeaways, giveaways; NHL.com faceoffs) before the
 * owner reads the scorecard as a comparison.
 */
export type Reference = {
  key: string;            // e.g. 'goals', 'shots', 'attempts', 'savePct', 'hits', 'blocks', 'takeaways', 'giveaways', 'faceoffsTotal', 'favouriteWinShare', or a PlayMeasures key
  label: string;
  /** The NHL's value, or null where the league publishes nothing. */
  nhl: number | null;
  band: [number, number]; // our target band
  unit: string;
  source: string;         // publication and URL, or 'ours' with the reasoning for the band
  season: string | null;
  verified: boolean;      // false: "from memory, unverified"
  /** True when the number was read in a web search's quotation of the source, the page itself not opened (Task 14). */
  quoted?: boolean;
  /** A row ruled a known out-of-band row (its band unchanged): the note the scorecard prints beside OUT. */
  knownOut?: string;
};

const NST = 'Natural Stat Trick, league 5v5 per-60 rates (naturalstattrick.com/teamtable.php, situation 5v5), from memory';
const NHL_REALTIME = 'NHL.com team Realtime stats, all situations, per team per game (nhl.com/stats/teams?report=realtime), from memory';
/** The 2024-25 all-situations averages a web search returned (Hockey-Reference league averages, hockey-reference.com/leagues/NHL_2025.html, quoted in the search result; the page itself could not be opened). */
const HR_2025 = 'all situations per Hockey-Reference league averages as quoted by a web search (page not opened), 2023-24 / 2024-25';
/** Baseline box-score takeaways and giveaways per team per game (docs/superpowers/reviews/engine-scorecard-baseline.md): Task 14 keeps them within 30%. */
const BASELINE = { takeaways: 6.32, giveaways: 5.03 };
const OPEN = Infinity;
/** The controller's ruling (2026-12-03, recorded with the owner's approval of the test changes): bands unchanged, the rows stay red until Part B. */
const PART_B_PRESSED = 'known out of band; owned by Part B (how a pressed puck is valued)';
/** Contact and flow, Task 13 (the plan): a row still out after the re-tune is owned by the penalties round (Part B's next plan). */
const PENALTIES_ROUND = 'known out of band; owned by the penalties round';
/** NHL EDGE puck and player tracking (nhl.com/nhl-edge: skating speed, 20+ and 22+ mph bursts, shot speed), from memory. */
const EDGE = 'NHL EDGE tracking (nhl.com/nhl-edge), from memory';
/** NHL EDGE league-average team figures as a web search quoted them from edge.nhl.com team pages (Task 14; the pages could not be opened). */
const EDGE_Q = 'NHL EDGE league-average team (edge.nhl.com team pages, quoted by a web search, page not opened)';

export const NHL_REFERENCE: readonly Reference[] = [
  // ---- totals (design, Re-tune A) ----
  { key: 'goals', label: 'goals', nhl: 2.45, band: [2.4, 2.6], unit: 'per team per 60 (5v5)', source: `${NST}; ${HR_2025}: 3.08 / 3.01 a game`, season: '2023-24', verified: false },
  { key: 'shots', label: 'shots on goal', nhl: 29.0, band: [28, 31], unit: 'per team per 60 (5v5)', source: `${NST}; ${HR_2025}: 30.1 / 28.1 a game`, season: '2023-24', verified: false },
  { key: 'attempts', label: 'shot attempts (Corsi)', nhl: 57.0, band: [55, 62], unit: 'per team per 60 (5v5)', source: NST, season: '2023-24', verified: false },
  { key: 'savePct', label: 'save percentage', nhl: 0.917, band: [0.915, 0.92], unit: 'saves / shots (5v5)', source: `${NST}; ${HR_2025}: .903 / .900`, season: '2023-24', verified: false },
  { key: 'hits', label: 'hits', nhl: 22.5, band: [20, 25], unit: 'per team per game', source: `${NHL_REALTIME}; ours counts absorbed and bounced checks too; Task 14b: a web search quoted 2023-24 team totals of about 19 to 29 a game (statmuse.com, page not opened)`, season: '2023-24', verified: false },
  { key: 'blocks', label: 'blocked shots', nhl: 14.5, band: [8, 12], unit: 'per team per game', source: `${NHL_REALTIME}; Task 14b: a web search quoted 2023-24 team totals of about 13.5 to 18.7 a game (statmuse.com, page not opened); band 8 to 12 by the controller's ruling (Task 14b): the design's 13 to 16 needs shot wind-ups so a lane can close, carried to Part B`, season: '2023-24', verified: false },
  { key: 'takeaways', label: 'takeaways', nhl: 6.5, band: [BASELINE.takeaways * 0.7, BASELINE.takeaways * 1.3], unit: 'per team per game', source: `${NHL_REALTIME}; band: within 30% of our baseline (scorekeepers differ arena to arena)`, season: '2023-24', verified: false },
  { key: 'giveaways', label: 'giveaways', nhl: 8.5, band: [BASELINE.giveaways * 0.7, BASELINE.giveaways * 1.3], unit: 'per team per game', source: `${NHL_REALTIME}; band: within 30% of our baseline (scorekeepers differ arena to arena)`, season: '2023-24', verified: false },
  { key: 'faceoffsTotal', label: 'faceoffs', nhl: 57, band: [50, 68], unit: 'per game, both teams', source: 'NHL.com team faceoff stats, all situations, from memory', season: '2023-24', verified: false },
  { key: 'icingsTotal', label: 'icings', nhl: 8, band: [4, 12], unit: 'per game, both teams', source: 'from memory (no public league table found); band: the controller\'s (Task 13b)', season: '2023-24', verified: false },
  { key: 'offsidesTotal', label: 'offsides', nhl: null, band: [2, 11], unit: 'per game, both teams', source: 'ours: a handful a game', season: null, verified: false },
  { key: 'tieShare', label: 'games level after 60 minutes', nhl: 0.22, band: [0.15, 0.30], unit: 'share of games', source: 'from memory: a little over a fifth of NHL games go to overtime', season: '2023-24', verified: false },
  { key: 'favouriteWinShare', label: 'a 76 beats a 66', nhl: null, band: [0.7, 0.8], unit: 'share of games', source: 'ours: the league has no ratings to compare; a clearly better team should win about three times in four and still lose plenty (design, Re-tune A)', season: null, verified: false },
  // ---- looks like hockey (the measures Task 14 asserts) ----
  { key: 'stationaryShare', label: 'standing still (< 0.5 m/s)', nhl: null, band: [0, 0.08], unit: 'share of live skater time', source: 'ours: no public tracking split; NHL skaters are almost never still while play is live, so under 8%', season: null, verified: false },
  { key: 'glideShare', label: 'gliding (speed held within 1 m/s^2)', nhl: null, band: [0.22, OPEN], unit: 'share of live skater time', source: 'ours: skaters coast between strides and turns much of the time; 0.22 or more by the controller\'s ruling (Task 14b; it was 0.30): with real effort a skater pushes for longer toward top speed, and the cruise share is the measure that matters', season: null, verified: false },
  // Real effort (Task 14, controller ruling: NHL tracking wins over the earlier "top speed share over 0.18" and "top-speed run over 1.5 s").
  { key: 'cruiseShare', label: 'gliding or cruising (under 75% of his own top speed)', nhl: null, band: [0.6, 0.9], unit: 'share of live skater time', source: 'ours: NHL EDGE publishes bursts, not time shares; a game is played well under top speed (a team passes 20 mph about 20 times a game)', season: null, verified: false },
  { key: 'topSpeedShare', label: 'at 90% of top speed or more', nhl: null, band: [0, 0.03], unit: 'share of live skater time', source: 'ours: from the EDGE burst counts, time at top speed is a small share (41 bursts a game of a couple of seconds is about 0.2% of skater time)', season: null, verified: false },
  { key: 'passCompletion', label: 'pass completion', nhl: null, band: [0.70, 0.85], unit: 'share of passes', source: 'ours: no public league figure (tracking vendors report roughly 75-85% for tape-to-tape passes); band by the controller\'s ruling after Task 9 (the design said 0.75 to 0.90)', season: null, verified: false },
  { key: 'pointPassKeptShare', label: 'point passes kept in', nhl: null, band: [0.9, OPEN], unit: 'share of point passes', source: 'ours: a pass back to the point is rarely allowed to leave the zone', season: null, verified: false },
  { key: 'pointPassOpenCompletion', label: 'point passes completed (unpressured passer)', nhl: null, band: [0.72, OPEN], unit: 'share of point passes by a passer under pressure 0.5', source: 'ours: the short, open pass back to the point is usually taken; 0.72 or more by the controller\'s ruling (Task 14b; it was 0.75): passes are not re-tuned for real effort yet. Owner-approved 2026-12-03: the bar is for the unpressured passer\'s pass; all point passes together are under Other measures (pointPassCompletion)', season: null, verified: false },
  { key: 'pointPassLowCompletion', label: 'point passes completed (pressured low-to-high)', nhl: null, band: [0.63, 0.78], unit: 'share of point passes by a pressured carrier below the dots', source: 'ours: a sanity band, owner-approved 2026-12-03: measured 0.706 on seeds 1-16 at d7645d5 (298 of 422), three standard errors either side, rounded out', season: null, verified: false },
  { key: 'reboundChancesPerGame', label: 'rebound chances', nhl: null, band: [3, 8], unit: 'per game, both teams', source: 'ours: a few rebound attempts per team per game (MoneyPuck and Natural Stat Trick count rebound shots but not on this definition); 3 to 8 by the controller\'s ruling (Task 14b; the design said 8 to 20, which needs more net-front offence: Part B)', season: null, verified: false },
  { key: 'defenceAttemptsPerTeam', label: 'attempts by defencemen', nhl: null, band: [12, 20], unit: 'per team per game', source: 'ours: defencemen take roughly a quarter to a third of NHL shot attempts', season: null, verified: false },
  { key: 'battleWinnerCameAwayShare', label: 'battle winner comes away with it', nhl: null, band: [0.6, OPEN], unit: 'share of decided board battles', source: 'ours: the man who wins a battle usually leaves with the puck', season: null, verified: false },
  { key: 'battleToWinnerIsWinnerShare', label: 'puck to the battle winner himself', nhl: null, band: [0.85, OPEN], unit: 'share of toWinner board battles', source: 'ours: a clean win puts the puck on the winner\'s stick, rarely straight to his support', season: null, verified: false },
  { key: 'battlesNoWinnerPerGame', label: 'board battles with no winner', nhl: null, band: [0, 14], unit: 'per game', source: 'ours: most board battles are decided', season: null, verified: false },
  { key: 'knockdownShare', label: 'landed hits that knock him down', nhl: null, band: [0.10, 0.35], unit: 'share of landed hits', source: 'ours: many hits are bumps and staggers, not knockdowns; 0.10 to 0.35 by the contact and flow plan (Task 13; it was 0.30 to 0.70 when a hit was a three-valued contest)', season: null, verified: false },
  { key: 'ozoneSecondsPerPossession', label: 'offensive-zone time per possession', nhl: null, band: [4, OPEN], unit: 's', source: 'ours: teams hold the zone longer than today (4.0 s)', season: null, verified: false },
  { key: 'attemptsPerOzonePossession', label: 'attempts per offensive-zone possession', nhl: null, band: [0.30, OPEN], unit: 'per possession', source: 'ours: more zone possessions end in an attempt than at the baseline (0.28); 0.30 or more by the controller\'s ruling (Task 14b; it was 0.33)', season: null, verified: false, knownOut: PENALTIES_ROUND },
  { key: 'twoOpenShare', label: 'two teammates open', nhl: null, band: [0.44, OPEN], unit: 'share of zone samples', source: 'ours: attackers without the puck get open, so the carrier usually has two outlets; 0.44 or more by the controller\'s ruling (Task 14b; it was 0.50): men getting open skate at real effort, as do their checkers', season: null, verified: false },
  { key: 'dangerShadowedShare', label: 'most dangerous man shadowed', nhl: null, band: [0.6, 0.9], unit: 'share of zone samples', source: 'ours: defenders take the dangerous lane away most of the time, not always', season: null, verified: false },
  { key: 'behindNetPossessionsPerGame', label: 'possessions behind the net', nhl: null, band: [8, OPEN], unit: 'per game', source: 'ours: carriers use the space behind the net (the office) several times a game', season: null, verified: false },
  { key: 'passesOutFrontPerGame', label: 'passes out front from behind the net', nhl: null, band: [2, OPEN], unit: 'per game', source: 'ours: a carrier behind the net looks for the man in front', season: null, verified: false },
  { key: 'wrapAttemptsPerGame', label: 'wraparounds', nhl: null, band: [0.5, OPEN], unit: 'per game', source: 'ours: a wraparound now and then', season: null, verified: false },
  // ---- real-world scale (Task 13b; the owner: "McDavid can skate up to, what? 24 mph?") ----
  { key: 'fastestSkaterMph', label: 'top speed of the fastest skater in a game', nhl: 23.6, band: [22, 24.5], unit: 'mph, held 0.5 s on his feet, mean of the games', source: `${EDGE_Q}: top skating speed 23.60 mph is the league-average team's fastest of the season, so a single game's fastest is a little under it`, season: '2023-24', verified: false, quoted: true },
  { key: 'bursts20PerGame', label: 'bursts over 20 mph', nhl: 41, band: [20, 200], unit: 'per game, both teams, sustained 0.5 s', source: `${EDGE_Q}: 1,690.7 bursts over 20 mph a team a season, over 82 games, two teams. EDGE counts "a sustained speed above a threshold"; how long it must be sustained is not published, ours is 0.5 s`, season: '2023-24', verified: false, quoted: true },
  { key: 'bursts22PerGame', label: 'bursts over 22 mph', nhl: 1.9, band: [0, 10], unit: 'per game, both teams, sustained 0.5 s', source: `${EDGE_Q}: 77.3 bursts over 22 mph a team a season`, season: '2023-24', verified: false, quoted: true },
  { key: 'shotMphWrist', label: 'wrist and snap shot speed', nhl: null, band: [70, 85], unit: 'mph, mean at release', source: `ours: ${EDGE} publishes the hardest shots and counts over 90 mph, not means by type; a wrist or snap shot is about 70 to 90 mph at release (EDGE's league-average shot speed of about 61 mph, quoted by a web search, is over all shots and their whole flight)`, season: null, verified: false },
  { key: 'shotMphSlap', label: 'slapshot speed', nhl: null, band: [85, 100], unit: 'mph, mean at release', source: `ours: slapshots about 85 to 100+ mph (${EDGE}: the hardest about 100 to 105)`, season: null, verified: false },
  { key: 'shotMphMaxSlap', label: 'hardest slapshot', nhl: 100.4, band: [95, 108], unit: 'mph, the largest of the set', source: `${EDGE_Q}: top shot speed 100.39 mph is the league-average team's hardest of the season (the league's hardest about 105; skills-competition records near 108). Task 14b (controller): the cap is on the whole release speed, lift included`, season: '2023-24', verified: false, quoted: true },
  { key: 'shotMphOneTimer', label: 'one-timer speed', nhl: null, band: [80, 98], unit: 'mph, mean at release', source: 'ours: near slapshot speed', season: null, verified: false },
  { key: 'shotMphBackhand', label: 'backhand speed', nhl: null, band: [45, 70], unit: 'mph, mean at release', source: 'ours: a backhand is well under a wrist shot', season: null, verified: false },
  // ---- whistles and clears (Task 14) ----
  { key: 'liveOver240PerGame', label: 'live stretches over four minutes without a whistle', nhl: null, band: [0, 2], unit: 'per game', source: 'ours: with about 53 whistles a game at random the mean stretch is 68 s and 3% of stretches pass four minutes (about 1.5 a game); no timer stops play; ratified by the controller (Task 14b)', season: null, verified: false },
  { key: 'hardClearsPerGame', label: 'hard clears (off the glass or flipped out)', nhl: null, band: [5, 25], unit: 'per game, both teams', source: 'ours: a last resort under pressure with no outlet (controller, Task 14); 5 to 25 (was 10 to 25) by the controller (Task 13 rulings, 2026-12-05): fewer no-outlet moments now men do not pile up', season: null, verified: false },
  { key: 'puckJumpsPerGame', label: 'puck jumps', nhl: null, band: [0, 0.001], unit: 'per game', source: 'ours: the puck never moves further in a tick than its speed allows (must be 0; any jump in 1,000 games reads out)', season: null, verified: false },
  // ---- contact and flow (Task 13 of the contact and flow plan; docs/superpowers/specs/2026-12-04-contact-and-flow-design.md) ----
  { key: 'standstillShare', label: 'skaters standing still in play', nhl: null, band: [0, 0.050], unit: 'share of live skater time', source: 'ours: a man stands only for a moment in a battle or a shield; half the 9.0% of the contact baseline (Task 1)', season: null, verified: false },
  { key: 'standstillOpenIceShare', label: 'standing still in open ice', nhl: null, band: [0, 0.016], unit: 'share of live skater time', source: 'ours: in open ice play flows; about a third of the 4.67% of the contact baseline', season: null, verified: false },
  { key: 'standstillBoardsShare', label: 'standing still on the boards', nhl: null, band: [0, 0.025], unit: 'share of live skater time', source: 'ours: board battles are short (was 3.22% at the contact baseline)', season: null, verified: false },
  { key: 'standstillNetFrontShare', label: 'standing still at the net front', nhl: null, band: [0, 0.014], unit: 'share of live skater time', source: 'ours: the net front does not pay for the open ice (was 1.12% at the contact baseline)', season: null, verified: false },
  { key: 'standstillSpells1sPerGame', label: 'standstill spells of 1 s or more', nhl: null, band: [0, 35], unit: 'per game', source: 'ours: under half the 76 a game of the contact baseline', season: null, verified: false },
  { key: 'openIceBattlesPerGame', label: 'seated battles in open ice', nhl: null, band: [0, 0.001], unit: 'per game', source: 'ours: no seated battle away from the boards (must be 0, written 0 to 0.001 as the puck-jump row is: the ends of a band must differ; was 233 a game at the contact baseline)', season: null, verified: false },
  { key: 'carrierSeatedShare', label: 'carrier seated in a contest that steers him', nhl: null, band: [0, 0.020], unit: 'share of live time', source: 'ours: a carrier in contact keeps playing (was about 5% before the contact baseline)', season: null, verified: false },
  { key: 'carrierEngagedShare', label: 'carrier engaged with a man on him', nhl: null, band: [0, 0.15], unit: 'share of live time', source: 'ours: a carrier in contact keeps playing (17.9% at the start of contact and flow; bar by the controller, Task 13 rulings 2026-12-05)', season: null, verified: false },
  { key: 'boardBattleOnCarrierSeconds', label: 'a boards battle on a carrier', nhl: null, band: [0.6, 1.4], unit: 's, mean', source: 'ours: a carrier pinned on the boards is a short fight (was 1.98 s at the contact baseline)', season: null, verified: false },
  { key: 'shieldAloneStandSecondsPerGame', label: 'carrier standing shielding with nobody on him', nhl: null, band: [0, 20], unit: 's per game', source: 'ours: nobody shields from nobody (was 80 s a game at the contact baseline)', season: null, verified: false },
  { key: 'carrierThroughContactShare', label: 'carrier skates through open-ice contact', nhl: null, band: [0.72, 1], unit: 'share of contacts begun at 2 m/s or more never under 2 m/s', source: 'ours: a carrier bumped in open ice keeps going (was 68% at the contact baseline)', season: null, verified: false },
  { key: 'carrierStoppedInContactShare', label: 'carrier stopped by open-ice contact', nhl: null, band: [0, 0.10], unit: 'share of contacts begun at 2 m/s or more', source: 'ours: few contacts stop him (was 20.4% before the contact model)', season: null, verified: false },
  { key: 'strongerWinsShare', label: 'the stronger man wins a comparable contact', nhl: null, band: [0.60, 0.75], unit: 'share of comparable contacts', source: 'ours: strength tells, but not always (the owner: the power forward does not ALWAYS win)', season: null, verified: false },
  { key: 'balBinsFilled', label: 'hits: balance lost spread over tenths', nhl: null, band: [7, 10], unit: 'bins of 10 with 2% or more', source: 'ours: outcomes are continuous, not three-valued', season: null, verified: false },
  { key: 'balMaxBinShare', label: 'hits: largest tenth of balance lost', nhl: null, band: [0, 0.35], unit: 'share of hits', source: 'ours: no one outcome dominates', season: null, verified: false },
  { key: 'fallsPerGame', label: 'falls', nhl: null, band: [6, 16], unit: 'per game, both teams', source: 'ours: a man goes down a handful of times a game from hits, trips and collisions (the contact baseline\'s band)', season: null, verified: false },
  { key: 'fallClusterShare', label: 'falls in a pile', nhl: null, band: [0, 0.10], unit: 'share of falls within 1 s and 2 m of another', source: 'ours: no pile-ups', season: null, verified: false },
  { key: 'maxDownSeconds', label: 'longest time down', nhl: null, band: [0.4, 2.5], unit: 's', source: 'ours: a man down is up within a couple of seconds', season: null, verified: false },
  // Task 13 rulings (controller, 2026-12-05): no band for cherryHalfShare (a forward beyond the red line with their carrier
  // in our half, loitering or not): it stays measured and printed under "Other measures (no band)". The 12% bar sits on the
  // loiter share (Task 2's ruling; the brief wrote the raw share in error).
  { key: 'cherryLoiterShare', label: 'a forward loitering beyond the red line with their carrier in our half', nhl: null, band: [0, 0.12], unit: 'share of that time', source: 'ours: forwards cover from where the play is; a forward skating back is not loitering (Task 2 ruling; Task 13 rulings, controller 2026-12-05)', season: null, verified: false },
  { key: 'cherryZoneShare', label: 'a forward beyond the red line with their carrier in our zone', nhl: null, band: [0, 0.085], unit: 'share of that time', source: 'ours: was 21.0% at the contact baseline; under 0.085 (was 0.08), read to two decimals (controller, Task 13 review rulings 2026-12-05)', season: null, verified: false },
  { key: 'cherrySpells2sPerGame', label: 'cherry-picking spells of 2 s or more', nhl: null, band: [0, 25], unit: 'per game', source: 'ours: was 102 a game at the contact baseline', season: null, verified: false },
];
