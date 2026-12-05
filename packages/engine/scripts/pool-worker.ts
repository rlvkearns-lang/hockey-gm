/**
 * The game pool's worker (scripts/pool.ts): plays the jobs it claims, one at a time, and posts each result back with its
 * job index. Also the in-process player for `threads: 1` (playJob).
 *
 * A worker claims the next job from a shared counter, so a slow game never holds up the jobs behind it. Its results go to
 * `port` (the synchronous pool, which waits on `done`) or to the parent (the asynchronous one).
 */
import { parentPort, workerData, type MessagePort } from 'node:worker_threads';
import { createGame } from '../src/game';
import { generateTeam } from '../src/roster-gen';
import { gameSetup, playRecord, type CalibrationOpts, type GameRecord } from '../test/helpers';
import { attemptsOf, contactReadsOf, passesOf, type Attempt, type CarryRead, type ContactKeep, type LandRead, type PassRead } from '../test/valuation-fit';

export type PoolTask = 'measure' | 'fit' | 'hash';
export type PoolJob = { seed: number; args?: unknown };

/** What the fit script reads from one game seed (scripts/fit-valuation.ts). */
export type FitPart = { as: Attempt[]; keeps: ContactKeep[]; lands: LandRead[]; carries: CarryRead[]; ps: PassRead[] };
/** The fit task's arguments: `contactOnly` reads the contact cases alone (no attempts, no passes). */
export type FitArgs = { contactOnly?: boolean };

/** The hash task's arguments: how many ticks to play. */
export type HashArgs = { ticks: number };
/** The hash task's result: FNV-1a over the events and the skaters' positions of every tick played. */
export type HashResult = { seed: number; ticks: number; hash: string };

/**
 * The first `ticks` ticks of calibration game `seed` (the rosters playRecord(seed - 1) plays: their ids are the same in
 * every game), hashed: a cheap job of a chosen length (the pool's own tests).
 */
function hashJob(seed: number, ticks: number): HashResult {
  const i = seed - 1;
  const g = createGame({ home: generateTeam(2 * i + 1, `Home ${i}`, 'H', 70), away: generateTeam(2 * i + 2, `Away ${i}`, 'A', 70), seed, chemistry: [] });
  let h = 0x811c9dc5;
  const add = (s: string): void => { for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; } };
  for (let t = 0; t < ticks && !g.done; t++) {
    g.step();
    add(JSON.stringify(g.drainEvents()));
    for (const s of g.state.skaters) add(`${s.pos.x},${s.pos.y}`);
  }
  return { seed, ticks, hash: h.toString(16).padStart(8, '0') };
}

/**
 * One job. `measure`: calibration game `seed` (playRecord(seed - 1, args): the game seed is `seed`, the rosters those
 * of calibration game seed - 1), its GameRecord. `fit`: the fit script's readings of gameSetup(seed). `hash`: hashJob.
 */
export function playJob(task: PoolTask, job: PoolJob): GameRecord | FitPart | HashResult {
  if (task === 'hash') return hashJob(job.seed, (job.args as HashArgs).ticks);
  if (task === 'measure') return playRecord(job.seed - 1, (job.args ?? {}) as CalibrationOpts);
  const all = (job.args as FitArgs | undefined)?.contactOnly !== true;
  const r = contactReadsOf(gameSetup(job.seed));
  return {
    as: all ? attemptsOf(gameSetup(job.seed)) : [], keeps: r.keeps, lands: r.lands, carries: r.carries,
    ps: all ? passesOf(gameSetup(job.seed)) : [],
  };
}

/** What the pool hands each worker. */
export type PoolWorkerData = { hockeyPool: true; task: PoolTask; jobs: PoolJob[]; next: Int32Array; port?: MessagePort; done?: Int32Array };
/** A worker's messages: one result, the end of its share, or the error that stopped it. */
export type PoolMessage = { i: number; result: unknown } | { end: true } | { error: string };

const wd = workerData as PoolWorkerData | undefined;
if (parentPort !== null && wd?.hockeyPool === true) {
  const out = wd.port ?? parentPort;
  try {
    for (let i = Atomics.add(wd.next, 0, 1); i < wd.jobs.length; i = Atomics.add(wd.next, 0, 1)) {
      out.postMessage({ i, result: playJob(wd.task, wd.jobs[i]!) } satisfies PoolMessage);
    }
    out.postMessage({ end: true } satisfies PoolMessage);
  } catch (e) {
    out.postMessage({ error: e instanceof Error ? e.stack ?? e.message : String(e) } satisfies PoolMessage);
  }
  if (wd.done !== undefined) { Atomics.add(wd.done, 0, 1); Atomics.notify(wd.done, 0); }
}
