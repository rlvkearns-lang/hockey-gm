/** What every page gets: the worker client, the current summary and a way to move or redraw. */
import type { SimStop } from '@hockey/league';
import type { Client } from '../client';
import type { Summary } from '../protocol';

export type App = {
  client: Client;
  /** The current game's top-bar summary; null before a game is started or loaded. */
  summary: Summary | null;
  setSummary(s: Summary | null): void;
  /** Retire just this conversation's notification after the worker confirms the read. */
  onTalkRead?(who: string): void;
  /** Redraws the current route. */
  refresh(): void;
  /** Goes to a hash route. Returns true if the router will draw a replacement page. */
  go(hash: string): true | void;
  /**
   * Says in the address which page this is, in place of the entry it has: no new history entry, no redraw. `page` is the
   * caller's root: during its own draw the address is settled once the draw is done; from a page no longer on screen, or
   * while another page draws, nothing is written.
   */
  replaceAddress?(hash: string, page: HTMLElement): void;
  /** The last page shown that was not a player page (full hash and the word for its back link); null until one is. */
  from?: { hash: string; label: string } | null;
  /** A Talk thread's own way back: the page he opened it from (the step behind it on the trail), else the list; null on any other page. */
  back?: { hash: string; label: string } | null;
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
