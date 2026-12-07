/** The bundled careers file (packages/data/careers.json): imported once, on the page, and handed to the worker beside the league file. */
import careersJson from '@hockey/data/careers.json';
import type { CareersFile } from '@hockey/league';

export const careersFile = careersJson as unknown as CareersFile;
