/** What every page gets: the worker client, the current summary and a way to move or redraw. */
import type { SimStop } from '@hockey/league';
import type { Client } from '../client';
import type { Summary } from '../protocol';

export type App = {
  client: Client;
  /** The current game's top-bar summary; null before a game is started or loaded. */
  summary: Summary | null;
  setSummary(s: Summary | null): void;
  /** Redraws the current route. */
  refresh(): void;
  /** Goes to a hash route (draws it even where the host will not let the address change). */
  go(hash: string): void;
  storage: boolean;
  /** Shows a short status line (role=status). */
  status(text: string): void;
  /** The status line's element: a page may move it into its own row (it goes back to its place on the next page). */
  statusEl: HTMLElement;
  busy: boolean;
  /** Runs a sim like the top-bar buttons (progress bar, status line, redraw). A date stop ends on the Calendar's month of the new day. */
  sim(stop: SimStop): Promise<void>;
  /** Begins the next season from the off-season, then goes Home. */
  startSeason(): Promise<void>;
};

export type Page = (app: App, root: HTMLElement, args: string[]) => Promise<void> | void;
