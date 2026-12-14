/** The bundled picks file (packages/data/picks.json): imported once, on the page, and handed to the worker beside the league file; a new game takes its traded picks from it. */
import picksJson from '@hockey/data/picks.json';
import type { PicksFile } from '@hockey/league';

export const picksFile = picksJson as unknown as PicksFile;
