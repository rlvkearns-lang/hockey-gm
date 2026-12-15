/**
 * The deal the GM was building on the Trades page, kept in memory (not in the save) so it is still there when he comes back from a player's page.
 * It belongs to one game: the page keys it by team, seed and season and the client drops it when a game is started or loaded.
 */
import type { Asset } from '@hockey/league';

export type TradeDraft = { team: string | null; gives: Asset[]; gets: Asset[]; loaded: number | null; labels: [string, string][] };
let kept: (TradeDraft & { owner: object; key: string }) | null = null;

export function saveTradeDraft(owner: object, key: string, d: TradeDraft): void {
  kept = { owner, key, team: d.team, gives: d.gives.map((a) => ({ ...a })), gets: d.gets.map((a) => ({ ...a })), loaded: d.loaded, labels: d.labels.map(([k, v]) => [k, v]) };
}
/** The draft of this page and game, or null. */
export function readTradeDraft(owner: object, key: string): TradeDraft | null {
  if (kept === null || kept.owner !== owner || kept.key !== key) return null;
  return { team: kept.team, gives: kept.gives.map((a) => ({ ...a })), gets: kept.gets.map((a) => ({ ...a })), loaded: kept.loaded, labels: kept.labels.map(([k, v]) => [k, v]) };
}
export function forgetTradeDraft(): void { kept = null; }
