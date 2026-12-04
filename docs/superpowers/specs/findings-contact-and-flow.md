# Findings: contact and flow (after the owner watched the round-2 engine in 3D)

Research for the last section of `notes-engine-play.md` ("After watching the round-2 engine in 3D", 2026-12-04). No
engine code was changed. Numbers are from seeds 1-8 of `test/helpers.ts gameSetup` (Harbour City v Northgate, the
calibration pair), branch `engine-contact-and-flow` at `3a42926`, measured by throwaway per-tick observers run beside
`createGame`/`step` the way `test/measures.ts` does (definitions below, so they can be rebuilt as real measures).

## The short of it

1. **The carrier is in a contest or engagement 17.9% of live time** (about 10.7 minutes a game), in 893 spells a game
   (mean 0.72 s, p90 1.63 s). Counting the time the puck sits in a battle's feet, **the puck is being fought over 28.9%
   of live time.** Most of the carrier's time is the `ride` engagement (419 s a game, 719 rides), then the open-ice
   board battle (117 s, 233 battles, mean 1.42 s, p90 2.32 s).
2. **Standstill** (puck under 1 m/s, carrier or both battlers under 1 m/s) is **9.0% of live time, 324 s a game**:
   168 s in open ice, 116 s on the boards, 40 s at the net front; 76 spells a game last 1 s or more. In open ice it is
   three things in about equal parts: a ride (52 s), a carrier shielding with nobody contesting him (42 s), and the
   open-ice board battle (44 + 8 s). The owner's "comes to a standstill" is real and it is mostly open ice.
3. **A carrier in open-ice contact usually keeps skating**: of 565 contacts a game that start at 2 m/s or more, 382
   (68%) never drop under 2 m/s, 94 (17%) stop under 1 m/s. But 197 contacts a game (26%) turn into an open-ice board
   battle, a seated 1.4 s contest with its own stages, which is what reads as "they stop to have a battle".
4. **Hits** are 48.5 a game. A knockdown always knocks the puck loose (69 of 69) and the other team has it within 2 s
   72% of the time; a stagger loses it 45%, a bump 16%, an absorbed hit never. The outcome is one draw, then a pick from
   three degrees with fixed puck-loss chances (1, 0.5, 0.15): exactly the "hit animation 3" the owner describes.
5. **There is no balance, momentum exchange or wind anywhere.** Body contact (`bodies.ts resolveBodies`) only pushes
   overlapping circles apart by position; velocities are untouched unless the pair is engaged. Balance is an attribute
   used in rating sums. Energy is fatigue only. A knock-down is a timer (`downT`), a stagger is a timer
   (`state.staggered`).
6. **Cherry picking, as measured, is short and transitional, not a forward who stays up.** With the opponent's carrier
   below our circle tops, a forward of ours is beyond the red line 10.7% of the time and beyond their last man 4.6%,
   but each spell is short (mean 0.63 s, p90 1.37 s, 1.1 a game over 2 s, none over 4 s), 75% of it skating back,
   and it leads to almost nothing (1.8 passes, 1.4 shots, 0.1 goals a game). The larger, visible effect is in our own
   half generally: with their carrier anywhere in our half **a forward is beyond the red line 30.4% of the time**, in
   102 spells of 2 s or more a game, drifting back at 2.2 m/s, and in 89% of those long spells **his own target is
   beyond the red line**. The cause is in the job code: the covering forward jobs (`backcheckA/B`, `wingStrong/Weak`)
   follow their man wherever he is, including an opponent who is not in the play (section 4).
