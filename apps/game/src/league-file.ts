/** The bundled league file (packages/data/league.json): imported once, on the page, and handed to the worker. */
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';

export const leagueFile = leagueJson as unknown as LeagueFile;
