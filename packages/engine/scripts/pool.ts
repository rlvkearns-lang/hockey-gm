/**
 * The game pool: plays many games on worker threads, one per core, and returns their results in job order whatever
 * order the workers finish in, so anything added up from them in that order is bit-identical to a one-thread run.
 *
 * Each worker starts from a small plain-JavaScript bootstrap (BOOT) that registers tsx and imports the worker module, so
 * the pool works under `tsx` scripts and under vitest alike, and so a worker that cannot start (tsx not found, an import
 * error, an uncaught throw) reports why instead of vanishing. Each worker is a fresh module instance (its own caches),
 * and claims jobs one at a time from a shared counter.
 */
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { pathToFileURL } from 'node:url';
import { MessageChannel, receiveMessageOnPort, Worker, type MessagePort } from 'node:worker_threads';
import type { PoolJob, PoolMessage, PoolTask, PoolWorkerData } from './pool-worker';

export type { PoolJob, PoolTask } from './pool-worker';

const WORKER = new URL('./pool-worker.ts', import.meta.url);
/** tsx's loader API, resolved here (the bootstrap is eval'd code with no base to resolve a bare name from). */
const TSX = pathToFileURL(createRequire(import.meta.url).resolve('tsx/esm/api')).href;

/**
 * The worker bootstrap (plain JavaScript, eval'd): registers tsx, imports the entry, and turns any failure to start or
 * any uncaught throw into an `error` message and a bump of `done`, so neither pool can wait on a worker that has died.
 * (A worker killed outright, out of memory, runs no code at all: runGamesSync's stall limit covers that.)
 */
const BOOT = `
const { workerData, parentPort } = require('node:worker_threads');
const out = workerData.port ?? parentPort;
let failed = false;
const fail = (e) => {
  if (failed) return;
  failed = true;
  try { out.postMessage({ error: e instanceof Error ? (e.stack ?? e.message) : String(e) }); } catch {}
  if (workerData.done !== undefined) { Atomics.add(workerData.done, 0, 1); Atomics.notify(workerData.done, 0); }
};
process.on('uncaughtException', fail);
(async () => {
  const { register } = await import(workerData.boot.tsx);
  register();
  await import(workerData.boot.entry);
})().catch(fail);
`;

function startWorker(data: Omit<PoolWorkerData, 'hockeyPool'>, transfer: MessagePort[] = [], entry: URL = WORKER): Worker {
  return new Worker(BOOT, { eval: true, workerData: { hockeyPool: true, ...data, boot: { tsx: TSX, entry: entry.href } } satisfies PoolWorkerData & { boot: { tsx: string; entry: string } }, transferList: transfer });
}

const sharedCounter = (): Int32Array => new Int32Array(new SharedArrayBuffer(4));

/**
 * Plays `jobs` (task `measure`: calibration games, a GameRecord each; `fit`: the fit script's readings, scripts/pool-worker.ts)
 * and resolves with the results in job order. `threads` defaults to the core count; `1` plays them here, in this thread.
 */
export async function runGames<T>(jobs: { seed: number; args?: unknown }[], task: PoolTask, opts: { threads?: number } = {}): Promise<T[]> {
  const threads = Math.max(1, Math.min(opts.threads ?? availableParallelism(), jobs.length));
  if (jobs.length === 0) return [];
  if (opts.threads === 1) {
    const { playJob } = await import('./pool-worker');
    return jobs.map((j) => playJob(task, j) as T);
  }
  const out: T[] = new Array<T>(jobs.length);
  const next = sharedCounter();
  const workers: Worker[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      let ended = 0;
      for (let w = 0; w < threads; w++) {
        const worker = startWorker({ task, jobs: jobs as PoolJob[], next });
        workers.push(worker);
        worker.on('message', (m: PoolMessage) => {
          if ('error' in m) reject(new Error(`pool worker: ${m.error}`));
          else if ('end' in m) { if (++ended === threads) resolve(); }
          else out[m.i] = m.result as T;
        });
        worker.on('error', reject);
        worker.on('exit', (code) => { if (code !== 0) reject(new Error(`pool worker exited with code ${code}`)); });
      }
    });
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  return out;
}

/** runGamesSync's default stall limit: no new result from any worker for this long ends the wait with an error. */
const STALL_MS = 15 * 60_000;

/**
 * runGames for callers that must stay synchronous (the calibration tests' cached sets): this thread blocks while the
 * workers play. Always on worker threads (at least one), `threads` defaulting to the core count. A worker that fails
 * ends the wait with its error (BOOT); if no worker hands back a result for `stallMs` (a worker killed outright, which
 * runs no code to say so), the wait ends with an error too. `worker` replaces the worker module (tests only).
 */
export function runGamesSync<T>(jobs: PoolJob[], task: PoolTask, opts: { threads?: number; worker?: URL; stallMs?: number } = {}): T[] {
  if (jobs.length === 0) return [];
  const threads = Math.max(1, Math.min(opts.threads ?? availableParallelism(), jobs.length));
  const next = sharedCounter(), done = sharedCounter();
  const ports: MessagePort[] = [];
  const workers: Worker[] = [];
  const out: T[] = new Array<T>(jobs.length);
  let got = 0;
  const drain = (): void => {
    for (const port of ports) {
      for (let msg = receiveMessageOnPort(port); msg !== undefined; msg = receiveMessageOnPort(port)) {
        const m = msg.message as PoolMessage;
        if ('error' in m) throw new Error(`pool worker: ${m.error}`);
        if ('i' in m) { out[m.i] = m.result as T; got++; }
      }
    }
  };
  try {
    for (let w = 0; w < threads; w++) {
      const { port1, port2 } = new MessageChannel();
      ports.push(port1);
      workers.push(startWorker({ task, jobs, next, port: port2, done }, [port2], opts.worker));
    }
    const stallMs = opts.stallMs ?? STALL_MS;
    let lastGot = 0, lastAt = performance.now();
    for (let d = Atomics.load(done, 0); d < threads; d = Atomics.load(done, 0)) {
      drain();
      const now = performance.now();
      if (got !== lastGot) { lastGot = got; lastAt = now; }
      else if (now - lastAt > stallMs) throw new Error(`pool: no result from any worker for ${Math.round(stallMs / 1000)} s (${got} of ${jobs.length} done); a worker may have been killed (out of memory?)`);
      Atomics.wait(done, 0, d, 1000);
    }
    drain();
    if (got !== jobs.length) throw new Error(`pool: ${got} results for ${jobs.length} jobs`);
  } finally {
    for (const w of workers) void w.terminate();
    for (const p of ports) p.close();
  }
  return out;
}
