/**
 * The game pool's worker (scripts/pool.ts): plays the jobs it claims, one at a time, and posts each result back with its
 * job index. Also the in-process player for `threads: 1` (playJob).
 *
 * A worker claims the next job from a shared counter, so a slow game never holds up the jobs behind it. Its results go to
 * `port` (the synchronous pool, which waits on `done`) or to the parent (the asynchronous one).
 */
import { parentPort, workerData, type MessagePort } from 'node:worker_threads';
import { gameSetup, playRecord, type CalibrationOpts, type GameRecord } from '../test/helpers';
import { attemptsOf, contactReadsOf, passesOf, type Attempt, type CarryRead, type ContactKeep, type LandRead, type PassRead } from '../test/valuation-fit';

export type PoolTask = 'measure' | 'fit';
export type PoolJob = { seed: number; args?: unknown };

/** What the fit script reads from one game seed (scripts/fit-valuation.ts). */
export type FitPart = { as: Attempt[]; keeps: ContactKeep[]; lands: LandRead[]; carries: CarryRead[]; ps: PassRead[] };
/** The fit task's arguments: `contactOnly` reads the contact cases alone (no attempts, no passes). */
export type FitArgs = { contactOnly?: boolean };

/**
 * One job. `measure`: calibration game `seed` (playRecord(seed - 1, args): the game seed is `seed`, the rosters those
 * of calibration game seed - 1), its GameRecord. `fit`: the fit script's readings of gameSetup(seed).
 */
export function playJob(task: PoolTask, job: PoolJob): GameRecord | FitPart {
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
