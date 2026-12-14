# Easier to Use: Team Logos and Swipe Back Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The 32 teams show their real logos wherever a team appears, and a two-finger sideways swipe on a trackpad (or a swipe in from a phone's left edge) goes back to the screen before, with a slide.

**Architecture:** Page only (`apps/game`). The logos are the SVG files already in `apps/game/assets/logos/dark/` (for the game's dark screens), inlined into the single file at build time and drawn by one helper that every team chip goes through. The page keeps its own trail of screens (the host does not let the browser's own back work on the game's pages) and one gesture module turns a sideways wheel gesture, an edge swipe or Alt + arrow into a step along the trail.

**Tech Stack:** TypeScript strict, Vite (`import.meta.glob` with `?raw`), vite-plugin-singlefile, vitest (jsdom), Playwright with the pre-installed Chromium.

**Spec:** `docs/superpowers/specs/notes-screens.md`, section "Easier to use (owner, 2026-12-14)" and the two logo lines after it. Read `docs/superpowers/the-point.md` first.

## Global Constraints

- Page only: nothing under `packages/` changes. The league's pinned results cannot move.
- The owner: "a two fingered swipe should bring me back to the page i was at before, with a swipre animation"; "i also want the actual team logos in the game"; "take them from online". The logo files are in the repository already; nothing is downloaded by this plan and no request leaves the page at run time (the single file makes no network requests).
- No sentence on a screen explains the screen. Marks over words.
- Every word a person reads says "team", never "club" (identifiers in code stay).
- The single file stays under 16 MB and every page still has no sideways scroll at 390 and 1280.
- An expansion team, or any team with no logo file, keeps the coloured chip it has today.
- Reduced motion (`prefers-reduced-motion: reduce`): no slide; the step still happens.
- Builders never change an existing test's numeric bar.

## Review Focus

1. A sideways scroll that belongs to something else (a wide table, the home boards, the Lines page boards): the gesture must not fire while the thing under the pointer can still scroll that way. Test in Task 2.
2. The host refuses to change the address (`stuck` in `boot.ts`): back and forward must work from the page's own trail, not from `history`. Test in Task 2.
3. A redraw of the same screen (after a sim) must not add a step to the trail; a redirect (no game → New game) must not leave a dead step. Test in Task 2.
4. A team chip inside a link, a table cell and a heading: the logo must not change the row height of the standings or the schedule at 390. Check in Task 1 with screenshots.
5. A loaded save with a 33rd team, and a team id with no file: the coloured chip, no broken image. Test in Task 1.

---

### Task 1: Team logos

**Files:**
- Create: `apps/game/src/ui/logos.ts`, `apps/game/src/ui/logos.test.ts`
- Modify: `apps/game/src/ui/dom.ts` (`chip`), `apps/game/index.html` (CSS), `apps/game/src/vite-env.d.ts` or the tsconfig types if `import.meta.glob` needs them; page tests that assert a chip's text.

**Interfaces:**
- Produces:

```ts
// logos.ts
export function logoOf(id: string): string | null;          // a data: URI (image/svg+xml) for a team id with a file in assets/logos/dark, else null; built once
export function logoMark(id: string, size?: 's' | 'm' | 'l'): HTMLElement | null;   // <img class="logo logo-s|m|l" alt=""> or null
// dom.ts
export function chip(id: string): HTMLElement;              // as today when there is no logo; with one: <span class="chip has-logo" title="{team name}"><img class="logo logo-s" alt="">{id}</span>, no background colour
```

**Rules:**
- `logos.ts` loads the files with `import.meta.glob('../../assets/logos/dark/*.svg', { query: '?raw', import: 'default', eager: true })`, keys them by file name without `.svg`, and makes each data URI with `encodeURIComponent` (not base64).
- Sizes: `s` 22 px wide by 15 px high (lists, tables, tickers), `m` 36 by 24 (headings such as a box score's two teams and the team page), `l` 96 by 64 (the home page's own team). `object-fit: contain`. The three-letter code stays beside the small logo in lists (muted, the chip's own type size) so rows still read at a glance; headings with the team's name show the logo and the name, no code.
- `chip` keeps its `title` (the team's name) and the image has `alt=""` (the code or name beside it is the label).
- The home page's own team, the team page's heading and the box score's two team headings show the `m` or `l` mark beside the name; find them through `clubLink(id, true)` and the brand in `ui/nav.ts`.
- Nothing else changes: links, classes used by tests (`chip`, `clink`), and sorting by team stay as they are.

- [ ] **Step 1: Write the failing tests** (`logos.test.ts`): `logoOf('VAN')` is a `data:image/svg+xml,` URI and `logoOf('XXX')` is null; all 32 ids of `packages/data/league.json` have one; `chip('VAN')` has class `has-logo`, an `img.logo-s` with `alt=""`, the text `VAN` and the title of the team's name, and no inline background; `chip('XXX')` is the coloured chip as before; `clubLink('VAN', true)` holds the logo and the name.
- [ ] **Step 2: Run** `cd apps/game && npx vitest run src/ui/logos.test.ts` — expect FAIL (no module).
- [ ] **Step 3: Write `logos.ts`, change `chip`, add the CSS** (`.logo`, `.logo-s|m|l`, `.chip.has-logo { background: none; color: var(--muted); padding: 0; display: inline-flex; align-items: center; gap: 5px; }`).
- [ ] **Step 4: Run the whole page suite and `npm run typecheck`;** fix page tests that asserted a chip's exact markup (not their numeric bars).
- [ ] **Step 5: Build the single file** (`npm -w apps/game run build:single`), report its size, and take screenshots at 1280 and 390 of Home, Standings, Schedule, a box score and the Draft page; no sideways scroll; row heights of Standings unchanged at 390 (measure one row before and after).
- [ ] **Step 6: Commit** (`Team logos wherever a team appears`).

### Task 2: The trail and the swipe back

**Files:**
- Create: `apps/game/src/trail.ts`, `apps/game/src/trail.test.ts`, `apps/game/src/ui/back-gesture.ts`, `apps/game/src/ui/back-gesture.test.ts`
- Modify: `apps/game/src/boot.ts` (record each screen drawn; step along the trail; the slide), `apps/game/index.html` (the slide's CSS)

**Interfaces:**
- Produces:

```ts
// trail.ts — pure
export type Trail = { list: { where: string; scroll: number }[]; at: number };
export const emptyTrail = (): Trail => ({ list: [], at: -1 });
export function visit(t: Trail, where: string): Trail;        // a new screen: drops anything ahead of `at`, appends, caps the list at 50; the same `where` as the current step changes nothing
export function replaceTop(t: Trail, where: string): Trail;   // a redirect: the current step becomes `where` (or it is appended when the trail is empty)
export function step(t: Trail, dir: -1 | 1): { trail: Trail; where: string } | null;   // null at either end
export function remember(t: Trail, scroll: number): Trail;    // the current step's scroll
// back-gesture.ts
export type Gesture = { onBack(): void; onForward(): void };
export function wheelStep(acc: { x: number; t: number }, e: { deltaX: number; deltaY: number; timeStamp: number }): { acc: { x: number; t: number }; fire: -1 | 1 | null };   // pure
export function canScrollX(el: Element | null, dir: -1 | 1, root: Element): boolean;   // true when `el` or an ancestor below `root` can still scroll sideways that way
export function startBackGesture(root: HTMLElement, g: Gesture): () => void;   // wheel, touch edge swipe, Alt + arrows; returns the stopper
```

**Rules:**
- `wheelStep`: ignores an event with `Math.abs(deltaX) < 2 * Math.abs(deltaY)`; adds `deltaX` to `acc.x`; resets `acc` when more than 200 ms passed since the last counted event; fires -1 (back) when `acc.x <= -120` and +1 (forward) when `acc.x >= 120`, then resets and ignores further events for 600 ms (one swipe, one step). Fingers moving right give a negative `deltaX`: that is back.
- The wheel listener is passive-safe: it never calls `preventDefault` unless it fired, and it does nothing when `canScrollX(target, dir, root)` is true.
- Touch: a touch that starts within 24 px of the left edge and ends more than 80 px to the right within 500 ms, with less sideways than twice its vertical travel excluded, is back. (No forward on touch.)
- Keys: Alt + ArrowLeft back, Alt + ArrowRight forward, not while a text field has the focus.
- `boot.ts`: every draw of a new screen calls `visit` (a redirect inside `route` calls `replaceTop`); a redraw of the same screen changes nothing; before leaving a screen its scroll is `remember`ed. A step calls `app.go(where)` with a flag that stops `visit` from recording it again, puts the scroll back after the draw, and slides: the new screen enters from the left for back and from the right for forward (`transform: translateX(∓28px)` and `opacity: 0` to none, 180 ms, ease-out), no slide under reduced motion. At either end of the trail nothing happens.
- The player page's own "‹ back" link and every existing link keep working as they do.

- [ ] **Step 1: Write the failing tests.** `trail.test.ts`: visit / same screen / redirect / step back and forward / a visit after stepping back drops what was ahead / the cap of 50 / scroll remembered and returned. `back-gesture.test.ts`: `wheelStep` on a recorded run of small events fires once at -120 and not again within 600 ms; a mostly vertical run never fires; a pause over 200 ms resets; `canScrollX` on a wide table scrolled to the middle (true both ways), at its left end (false for back), and on plain text (false); the touch rule on three hand-built touches; Alt + ArrowLeft with and without a focused input.
- [ ] **Step 2: Run both files — expect FAIL.**
- [ ] **Step 3: Write `trail.ts`, `back-gesture.ts`, wire `boot.ts`, add the CSS.**
- [ ] **Step 4: A page test** (`src/ui/back-trail-page.test.ts`, on the test rig the other page tests use): Home → Standings → a team → dispatch a wheel run for back: Standings is shown; again: Home; forward: Standings; with the address stuck (the rig's refusing host) the same; a sim on Standings adds no step.
- [ ] **Step 5: The whole page suite, `npm run typecheck`, the single-file build; a Playwright check at 1280** that sends real wheel events (`page.mouse.wheel(-200, 0)`) over the Standings page and lands on the screen before, and that the same events over a sideways-scrolled wide table scroll the table instead. Name the script and its output in the report.
- [ ] **Step 6: Commit** (`A two-finger swipe goes back and forward, with a slide`).