7. **Cost room**: a plain game is about 2.5 to 2.7 s here (tsx; the perf test's bar is best-of-five under 2.5 s).
   `contestTick` is 16.3% of engine time (inclusive), `engagementTick` 3.1%, `resolveBodies` 2.0%. A continuous
   contact pass that replaces the open-ice battle, the ride and the hit's staging can be paid for out of what it removes.

## 1. Measurements, seeds 1-8

### Definitions

Every tick after `game.step()`, while `phase === 'live'` (3,600 live seconds a game).

- **Carrier in a contest or engagement** (a): `state.carrierId` is set and he is a participant of any contest in
  `state.contests`, or `a`/`b` of an entry in `state.engagements`. Typed by the contest kind (a board battle split by
  `data.openIce`) or the engagement kind. A spell is a run of ticks with the same carrier so engaged. Per-kind counts
  and lengths are each contest's first to last tick in `state.contests` (keyed by id) and each engagement's first to
  last tick (keyed by pair and `sinceTick`). "Puck in a battle" adds the ticks a board battle holds the puck in the
  players' feet (`data.holdsPuck`, nobody carrying).
- **Standstill** (b): puck on the ice slower than 1 m/s, and either the carrier slower than 1 m/s, or nobody carrying
  and a board battle holding the puck with both its men (`roles.a`, `roles.b`) slower than 1 m/s. Where: on the boards
  when the puck is within 1.5 m of them (`rink.ts distToBoards`); else net front when within 6 m of a net centre and in
  front of (or within 0.5 m behind) the goal line; else open ice. A loose puck with nobody battling is not counted.
- **Open-ice contact** (c): the carrier is more than 1.5 m from the boards and not in the net-front area, and an
  opponent on his feet is within their two body radii plus 0.3 m, or the carrier is in a contest or engagement (not
  net-front). An episode is a run of 2 ticks or more with the same carrier. "Kept skating": his speed never under
  2 m/s in the episode, given he was at 2 m/s or more when it began.
- **Cherry picking** (d): a team "defends in its own zone" while the other team's carrier is below the tops of its
  end-zone circles (rx above 21.03 - 4.57 = 16.46 m, rx measured toward the net the carrier attacks). A forward (slot
  LW, C or RW, on the ice, not leaving) is beyond the red line when his own rx is above 0, beyond the last man when
  his rx is also above every opposing skater's. His job is `state.plans[i].job` that tick. Passes count when the
  receiver was in that position within the 3 s before the pass; shots and goals within the 10 s before. Two wider
  situations are added: B, their carrier anywhere in our zone; C, anywhere in our half. Regains: the tick the other
  team's carrier gives way to one of ours, with where our forwards were then.
- **Hits** (e): every `hit` event, by result and degree; "on the carrier" when the target was the carrier on the tick
  before. Follow-up within 2 s of the hit: a `turnover` with `how: 'hit'` that tick (puck knocked loose); the other team
  the next to have a carrier; else whether he still carried it 1 s later.

### Tables

Means are of the 8 games. The observers were throwaway scripts (not committed); the definitions above are complete
enough to rebuild them as measures in `test/measures.ts` (task 1 of section 3).


**(a) The carrier in a contest or engagement**

| | s1 | s2 | s3 | s4 | s5 | s6 | s7 | s8 | mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| share of live time, carrier in any contest/engagement | 17.6% | 18.0% | 17.4% | 17.6% | 19.5% | 17.2% | 17.0% | 18.6% | **17.9%** |
| share of live time, puck "in a battle" (carrier engaged, or puck held in a battle's feet) | 29.4% | 29.6% | 26.3% | 28.0% | 31.0% | 28.0% | 28.7% | 29.9% | **28.9%** |
| carrier spells (n) | 883 | 871 | 871 | 907 | 958 | 874 | 877 | 903 | **893.0** |
| carrier spell mean (s) | 0.71 | 0.74 | 0.72 | 0.69 | 0.73 | 0.70 | 0.70 | 0.74 | **0.72** |
| carrier spell p90 (s) | 1.67 | 1.73 | 1.67 | 1.67 | 1.60 | 1.60 | 1.50 | 1.60 | **1.63** |
| carrier s: ride engagement | 400 | 415 | 417 | 407 | 473 | 398 | 396 | 443 | **418.6** |
| carrier s: open-ice board battle (shielding) | 123 | 130 | 116 | 106 | 110 | 115 | 108 | 126 | **116.8** |
| carrier s: boards battle (shielding) | 51 | 52 | 35 | 62 | 56 | 49 | 52 | 42 | **49.9** |
| carrier s: poke check | 39 | 31 | 36 | 37 | 43 | 37 | 39 | 37 | **37.4** |
| carrier s: hit | 12 | 12 | 14 | 16 | 12 | 17 | 11 | 16 | **13.8** |

**(a) Each kind: count a game, mean and 90th-percentile length**

| | s1 | s2 | s3 | s4 | s5 | s6 | s7 | s8 | mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| open-ice battle on a carrier: n | 247 | 260 | 232 | 212 | 219 | 230 | 215 | 252 | **233.4** |
| open-ice battle on a carrier: mean s | 1.48 | 1.43 | 1.31 | 1.33 | 1.48 | 1.38 | 1.54 | 1.43 | **1.42** |
| open-ice battle on a carrier: p90 s | 2.33 | 2.30 | 2.30 | 2.30 | 2.40 | 2.30 | 2.33 | 2.30 | **2.32** |
| boards battle on a carrier: n | 102 | 105 | 70 | 124 | 111 | 98 | 103 | 85 | **99.8** |
| boards battle on a carrier: mean s | 1.89 | 1.93 | 1.92 | 1.92 | 1.97 | 2.11 | 2.14 | 1.99 | **1.98** |
| boards battle on a carrier: p90 s | 3.40 | 3.43 | 3.80 | 3.67 | 3.57 | 3.40 | 3.63 | 3.43 | **3.54** |
| boards battle on a loose puck: n | 15 | 9 | 12 | 7 | 14 | 9 | 10 | 15 | **11.4** |
| boards battle on a loose puck: mean s | 2.74 | 2.80 | 2.86 | 2.98 | 2.53 | 2.92 | 2.83 | 2.84 | **2.81** |
| boards battle on a loose puck: p90 s | 3.03 | 3.80 | 3.33 | 3.70 | 2.90 | 3.43 | 3.30 | 3.30 | **3.35** |
| poke check: n | 167 | 133 | 160 | 163 | 191 | 154 | 161 | 152 | **160.1** |
| poke check: mean s | 0.29 | 0.31 | 0.28 | 0.27 | 0.27 | 0.31 | 0.29 | 0.29 | **0.29** |
| poke check: p90 s | 0.33 | 0.97 | 0.30 | 0.27 | 0.27 | 0.37 | 0.33 | 0.30 | **0.39** |
| hit on the carrier: n | 43 | 42 | 56 | 51 | 37 | 54 | 34 | 48 | **45.6** |
| hit on the carrier: mean s | 0.72 | 0.72 | 0.70 | 0.75 | 0.76 | 0.74 | 0.75 | 0.77 | **0.74** |
| hit on the carrier: p90 s | 0.70 | 0.77 | 0.70 | 0.67 | 0.67 | 0.73 | 0.80 | 0.83 | **0.73** |
| net-front battle: n | 152 | 141 | 151 | 146 | 109 | 150 | 155 | 153 | **144.6** |
| net-front battle: mean s | 1.54 | 1.50 | 1.52 | 1.37 | 1.42 | 1.48 | 1.54 | 1.55 | **1.49** |
| net-front battle: p90 s | 2.40 | 2.40 | 2.40 | 2.40 | 2.40 | 2.40 | 2.40 | 2.40 | **2.40** |
| ride engagement (carrier): n | 693 | 725 | 717 | 706 | 765 | 702 | 705 | 740 | **719.1** |
| ride engagement (carrier): mean s | 0.66 | 0.66 | 0.68 | 0.69 | 0.68 | 0.67 | 0.67 | 0.70 | **0.68** |
| ride engagement (carrier): p90 s | 1.50 | 1.53 | 1.50 | 1.53 | 1.60 | 1.47 | 1.33 | 1.60 | **1.51** |
| lean engagement: n | 608 | 635 | 661 | 655 | 635 | 656 | 618 | 597 | **633.1** |
| lean engagement: mean s | 0.51 | 0.54 | 0.53 | 0.54 | 0.52 | 0.52 | 0.51 | 0.55 | **0.53** |
| lean engagement: p90 s | 0.80 | 0.80 | 0.80 | 0.80 | 0.80 | 0.80 | 0.80 | 0.90 | **0.81** |
| box-out engagement: n | 379 | 308 | 336 | 311 | 266 | 326 | 333 | 348 | **325.9** |
| box-out engagement: mean s | 0.77 | 0.78 | 0.72 | 0.86 | 0.84 | 0.75 | 0.87 | 0.89 | **0.81** |
| box-out engagement: p90 s | 1.63 | 1.80 | 1.60 | 1.87 | 1.83 | 1.60 | 1.83 | 1.67 | **1.73** |
| tie-up engagement: n | 197 | 193 | 216 | 205 | 217 | 214 | 202 | 215 | **207.4** |
| tie-up engagement: mean s | 0.91 | 0.94 | 0.87 | 1.00 | 0.92 | 0.96 | 0.97 | 0.97 | **0.94** |
| tie-up engagement: p90 s | 2.10 | 2.13 | 2.20 | 2.40 | 2.13 | 2.40 | 2.40 | 2.40 | **2.27** |
| `battle` events | 454 | 447 | 402 | 403 | 393 | 419 | 422 | 440 | **422.5** |
| `engagement` events (>= 0.3 s) | 1730 | 1721 | 1775 | 1722 | 1758 | 1735 | 1686 | 1760 | **1735.9** |
| contests started (all kinds) | 1141 | 1151 | 1161 | 1191 | 1162 | 1157 | 1144 | 1148 | **1156.9** |

**(b) Standstill: puck under 1 m/s and the carrier (or both battlers over a puck in their feet) under 1 m/s**

| | s1 | s2 | s3 | s4 | s5 | s6 | s7 | s8 | mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| on the boards (puck within 1.5 m): share of live | 3.75% | 3.40% | 2.29% | 3.39% | 3.75% | 3.21% | 3.64% | 2.31% | **3.22%** |
| on the boards (puck within 1.5 m): s | 135 | 122 | 82 | 122 | 135 | 115 | 131 | 83 | **115.6** |
| on the boards (puck within 1.5 m): spells | 219 | 195 | 160 | 229 | 238 | 197 | 214 | 178 | **203.8** |
| on the boards (puck within 1.5 m): spells 1 s or more | 46 | 44 | 21 | 43 | 46 | 38 | 43 | 24 | **38.1** |
| on the boards (puck within 1.5 m): spell mean s | 0.62 | 0.63 | 0.51 | 0.53 | 0.57 | 0.59 | 0.61 | 0.47 | **0.57** |
| on the boards (puck within 1.5 m): spell p90 s | 1.40 | 1.37 | 1.17 | 1.30 | 1.33 | 1.23 | 1.37 | 1.17 | **1.29** |
| on the boards (puck within 1.5 m): longest s | 3.5 | 5.6 | 5.8 | 3.7 | 4.0 | 3.9 | 4.0 | 3.1 | **4.2** |
| open ice: share of live | 3.96% | 5.41% | 4.55% | 4.35% | 4.63% | 5.00% | 4.59% | 4.84% | **4.67%** |
| open ice: s | 143 | 195 | 164 | 156 | 167 | 180 | 165 | 174 | **168.0** |
| open ice: spells | 566 | 637 | 542 | 563 | 587 | 594 | 588 | 611 | **586.0** |
| open ice: spells 1 s or more | 20 | 38 | 29 | 26 | 31 | 32 | 33 | 28 | **29.6** |
| open ice: spell mean s | 0.25 | 0.31 | 0.30 | 0.28 | 0.28 | 0.30 | 0.28 | 0.29 | **0.29** |
| open ice: spell p90 s | 0.50 | 0.70 | 0.60 | 0.67 | 0.67 | 0.63 | 0.57 | 0.57 | **0.61** |
| open ice: longest s | 2.6 | 2.7 | 4.5 | 3.4 | 2.6 | 4.0 | 3.6 | 3.8 | **3.4** |
| net front (within 6 m of a net, in front of the goal line): share of live | 1.29% | 1.05% | 0.97% | 1.12% | 0.68% | 0.92% | 1.17% | 1.73% | **1.12%** |
| net front (within 6 m of a net, in front of the goal line): s | 46 | 38 | 35 | 40 | 24 | 33 | 42 | 62 | **40.0** |
| net front (within 6 m of a net, in front of the goal line): spells | 164 | 128 | 139 | 108 | 94 | 120 | 136 | 176 | **133.1** |
| net front (within 6 m of a net, in front of the goal line): spells 1 s or more | 8 | 5 | 4 | 11 | 4 | 7 | 8 | 16 | **7.9** |
| net front (within 6 m of a net, in front of the goal line): spell mean s | 0.28 | 0.29 | 0.25 | 0.37 | 0.26 | 0.28 | 0.31 | 0.35 | **0.30** |
| net front (within 6 m of a net, in front of the goal line): spell p90 s | 0.57 | 0.60 | 0.57 | 1.00 | 0.53 | 0.67 | 0.67 | 0.90 | **0.69** |
| net front (within 6 m of a net, in front of the goal line): longest s | 3.0 | 2.9 | 2.0 | 5.4 | 1.7 | 2.6 | 3.5 | 3.3 | **3.1** |
| all three: share of live | 9.0% | 9.9% | 7.8% | 8.9% | 9.1% | 9.1% | 9.4% | 8.9% | **9.0%** |

**(c) A carrier in open-ice body contact (within the two radii + 0.3 m) or in a contest/engagement with an opponent, 2 ticks or more**

| | s1 | s2 | s3 | s4 | s5 | s6 | s7 | s8 | mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| episodes | 696 | 756 | 754 | 759 | 808 | 761 | 716 | 753 | **750.4** |
| moving 2 m/s or more as it began | 526 | 538 | 551 | 597 | 624 | 572 | 535 | 579 | **565.2** |
| … of those, never under 2 m/s (skated through) | 351 | 366 | 376 | 414 | 404 | 396 | 365 | 380 | **381.5** |
| … slowed to 1-2 m/s | 90 | 89 | 92 | 82 | 112 | 87 | 78 | 89 | **89.9** |
| … stopped (under 1 m/s) | 85 | 83 | 83 | 101 | 108 | 89 | 92 | 110 | **93.9** |
| episodes that became an open-ice board battle | 203 | 223 | 189 | 183 | 200 | 207 | 183 | 189 | **197.1** |
| episodes ending with him no longer the carrier (lost it, passed or shot) | 296 | 316 | 311 | 320 | 333 | 284 | 284 | 294 | **304.8** |
| mean length s | 0.87 | 0.87 | 0.88 | 0.82 | 0.93 | 0.88 | 0.85 | 0.92 | **0.88** |
| p90 length s | 2.10 | 2.17 | 2.13 | 2.10 | 2.27 | 2.10 | 2.10 | 2.27 | **2.16** |
| mean speed at the start (m/s) | 4.04 | 3.86 | 4.07 | 4.25 | 4.13 | 4.08 | 4.06 | 4.11 | **4.08** |

**(d) Cherry picking: team defending, opponent carrier below the tops of the circles (rx > 16.46)**

| | s1 | s2 | s3 | s4 | s5 | s6 | s7 | s8 | mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| time in that situation, both teams (s) | 550 | 455 | 494 | 521 | 403 | 475 | 509 | 532 | **492.4** |
| share with a forward beyond the red line | 8.4% | 9.4% | 11.9% | 9.3% | 11.6% | 12.5% | 11.0% | 11.4% | **10.7%** |
| share with a forward beyond the opponents' last man | 2.6% | 4.5% | 6.5% | 4.2% | 4.4% | 4.9% | 4.6% | 5.1% | **4.6%** |
| median depth beyond the red line (m) | 3.2 | 2.9 | 2.7 | 3.3 | 2.4 | 2.8 | 2.9 | 2.5 | **2.8** |
| passes to a forward who was beyond the red line within the last 3 s | 4 | 1 | 1 | 1 | 5 | 0 | 2 | 0 | **1.8** |
| … completed | 1 | 1 | 1 | 1 | 5 | 0 | 0 | 0 | **1.1** |
| shots by a forward who was beyond the red line within 10 s | 1 | 1 | 2 | 0 | 3 | 3 | 0 | 1 | **1.4** |
| goals by such a forward | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0.1** |
| goals (all) | 3 | 2 | 5 | 3 | 3 | 3 | 2 | 6 | **3.4** |

**(d) Spells per forward, three situations**

| | s1 | s2 | s3 | s4 | s5 | s6 | s7 | s8 | mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A (carrier below the circle tops): spells | 83 | 86 | 114 | 95 | 88 | 105 | 101 | 101 | **96.6** |
| A: mean s | 0.64 | 0.60 | 0.63 | 0.61 | 0.60 | 0.65 | 0.64 | 0.69 | **0.63** |
| A: p90 s | 1.40 | 1.27 | 1.33 | 1.30 | 1.33 | 1.50 | 1.37 | 1.43 | **1.37** |
| A: 2 s or more | 3 | 1 | 0 | 2 | 0 | 2 | 0 | 1 | **1.1** |
| A: 4 s or more | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0.0** |
| B (carrier in our zone): share with a forward beyond red | 18.4% | 19.7% | 23.6% | 19.8% | 23.5% | 21.3% | 20.1% | 21.4% | **21.0%** |
| B: beyond last man | 3.1% | 5.1% | 5.3% | 4.1% | 4.4% | 4.2% | 4.6% | 4.8% | **4.5%** |
| B: spells 2 s or more | 25 | 25 | 33 | 32 | 22 | 24 | 30 | 33 | **28.0** |
| B: 4 s or more | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | **0.1** |
| C (carrier in our half): share with a forward beyond red | 28.5% | 28.4% | 32.0% | 27.9% | 33.9% | 30.8% | 30.7% | 30.6% | **30.4%** |
| C: beyond last man | 3.1% | 4.6% | 4.8% | 3.7% | 3.9% | 3.7% | 4.4% | 4.5% | **4.1%** |
| C: spells 2 s or more | 109 | 89 | 105 | 102 | 100 | 106 | 102 | 105 | **102.2** |
| C: 4 s or more | 2 | 4 | 2 | 4 | 3 | 0 | 4 | 5 | **3.0** |
| C: mean speed back toward own net in 2 s+ spells (m/s) | 2.31 | 2.44 | 2.32 | 2.29 | 1.93 | 1.81 | 2.38 | 2.23 | **2.21** |
| regains in own zone | 241 | 241 | 259 | 257 | 262 | 257 | 259 | 254 | **253.8** |
| … with a forward beyond red and beyond the last opponent | 10 | 11 | 10 | 5 | 7 | 9 | 17 | 11 | **10.0** |
| goals after a regain in own zone | 0 | 1 | 3 | 0 | 1 | 2 | 2 | 3 | **1.5** |
| … scored by a forward who was beyond red at the regain | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0.0** |
| goals after a regain in own half | 0 | 1 | 5 | 2 | 1 | 2 | 2 | 4 | **2.1** |
| … scorer beyond red at the regain | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 1 | **0.2** |

**(e) Hits by result and degree (both teams; target the carrier / a man who had just let the puck go)**

| | s1 | s2 | s3 | s4 | s5 | s6 | s7 | s8 | mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| knockdown, on the carrier | 8 | 10 | 9 | 14 | 6 | 12 | 4 | 6 | **8.6** |
| knockdown, on the released | 0 | 3 | 1 | 1 | 1 | 2 | 1 | 2 | **1.4** |
| stagger, on the carrier | 5 | 8 | 7 | 5 | 10 | 8 | 5 | 14 | **7.8** |
| stagger, on the released | 2 | 1 | 3 | 3 | 1 | 1 | 2 | 1 | **1.8** |
| bump, on the carrier | 12 | 7 | 12 | 12 | 4 | 11 | 10 | 6 | **9.2** |
| bump, on the released | 1 | 2 | 6 | 2 | 2 | 1 | 1 | 1 | **2.0** |
| absorbed, on the carrier | 13 | 13 | 16 | 14 | 14 | 16 | 10 | 16 | **14.0** |
| absorbed, on the released | 2 | 2 | 6 | 2 | 1 | 1 | 2 | 4 | **2.5** |
| bounced, on the carrier | 1 | 1 | 3 | 0 | 0 | 2 | 3 | 0 | **1.2** |
| all hits | 44 | 47 | 63 | 53 | 39 | 54 | 38 | 50 | **48.5** |

**(e) What follows a hit on the carrier, totals over the 8 games (within 2 s: the puck knocked off him; the other team next to carry it; else whether he still had it 1 s later)**

| result | n | puck knocked loose | other team gets it within 2 s | nothing: he kept it | nothing: his team moved it on |
|---|---:|---:|---:|---:|---:|
| knockdown | 69 | 69 (100%) | 50 (72%) | 0 (0%) | 0 (0%) |
| stagger | 62 | 28 (45%) | 11 (18%) | 24 (39%) | 7 (11%) |
| bump | 74 | 12 (16%) | 9 (12%) | 45 (61%) | 16 (22%) |
| absorbed | 112 | 0 (0%) | 7 (6%) | 85 (76%) | 20 (18%) |
| bounced | 10 | 0 (0%) | 1 (10%) | 8 (80%) | 1 (10%) |

Turnover events a game (both teams): deflected 77.4, battle 67.6, intercepted 60.4, pokeLoose 29.9, battleLoose 24.4, poke 17.6, hit 13.6.

**(b) Standstill by what is going on (s a game, mean of the 8)**

| cause | boards | open ice | net front | total |
|---|---:|---:|---:|---:|
| carrier in a `ride` engagement | 25 | 52 | 9 | 86 |
| carrier shielding (plan `protect`), no contest or engagement | 24 | 42 | 15 | 80 |
| open-ice board battle, carrier shielding (`protect` stage) | 1 | 44 | 11 | 56 |
| boards battle, puck in their feet | 44 | 5 | 0 | 49 |
| carrier, other plan, no contest | 3 | 14 | 3 | 20 |
| boards battle, carrier shielding | 18 | 0 | 0 | 18 |
| open-ice board battle, puck in their feet | 0 | 8 | 2 | 10 |
| poke check and the rest | 0 | 3 | 0 | 4 |
| **all** | **116** | **168** | **40** | **324** |

**(d) Who the forwards beyond the red line are (share of forward-ticks, all 8 games)**

- Situation A (their carrier below our circle tops): job `wingStrong` 63%, `wingWeak` 25%, `dzCentre` 9%, `stretch`
  3%; committed phase `dzone` 97%, `breakout` 3%; time since that team's committed phase last changed: under 1 s 30%,
  1-3 s 62%, over 3 s 8%; effort `sprint` 79%; moving back toward his own net over 4 m/s 42%, 1-4 m/s 33%, idle 12%,
  moving away 13%; his target beyond the red line 47%; the man he marks: an opposing defenceman 68% (beyond the red
  line himself 40%), a forward 21%, nobody 11%. Beyond the last man: `wingStrong` 56%, `wingWeak` 33%, `stretch` 6%.
  Nobody on a line change (`change`, `leaving`) shows up in more than 1%.
- Situation C (their carrier anywhere in our half), the 818 spells of 2 s or more over the 8 games, by the job held
  most of the spell: `backcheckB` 322, `wingStrong` 223, `backcheckA` 182, `wingWeak` 63, `dzCentre` 24, `f1` 4; his
  target beyond the red line for most of the spell in 731 of them (89%).

**(e) context**: `battle` events 422 a game (233 of them open-ice board battles started on a carrier), engagements
1,736 a game (0.3 s or more), contests started 1,157 a game (445 loose-puck races, 160 poke checks, 145 net-front
battles, 344 board battles, 46 hits). Box-score takeaways 30 a game (both teams).

## 2. How contact works in the code today

Paths are under `packages/engine/src/` unless given in full. Line numbers at `3a42926`.

### Order of a live tick

`game.ts:602-614 liveTick`: bench, jobs (`assignJobs`), carrier and plan decisions (`brainTick`), **contests**
(`contestTick`: advance running ones, then ask every free skater each kind's trigger), **engagements**
(`engagementTick`), then `moveSkaters` (`game.ts:351-391`: each skater's `speedCap` is cut by a stagger
(`staggerCap`, line 371-373) and by his engagement tie (`engageSpeedFactor`, line 375), `stepSkater`, then
`resolveBodies` at line 385, then boards and nets), then goalies, then the puck.

### Engagements (`engagements.ts`, `engage-state.ts`)

- What starts one (`engagements.ts:94-138 engagementTick`): two opposing free skaters whose centres are within their
  radii plus `TUNING.engage.contact` (0.15 m) and whose speed across the line between them is under `maxRelSpeed`
  (2.4 * SPEED_SCALE, about 2.7 m/s), not on a 0.6 s "just got loose" cooldown. Each starts tied up 0.3.
- Kind (`kindOf`, 65-77): `ride` if either has the puck, `boxOut` within 6 m of a net, `tieUp` if one marks the other,
  else `lean`.
- A draw every 0.4 s (`stepEngagement`, 169-209; `engageChance`, 55-59 = `winProb` of strength .35 / balance .3 /
  compete .35 with energy, form and morale, plus mass difference / 4, plus 5 for inside position). The loser's tie
  rises 0.3, the winner's falls 0.2; two wins in a row take inside position. It ends when one wins a draw with tie
  under 0.15 while his target is over 3 m away (`foughtThrough` / `spunOff`), on a job change and separation, on
  1 m of separation, a contest, a fall, or the whistle.
- Effect: speed cap times `1 - 0.5 * tie` (`engage-state.ts:30 engageSpeedFactor`); pass reception, shot value, tips
  and loose-puck reach cut by the tie (`tiedChance`, `pickupReachOf`, 35-51); in `bodies.ts hold` (84-125) the pair
  stops each other along the line between them, may not slide round each other, and a tied man keeps only `1 - tie`
  of his speed away from the other.
- Tuning `tuning.ts:955-960`. The carrier is never steered by an engagement: a `ride` slows and limits him.

### Contests (`contests/core.ts`)

- `winProb` (`core.ts:84-86`): logistic on a rating edge, 24 points per unit of log-odds, clamped to [0.1, 0.9].
  `effective` (99-105): weighted attributes, -8 at energy 0, form, morale, chemistry; `contestRating` adds the team's
  jump on the night.
- `contestTick` (235-278): advances each contest (`update` returns a result once over; `applyResult` gives the puck to
  the winner or knocks it loose, 191-209), then asks each free skater the triggers in order hit, poke check, board
  battle, net front, loose race (216-219). A contest steers every participant not in its `freeIds`.

### Board battle, incl. the open-ice flag (`contests/board-battle.ts`)

- Trigger along the boards (126-145): puck within 1.2 m of the boards, slower than 6 m/s, a skater of each side within
  2 m of it (a carrier is one of the two). Open ice (`openIceCarrier` 225-238, `onHim` 241-248, `openIceTrigger`
  254-267): a carrier whose plan is `protect`, more than 1.2 m off the boards, moving under 1.2 m/s, with an opponent
  in body contact (radii + 0.3 m) or engaged with him. Starts with `data.openIce = true` (start, line 158).
- Stages: `protect` 0.5 s (`protect`, 449-480: one roll, carrier's strength/hands/balance plus mass/4 - 3 against the
  other's stick/strength/compete; he keeps it and the contest ends, or the puck goes "into their feet",
  `intoFeet` 320-337, held there by `holdPuck` 348-384 with nobody able to touch it), `arrive` 0.3-0.8 s (495-516),
  `pin` 0.8-1.6 s of shove draws every 0.2 s, boards only (518-534), `dig` at least 1 s of stick draws 0.5-0.62 s
  apart (536-562; in open ice the last round decides after two), `resolve` 0.3 s (`finish` 585-640: clean win 75% on
  his stick, by support a pass, else it squirts). Speed caps 0.4 / 0.3 while shoving and digging (64-65); `steer`
  (662-735) puts every steered man on a spot. A stripped open-ice battle cannot be shorter than about 2.1 s
  (0.5 + 0.3 + 1.0 + 0.3), which is the measured p90 (2.32 s).
- What feeds it: the carrier's valuation chooses `protect` under pressure (`options.ts:729-740`, with
  `openIceKeep`, board-battle.ts 279-301, as the keep chance), the brain then holds him at `protectSpeedCap` 0.4,
  stepping 2 m away from the nearest opponent (`brain.ts:265-287`, `tuning.ts:95-96`), and the defender who has the
  carrier closes to 0.7 m on a shielding carrier (`job-targets.ts:824-860 takeCarrier`, `openIce.pressGap`,
  `tuning.ts:893`) so that the battle can start. That loop is the open-ice standstill.

### Hit (`contests/hit.ts`)

- Trigger (122-131): an opponent with the puck (or who let it go 0.3 s ago) within 1.8 m, closed on faster than
  7.2 * SPEED_SCALE m/s; once per 10 s per hitter a draw against `tendencies.hit * aggression / 100`.
- Stages: `close` up to 1.2 s (the hitter steered through the target, `steerHitter` 99-106), `impact` 0.15 s,
  `recover` 0.4 s (0.8 after a miss) at 0.3 of top speed.
- The outcome (`resolveImpact`, 219-278): one draw against `hitChance` (59-66: half the hitter's checking/strength/
  balance less the target's balance/strength/poise, plus momentum (hitter mass * closing - target mass * 2.27) / 56.9,
  via `winProb`). Won: a second and third draw pick the **degree** from `hitDegreeChances` (200-205: logistic of
  closing speed, mass difference, the target's balance, whether he saw it (within 100 degrees of his facing) and the
  margin of the first draw). Then fixed effects:
  - knockdown: `downT` 0.6-1.4 s (no control), pushed by the closing speed times the hitter's mass share; the puck
    always comes loose;
  - stagger: velocity times 0.6, an entry in `state.staggered` capping him at 0.4 of top speed for 0.5 s; puck loose
    with chance 0.5;
  - bump: 0.3 of the push; puck loose with chance 0.15;
  - lost (absorbed): 0.3 of the push to the target, the hitter's speed times 0.3, or with a small chance he bounces off
    and goes down 0.5 s.
  The hitter's speed is cut to 0.4 on a landed hit. Tuning `tuning.ts:799-843`. Knocked speed capped at 11.4 m/s
  (`knock`, 286-291).

### Poke check (`contests/poke-check.ts`) and net front (`contests/net-front.ts`)

- Poke (77-99 trigger: a defender 0.9-1.6 m from the puck, in front of or beside the carrier, a draw against his
  attempt chance once per 1.5 s; `reach` 0.15-0.25 s, `roll` 162-167: stick against hands with the carrier +12,
  take or knock loose half and half, else kept or the checker "beaten" for 0.7 s at half speed). It does not stop the
  carrier (he is in `freeIds`). Mean 0.29 s.
- Net front (55-120): an attacking forward at his net-front spot with a defender within 1.5 m; a round every 1.2 s
  (strength/balance/compete plus mass), the winner screens or ties up the stick for 1.2 s, then it ends. Mean 1.49 s.
  It never holds the puck.

### Balance, energy and bodies today

- **Balance** is only an attribute (`attributes.ts`), summed into ratings: engagement draws, the board-battle protect
  and pin draws, the hit's brace and degree, the loose race. No skater has a balance state.
- **Energy** (`SkaterState.energy`, `types.ts:202`) is fatigue: drained by effort (`bench.ts:69-81`), restored on the
  bench; it costs up to 8 rating points (`effective`) and up to 15% of top speed and acceleration below 0.5
  (`skating.ts:70`). Contact never touches it. Nothing is "winded".
- **Falls** are a timer: `downT` (`types.ts:206`), set only by a knockdown or a bounced hitter; while down he glides
  to a stop (`skating.ts:114-117`). **Stagger** is a timer list (`state.staggered`, `types.ts:461`).
- **Mass and size**: `movementOf` (`skating.ts:68-82`): mass = weight + 9 kg, radius 0.38 + 0.002 per kg over 85.
  Turning is limited by `turnRate` and by how hard his edges carve; facing only changes by his own steering.
- **Collisions** (`bodies.ts:33-77 resolveBodies`): one pass over all pairs after everyone has moved; overlapping
  circles are pushed apart along the line between centres, the lighter man further. **Velocities are not changed**:
  a man who skates into another keeps his speed and is simply placed at contact (the closing speed is returned but
  unused by play). Only engaged pairs exchange momentum (`hold`, 84-125). Goalies are solid walls (134-171).

### What the recording gives the viewer for contact

The viewer records a game by running the engine once (`apps/viewer/src/playback.ts:49-71 record`): a deep-copied
`GameState` every 5 s, the full event log, and the cut ticks; playback restores the nearest snapshot and steps the
engine, so every tick's full state is available. For contact it reads:

- the contests (`state.contests`: kind, stage, stage time, roles, `data.degree`, `data.openIce`), the `hit`, `battle`,
  `contestStart`/`contestEnd` events, each skater's `downT` and velocity, and `state.engagements`;
- `apps/viewer/src/overlays/contact.ts` draws pokes, hits and falls from the hit contest's stages and result, scaled
  by a fixed size per degree (`degreeKnock`/`degreeHold`, 544-551), and keeps bodies from overlapping (its body pass);
  `battles.ts` draws the board battle's stances by stage and role; `engage.ts` draws the lean of an engagement.

So a hit is drawn as one of three sizes of one reaction, a battle as a sequence of set stances. There is no per-body
quantity (lean, twist, balance) for the viewer to draw from.

## 3. A continuous contact model: sketch and cost

Not code. The aim is the owner's: who ran into whom, how fast, where on the body, and how strong and balanced each
is decide continuous amounts (how far each is knocked off line, how much he turns, balance lost, whether the puck
stays on his blade, wind lost); a fall is balance reaching zero; the carrier keeps playing through contact; the seated
battle stays only where hockey has it.

### State (all plain numbers, in `GameState`, resumable)

Per skater (`SkaterState`), four additions:

| field | range | meaning | recovers |
|---|---|---|---|
| `bal` | 1 down to below 0 | balance reserve: 1 set and square, 0 falling | toward 1 at a rate from balance and agility, slower at speed and in a hard turn, faster gliding |
| `spin` | rad/s, signed | turning the body did not choose (a shoulder clipped, a glancing hit) | decays by edge grip each tick; his steering works against it |
| `wind` | 0 to 1 | breath: knocked out of him by a heavy hit to chest or back | toward 1 at a rate from fortitude/stamina; low wind caps effort and acceleration (no timer) |
| `jolt` | {x, y} m/s | the last contact's velocity change, decaying in about 0.3 s | for the viewer's lean and stumble; also feeds `bal` recovery (a man still lurching does not regain balance) |

In `GameState`, one list `contacts: { a, b, sinceTick, u, drive }[]` for pairs in body contact now: the contact's one
parity draw `u` (made at onset, kept so a sustained contact does not re-draw every tick) and who is driving. It
replaces `state.staggered` and the `ride` and `lean` engagements, and is cleared at a whistle like engagements are.
`downT` stays: it is set when `bal` drops below 0, for a time from how far below (0.5 to 1.5 s), so a fall is balance
reaching zero rather than a picked outcome. Today's `staggered` list, `HitDegree` and `ContestData.hit` go.

### Resolving a contact (in the existing pair loop of `bodies.ts resolveBodies`)

At onset (a pair newly overlapping with closing speed `vc` above about 0.5 m/s along the line between centres `n`):

1. **Where it lands**, for each man: the angle `th` between his facing and the direction to the other. Continuous
   weights rather than names: front `cos th` (chest), side `|sin th|` (shoulder and hip), back `max(0, -cos th)`;
   whether it is on his stick side (puck side). The weights scale everything below (a hit in the back costs most
   balance; a hit on the shoulder turns him most; a chest-on hit he saw costs least balance, most wind).
2. **Brace**, for each, 0 to 1: he saw it (front weight), he is set (`bal`), and he is not on one edge (speed share,
   how hard he is turning). A braced man counts heavier: effective mass `m * (0.6 + 0.4 * brace)` plus a strength
   term (a strong, set man is anchored to the ice).
3. **One parity draw**: `p = winProb(edge)` with the edge built as `hitChance` builds it now (checking/strength/balance
   against balance/strength/poise, momentum term, badges, team jump), `u` drawn once, margin `p - u`. The man on top of
   the draw takes the small end of the amounts below and the other the large end: amounts are scaled by
   `1 -/+ k * |margin|`, as today's degree is shaded by the margin. Because `winProb` is clamped to [0.1, 0.9] the
   stronger man comes off worse at least 1 time in 10.
4. **Impulse**: `J = (1 + e) * vc / (1/mA + 1/mB)` with the effective masses and a small restitution (e about 0.15),
   plus the hitter's leg drive while he drives through (a man finishing a check pushes for a few ticks).
   - **Deflection**: each man's velocity changes by `J / m` along `n` (real momentum exchange; today only engaged
     pairs exchange any). Capped as `knock` caps it now.
   - **Turn**: `spin += J * lever * side * front / I` (I about `m * 0.3^2`): a shoulder hit (side and front both
     large) spins him; dead centre on the chest or the back does not; a glancing contact adds friction spin from the
     sliding speed across `n`.
   - **Balance lost**: `dBal = (J / m) / vRef * zone * (1 - 0.5 * brace) * attr * marginScale`, zone about 0.7 chest,
     1.0 shoulder, 1.3 hip, 1.6 back; `attr` falls with his balance attribute (about 1.3 at 0, 0.7 at 100).
   - **Wind lost**: chest and back weight times `J` above a threshold, cut by strength and fortitude.
5. **The puck** (carrier only): one more draw. Keep chance `winProb(hands + points for bal after - points for the jar)`
   where the jar comes from `J`, the zone, a hit on his stick side, and his `spin` (a man spun round loses the blade);
   loose velocity is his velocity after the contact plus a push along `n`. Parity-clamped like every contest.
6. **Events**: a `contact` event at onset with both ids, `n`, each man's zone weights, `J`, `dBal`, `dSpin`, `dWind`,
   fell, puck kept. The box-score hit is a contact the hitter drove into, over an impulse threshold. A loose puck from
   it is a `turnover` (how `hit`) as now.

While a pair stays in contact (the old `ride` and `lean`):

- Each man pushes along `n` with a force from strength and compete, times his `bal` (an off-balance man cannot push);
  the net force moves the pair; the man out-pushed loses a little `bal` per tick and the other regains.
- The carrier keeps steering. His speed falls only by what the other man's mass and push do to him and by his own
  `bal` (low balance cuts his acceleration and turning in `stepSkater`), so he can skate through a check, be ridden off
  his line, spin off it (the spin from the contact plus his own turn), or have the puck jarred off.
- No draw per tick: his **control** of the puck runs down under contact at a rate from the other man's push and stick
  side, and back up when free; the puck comes off when control falls under the threshold drawn once at onset (`u`).
  Deterministic, continuous, one draw per contact.

### What it replaces and what stays

| today | becomes |
|---|---|
| hit contest stages `close` / `impact` / `recover`, the degree draw, `staggered`, the bounce (`contests/hit.ts`) | the hitter's decision and steering stay (trigger, `steerHitter`, as a plan "finish the check", no contest); the outcome is the contact resolver; `HitDegree` and the stagger cap go |
| open-ice board battle (`board-battle.ts` `openIce` paths: `openIceCarrier`, `onHim`, `openIceTrigger`, `openIceKeep`, the open-ice branches of `protect`/`arrive`/`dig`/`finish`/`steer`; `TUNING.boardBattle.openIce`; `takeCarrier`'s 0.7 m press on a shielding carrier) | gone: a shielding carrier in open ice is in body contact; the puck comes off or it does not |
| `ride` and `lean` engagements | sustained contact (push forces, control running down) |
| `protect` as a near-stop (speed cap 0.4, stepping off the nearest man) | a moving shield: he keeps his feet going with his body between the puck and the man, at a speed his `bal` allows |
| knockdown as a timer chosen by a draw | `downT` when `bal` goes below 0 |
| **stays**: board battle along the boards (pin and dig), shortened: `protect` 0.5 to about 0.3 s, `arrive` 0.3-0.8 to about 0.2-0.5 s, `DIG_MIN` 1 to about 0.5 s, `resolve` 0.3 to about 0.15 s (mean 1.98 s today, about 1.2 s aimed) | |
| **stays**: net-front battle (it never holds the puck), `boxOut` and `tieUp` engagements (off the puck), poke check (0.29 s, the carrier is not steered; a lunging poke could cost the checker `bal` instead of the 0.7 s `beaten` stage), loose-puck race | |

The contact model also gives the planned injury model (`notes-engine-play.md`, 2026-11-23) its mechanism for free:
where it landed, how hard, whether near the boards.

### What the viewer would need recorded

Nothing new in the recording mechanism: playback re-steps the engine, so the four per-skater numbers and `contacts`
are there every tick; the `contact` event marks the moment of impact with its geometry. The overlays change:
`contact.ts`'s hit, knock and fall overlays draw lean from `jolt` and `1 - bal`, twist from `spin`, stumble steps
while `bal` is low and he is moving, arms out for balance under about 0.5, the fall in the direction of `n` when
`downT` is set by a contact; the degree table (`degreeKnock`, `degreeHold`) goes. `battles.ts` loses its open-ice
paths. `engage.ts` draws the remaining engagements and sustained contacts from the push and `bal`. The viewer still
decides nothing.

### Main risks

1. **Calibration moves everything**: takeaways (twice the NHL's per the notes), turnovers by kind (battles 92 a game,
   pokes 47, hits 14 today), possession time, shots, hits (48.5 a game today). The scorecard, the golden fingerprints
   and the measures built on battles (`battleWinnerCameAway`, `knockdownShare`) all have to be re-baselined.
2. **Parity**: physics favours mass every time unless the draw scales the amounts. Keep the per-contact `winProb` draw
   and re-run the Task 12 style-pair check (no pair over about 0.75 of contacts "won").
3. **Feedback loops**: low balance makes a man slow, slow men get run into, men fall in piles; spin can fight steering
   and oscillate. Needs damping and caps, and a guard measure on falls (about 10 knockdowns a game today).
4. **The carrier's mind**: `options.ts` values `protect` with `openIceKeep` and carries and passes under pressure with
   the old contests' odds. It needs a cheap closed-form keep estimate from the same formula (expected margin 0), or
   the carrier will walk into contact he cannot win.
5. **Determinism and resume**: pairs resolved in skater-index order as now; `u` stored in `contacts`; only `dmath`
   functions (the resolver needs `sqrt`, which is safe, and no trig beyond `datan2`/`dcos`/`dsin` for zones);
   `contacts` cleared and restored with the rest of the state (resume test).
6. **Viewer rework** is the largest single piece: `contact.ts` is built round the hit contest's stages.
7. **Tests**: `test/contests/hit.test.ts`, `test/contests/open-ice-battle.test.ts`, `test/engagements.test.ts`,
   `test/bodies.test.ts` and the measures on battles and knockdowns are rewritten, not patched.

### Cost

Measured profile of three games (tsx, `--cpu-prof`, engine files only): `assignJobs` 26.8% inclusive, `moveSkaters`
22.8% (of which `stepSkater` 16.4%, `resolveBodies` 2.0%), **`contestTick` 16.3%** (mostly asking triggers every
tick), `brainTick` 9.9%, `engagementTick` 3.1%. The resolver runs inside a pair loop that already exists (about 66
pairs a tick, most rejected by a squared-distance test); a contact onset costs a few dozen flops, one or two RNG draws
and two `datan2`; there are about 750 carrier contacts a game and the off-puck contacts behind the 1,700 engagements, so the work is small.
Removing the open-ice trigger (asked of every free skater every tick), the ride draws and the hit's staging should pay
for it. The budget for this work: at most +3% on the perf test's reference ratio, measured before the calibration task.

### Task list, in build order (S under a day, M one to three days, L more)

1. **Measures first** (S): add the carrier-in-contest share, standstill by place, open-ice contact outcome, hit
   follow-ups and the cherry-picking measures of section 1 to `test/measures.ts` and the scorecard, with today's
   values as the baseline.
2. **State** (S): `bal`, `spin`, `wind`, `jolt` on `SkaterState`, `contacts` on `GameState`; initial values, resets
   at whistles and changes, `validate.ts`, the resume test.
3. **Body dynamics** (M): in `skating.ts`, spin integrated into facing with edge-grip decay, balance and wind recovery,
   low balance cutting acceleration and turning, low wind capping effort. Replaces `staggerCap`.
4. **Contact resolver** (M-L): in `bodies.ts`, onset impulse, zones, brace, the parity draw, deflection, spin, balance,
   wind, the fall, the `contact` event. Unit tests on symmetric and head-on cases, mass and balance monotonic, parity.
5. **The puck in contact** (M): control, the drawn threshold, loose velocity, turnovers and box-score credit.
6. **Sustained contact** (M): push forces and control decay; remove the `ride` and `lean` engagements.
7. **Hits as intent** (M): keep the trigger and the steering, drop the contest stages, degrees, stagger and bounce;
   the `hit` event from the resolver.
8. **No open-ice battle** (M): remove the open-ice paths of the board battle and `takeCarrier`'s press; `protect`
   becomes a moving shield; the carrier's keep estimate in `options.ts` from the contact model.
9. **Shorter boards battle** (S): the stage lengths above; check the net-front round.
10. **Calibrate** (L): scorecard bands, parity pairs, falls, takeaways, golden update.
11. **Viewer** (L): overlays from `bal`, `spin`, `jolt`, `contacts` and the `contact` event; remove the degree path and
    the open-ice battle drawing.
12. **Perf pass** (S).

## 4. Cherry picking: the cause and the smallest fix

### What the numbers say

Nobody is deliberately left up the ice: no job sends a forward forward while his team defends (`jobs.ts:157-159`:
`dzone` hands out `dCorner, dNet, dzCentre, wingStrong, wingWeak`; `neutralDefence` `f1, dGapStrong, dGapWeak,
backcheckA, backcheckB`), line changes are under 1% of it, and the strict case (their carrier below our circle tops)
is short and transitional: 92% of it within 3 s of the team's committed phase changing (the 0.5 s phase delay,
`commit.ts:90-103` and `tuning.ts:150`, plus the time to skate back), three quarters of it skating back. It leads to almost nothing
(0.1 goals a game; no goal in 8 games after an own-zone regain was scored by a forward who was beyond the red line).

What the owner sees is the wider case: with their carrier in our half, one of our forwards is beyond the red line
30.4% of the time, in about 100 spells of 2 s or more a game, drifting back at 2.2 m/s, **with his own target beyond
the red line** in 89% of those spells. He is not slow to come back; he is told to be there.

### The cause, in the job code

The covering forward jobs follow a man wherever that man is, with no limit on where that puts the forward:

- `wingStrong` / `wingWeak` (own zone) cover the opposing **point men**, `pointMen` (`job-targets.ts:238-263`): the
  opposing defencemen, wherever they are. The spot is `coverSpot` (`job-targets.ts:494-515`): from the mark toward the
  puck by the cover gap (up to 5 m, `coverGap` 518-522), shaded goal-side. While the opposing defencemen are still in
  their own half (they come up late: their phase changes 0.5 s after the puck goes in, and they skate up from there), the
  winger's spot is in their half too: beyond our red line. Called from `jobWantOwn` (`job-targets.ts:1120-1124`) via
  `cover` (883-897).
- `backcheckA` / `backcheckB` (neutral zone defence) cover `backMan(state, side, 0 | 1)` (`job-targets.ts:309-323`): the
  two opponents deepest toward our net other than the carrier and the widest weak-side man. When their carrier is
  through the neutral zone with nobody beside him, those two are men behind the play (a trailing forward or a
  defenceman still at his own line), and the backchecker's spot is next to him (`job-targets.ts:1073-1078`).
- `stickyMark` (529-549) keeps the man once taken, so the forward stays with him until another rule moves him.

Checked directly (seeds 1-4, their carrier in our half, our forwards beyond the red line on these four jobs): the man
he marks is himself beyond our red line in 84% of those forward-ticks and more than 6 m above the puck in 87%; he is an
opposing forward 55% of the time and a defenceman 44%. That is the "hanging up the ice" look: a forward gliding near
the red line beside an opponent who is not in the play, while his own team defends.

### The smallest principled fix

One rule in one place, in `cover` (`job-targets.ts:883-897`), for the forwards' covering jobs only (`backcheckA`,
`backcheckB`, `wingStrong`, `wingWeak`, `dzCentre`; not `dGapWeak`, a defenceman's): **a forward covers his man only
from where the play is.** After `coverSpot`, clamp the spot's rx (his own attack frame):

- own-zone jobs (`wingStrong`, `wingWeak`, `dzCentre`): at most his own blue line less a metre (rx -8.6). A winger
  covers his point from inside his zone and meets the point man when he comes to the line; he does not follow him up
  the ice;
- backcheck jobs: at most the puck's rx plus a slack (a new `TUNING.cover.abovePuck`, about 8 m). A backchecker comes
  back above the puck and takes his trailer when the trailer arrives.

He keeps the man as his mark (`markId`, `follow: 'man'`, `stickyMark` unchanged), so he picks him up as soon as that
man comes into the play, and the shadow-lane and carrier-taker overrides in `jobWant` are unchanged. The own-zone cap
is deliberately the blue line, not "near the puck": capping the wingers relative to a deep puck would collapse the
box and give up the points.

About ten lines and one tuning value. Measure before and after (the section 1 cherry measures): the share with a
forward beyond the red line while their carrier is in our half (30.4% now) and in our zone (21.0%), spells of 2 s or
more (102 a game), own-zone regains with a forward beyond their last man (10 a game), and guard the attack: rush
attempts, breakout passes completed, odd-man rushes, and the point-shot measures (wingers who no longer stand on the
points may give up more point shots).

The owner's proposed "backcheck job with a man to pick up" already exists (`backcheckA`/`backcheckB`, the
`MARKING` set, `job-targets.ts:123`); what is missing is the limit on where picking him up may take the forward.
