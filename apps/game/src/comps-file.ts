/** The bundled past players file (packages/data/comps.json): imported once, on the page, and handed to the worker beside the league file. It is never put into a state or a save. */
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';

export const compsFile = compsJson as unknown as CompsFile;
