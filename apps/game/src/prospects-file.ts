/** The bundled prospects file (packages/data/prospects.json): imported once, on the page, and handed to the worker beside the league file. */
import prospectsJson from '@hockey/data/prospects.json';
import type { ProspectsFile } from '@hockey/league';

export const prospectsFile = prospectsJson as unknown as ProspectsFile;
