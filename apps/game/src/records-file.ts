/** The bundled real records (packages/data/records.json): imported once, on the page, and handed to the worker beside the league file. */
import recordsJson from '@hockey/data/records.json';
import type { RecordsFile } from '@hockey/league';

export const recordsFile = recordsJson as unknown as RecordsFile;
