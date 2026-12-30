import "./ui/fonts.css";
import "./ui/newsreader.css";
import "./ui/dashboard.css";
import "./ui/front.css";
/** The page's entry: the worker is inlined (`?worker&inline`, a blob), the league file is bundled once, here. */
import { boot } from './boot';
import { careersFile } from './careers-file';
import { compsFile } from './comps-file';
import { picksFile } from './picks-file';
import { prospectsFile } from './prospects-file';
import { recordsFile } from './records-file';
import { leagueFile } from './league-file';
import SimWorker from './worker?worker&inline';

document.getElementById('launch')?.remove();

void boot({ file: leagueFile, careers: careersFile, prospects: prospectsFile, records: recordsFile, comps: compsFile, picks: picksFile, makeWorker: () => new SimWorker() });
