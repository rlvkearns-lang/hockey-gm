# Working on hockey-gm

A hockey GM game, like OOTP baseball but for the NHL, made by the owner for himself and his friends. His bar: "if it looks and feels like hockey. thats all i care about." When numbers conflict, whatever is closer to real NHL numbers wins.

## Read this first

`docs/superpowers/the-point.md` is the owner's own words on what the game is for. Read it before you make or change anything a person sees in the game. In short:

- People in the game are people, not templates. They talk like humans, not like an AI proving it fits a personality. No "never" and no "always".
- It should feel alive and have history, not feel scripted or static.
- A request from the owner is a direction, not a line to write into the game. If something in the game reads like an answer to the owner, it is wrong.

His decisions and wishes, area by area, are in `docs/superpowers/specs/notes-*.md`. Check them before you ask him anything. Designs are in `docs/superpowers/specs/`, plans in `docs/superpowers/plans/`.

On `codex/team-redesign`, follow the [Living League director](docs/living-league-direction.md) for ownership, gameplay, saves, combined playthroughs and the current work queue. Check for an active director before editing.

## Branches

- All current work is on `season`. Start from `season`, not `main`. `main` is far behind.
- Work on your own branch off `season` and open a pull request into `season`. Do not push to `season` or `main` directly. Another agent works on `season` too.

## Rules

- Every word a player reads says "team", never "club". Identifiers in code can stay as they are.
- Do not change an existing test's bar or assertion to make it pass, and do not tune numbers to chase a failing test. If you think a test is wrong, say so in the pull request.
- Do not edit `TUNING.scouting.gem`.
- A player's rating moves only with performance or form, health and morale.
- Skaters use the 28 real attributes already in the code. Do not invent new ones.
- Real NHL players speak for themselves. Their talk stays about hockey and the team. Do not invent details about their families.
- Screens show labels and numbers, not explaining text. The only sentences are a person's words or a rule's own words. Prefer a visual mark to a word for a status. Screens may scroll; leave space.
- Plain, short wording in anything the owner reads.

## Layout

npm workspaces, TypeScript (strict, ESM), vitest.

- `packages/league` is the league, season, draft, scouts, trades and talk.
- `packages/sim` is the game sim. `packages/data` is the real NHL data.
- `apps/game` is the game the owner plays.
- `packages/engine` is parked, and `apps/viewer` and `apps/debug` are older tools.

## Checks before a pull request

```bash
npm install
npm run typecheck
cd packages/league && npx vitest run --maxWorkers=2 --minWorkers=1
cd apps/game && npx vitest run
npm -w apps/game run build:single
```

The game's page suite takes about five minutes. Some tests are known to be flaky under load: in `growing.test.ts`, "a month step under 100 ms"; in `boot.test.ts`, "Start 2027-28 on the Draft page"; and `ui/talk-back.test.ts`. If one of them fails, run it again on its own before you treat it as a real failure.

To play locally, run `npm -w apps/game run dev`.
