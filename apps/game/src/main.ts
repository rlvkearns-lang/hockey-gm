/** The page's entry: the worker is inlined (`?worker&inline`, a blob), the league file is bundled once, here. */
import { boot } from './boot';
import { careersFile } from './careers-file';
import { leagueFile } from './league-file';
import SimWorker from './worker?worker&inline';

void boot({ file: leagueFile, careers: careersFile, makeWorker: () => new SimWorker() });
