/**
 * Where prospects come from and play: the league table (the NHL's raw league keys to the name a person reads and a
 * grade A to D), team names, and by country the birthplaces and the leagues players are found in. One table serves real
 * and generated prospects alike. The data blocks at the bottom are counts of the real 2022 to 2026 picks
 * (packages/data/prospects.json), cleaned by hand; edit them freely.
 */
export type Grade = 'A' | 'B' | 'C' | 'D';

/** The raw league keys (as the NHL writes them) to display name and grade. A key not in the table shows as it is and grades D. */
export const LEAGUES: Record<string, { name: string; grade: Grade }> = {
  AHL: { name: 'AHL', grade: 'A' },
  KHL: { name: 'KHL', grade: 'A' }, RUSSIA: { name: 'KHL', grade: 'A' },
  SHL: { name: 'SHL', grade: 'A' }, SWEDEN: { name: 'SHL', grade: 'A' },
  FINLAND: { name: 'Liiga', grade: 'A' },
  BIG10: { name: 'NCAA', grade: 'A' }, 'H-EAST': { name: 'NCAA', grade: 'A' }, NCHC: { name: 'NCAA', grade: 'A' }, ECAC: { name: 'NCAA', grade: 'A' }, CCHA: { name: 'NCAA', grade: 'A' }, NCAA: { name: 'NCAA', grade: 'A' },
  OHL: { name: 'OHL', grade: 'B' }, WHL: { name: 'WHL', grade: 'B' }, QMJHL: { name: 'QMJHL', grade: 'B' },
  USHL: { name: 'USHL', grade: 'B' }, NTDP: { name: 'USHL', grade: 'B' }, 'NTDP - USHL': { name: 'USHL', grade: 'B' },
  'RUSSIA-2': { name: 'VHL', grade: 'B' }, CZECHIA: { name: 'Extraliga', grade: 'B' }, SWISS: { name: 'NL', grade: 'B' }, GERMANY: { name: 'DEL', grade: 'B' },
  'SWEDEN-JR.': { name: 'J20 Nationell', grade: 'C' }, 'RUSSIA-JR.': { name: 'MHL', grade: 'C' }, 'FINLAND-JR.': { name: 'U20 SM-sarja', grade: 'C' },
  BCHL: { name: 'BCHL', grade: 'C' }, AJHL: { name: 'AJHL', grade: 'C' }, OJHL: { name: 'OJHL', grade: 'C' }, MJHL: { name: 'MJHL', grade: 'C' },
  GOJHL: { name: 'GOJHL', grade: 'C' }, CCHL: { name: 'CCHL', grade: 'C' }, GOHL: { name: 'GOHL', grade: 'C' }, NAHL: { name: 'NAHL', grade: 'C' },
  'SWEDEN-2': { name: 'HockeyAllsvenskan', grade: 'C' }, 'SWE-JR. U18': { name: 'J18 Nationell', grade: 'C' }, 'FINLAND-2': { name: 'Mestis', grade: 'C' },
  'CZECHIA-JR.': { name: 'U20 Extraliga', grade: 'C' }, 'CZREP-JR.': { name: 'U20 Extraliga', grade: 'C' },
  SLOVAKIA: { name: 'Slovak Extraliga', grade: 'C' }, 'SLOVAKIA-JR.': { name: 'Slovak U20', grade: 'C' },
  'SWISS-JR.': { name: 'Elite Jr.', grade: 'C' }, 'GERMANY-JR.': { name: 'DNL', grade: 'C' },
  LATVIA: { name: 'Latvian Hockey League', grade: 'C' }, DENMARK: { name: 'Metal Ligaen', grade: 'C' }, 'AUSTRIA-2': { name: 'Alps Hockey League', grade: 'C' },
  'SWEDEN-3': { name: 'Hockeyettan', grade: 'D' }, 'SWEDEN-4': { name: 'Division 2', grade: 'D' },
  'HIGH-MN': { name: 'USHS-MN', grade: 'D' }, 'HIGH-MA': { name: 'USHS-MA', grade: 'D' }, 'HIGH-ON': { name: 'USHS-ON', grade: 'D' }, 'HIGH-RI': { name: 'USHS-RI', grade: 'D' },
  'HIGH-NY': { name: 'USHS-NY', grade: 'D' }, 'HIGH-CT': { name: 'USHS-CT', grade: 'D' }, 'HIGH-IN': { name: 'USHS-IN', grade: 'D' },
  USMAAAE: { name: 'USMAAAE', grade: 'D' },
};
const GRADE_OF_NAME = new Map<string, Grade>(Object.values(LEAGUES).map((l) => [l.name, l.grade] as const));

/** The name a person reads for a raw league key (or the name itself); a key not in the table shows as it is. */
export const displayLeague = (raw: string): string => LEAGUES[raw]?.name ?? raw;
/** A league's grade by raw key or by display name; anything unknown is D. */
export const gradeOfLeague = (league: string): Grade => LEAGUES[league]?.grade ?? GRADE_OF_NAME.get(league) ?? 'D';
/** The North American junior leagues (by display name): a prospect in one of them who turns 20 plays in the AHL. */
export const NA_JUNIOR: ReadonlySet<string> = new Set(['OHL', 'WHL', 'QMJHL', 'USHL', 'BCHL', 'AJHL', 'OJHL', 'MJHL', 'GOJHL', 'CCHL', 'GOHL', 'NAHL']);
export const NTDP_TEAM = 'U.S. National U18 Team';

/** A team as a person reads it: a name written all in capitals shows in title case (short words like "CSKA" stay); the national under-18 team has its own name. */
export function displayTeam(raw: string, rawLeague?: string): string {
  if (rawLeague === 'NTDP' || rawLeague === 'NTDP - USHL') return NTDP_TEAM;
  if (!/[A-Z]/.test(raw) || raw !== raw.toUpperCase()) return raw;
  return raw.split(' ').map((w) => {
    if (w === 'JR.') return 'Jr.';
    if (w === 'ST.') return 'St.';
    const letters = w.replace(/[^A-Z]/g, '');
    if (letters.length < 5 || /\d/.test(w)) return w;
    return w.replace(/[A-Z]+/g, (m) => m[0]! + m.slice(1).toLowerCase());
  }).join(' ');
}

/**
 * A team's name as a person says it: a word the data has in capitals that reads as a word, not letters ("HOLY Angels", "NEW Hampshire", "Karlovy VARY"), in ordinary case; a
 * team's letters (HIFK, CSKA, AIK, JYP, HV 71, LOKO-76) stay as they are. A word reads as a word when it stands alone (no hyphen or number on it), starts with a consonant,
 * has a vowel (a Y at its end counts) and no two consonants side by side. For words a person reads only; the names the data and the saves hold are untouched.
 */
export function spokenTeam(name: string): string {
  return name.replace(/(?<![\w-])[A-Z]{3,}(?![\w-])/g, (w) => (/^[^AEIOU]/.test(w) && /[AEIOU]|Y$/.test(w) && !/[^AEIOUY]{2}/.test(w.replace(/Y$/, 'A')) ? w[0]! + w.slice(1).toLowerCase() : w));
}

/** The countries under the "Other" share, with the weight each is drawn by. */
export const OTHER_COUNTRIES: readonly (readonly [string, number])[] = [['LVA', 8], ['NOR', 5], ['DNK', 4], ['AUT', 2]];
/** The share key of a country code: the code itself when it has its own share, else "Other". */
export const shareKeyOf = (code: string): string => (OTHER_COUNTRIES.some(([c]) => c === code) ? 'Other' : code);

// Data blocks: counts and lists from the real 2022 to 2026 picks, cleaned by hand.
export const JOINT: Record<string, [string, number][]> = {
  CAN: [["OHL",130],["WHL",114],["QMJHL",59],["USHL",20],["BCHL",14],["HIGH-ON",5],["AJHL",4],["OJHL",4],["BIG10",3],["NTDP - USHL",3],["H-EAST",2],["HIGH-MA",2],["HIGH-MN",1],["HIGH-IN",1],["ECAC",1],["HIGH-CT",1],["GOJHL",1],["MJHL",1],["USMAAAE",1],["CCHL",1],["NCHC",1],["GOHL",1]],
  USA: [["USHL",77],["NTDP - USHL",30],["OHL",24],["HIGH-MN",19],["NTDP",15],["WHL",15],["HIGH-MA",10],["BIG10",7],["NCHC",6],["H-EAST",4],["ECAC",3],["QMJHL",3],["HIGH-RI",2],["HIGH-NY",1],["HIGH-ON",1],["HIGH-CT",1],["BCHL",1],["CCHA",1]],
  SWE: [["SWEDEN-JR.",84],["SWEDEN",9],["SWEDEN-2",5],["SWE-JR. U18",3],["USHL",2],["SWEDEN-3",1],["OHL",1],["SWEDEN-4",1],["QMJHL",1]],
  RUS: [["RUSSIA-JR.",71],["RUSSIA-2",7],["QMJHL",5],["RUSSIA",5],["OHL",4],["USHL",2],["NAHL",2],["NCHC",1]],
  FIN: [["FINLAND-JR.",37],["FINLAND",15],["H-EAST",3],["WHL",2],["FINLAND-2",1],["USHL",1],["OHL",1]],
  CZE: [["WHL",12],["CZECHIA",6],["CZECHIA-JR.",6],["OHL",4],["FINLAND-JR.",4],["USHL",4],["QMJHL",3],["CZREP-JR.",2]],
  SVK: [["SLOVAKIA",6],["USHL",6],["FINLAND-JR.",3],["OHL",2],["WHL",1],["NAHL",1]],
  BLR: [["RUSSIA-JR.",6],["QMJHL",2],["WHL",2],["RUSSIA",2]],
  DEU: [["GERMANY",3],["GERMANY-JR.",2],["QMJHL",2],["WHL",2],["HIGH-MN",1],["USHL",1]],
  CHE: [["SWISS",3],["SWISS-JR.",3],["QMJHL",2],["WHL",1],["OHL",1]],
  LVA: [["LATVIA",5],["SWEDEN-JR.",3],["QMJHL",2],["USHL",2],["RUSSIA-JR.",1]],
  DNK: [["SWEDEN-JR.",4],["DENMARK",2],["SWEDEN",1],["FINLAND",1]],
  NOR: [["SWEDEN-JR.",7],["SWEDEN-2",1],["OHL",1]],
  AUT: [["SWEDEN-JR.",2],["AUSTRIA-2",2],["OHL",1]],
};
export const BIRTHPLACES: Record<string, string[]> = {
  CAN: ["St. Albert, AB","St. Adolphe, MB","Chambly, QC","Toronto, ON","Calgary, AB","Montréal, QC","Strathroy, ON","Toronto, ON","Calgary, AB","Saint-Jerome, QC","Toronto, ON","Ardrossan, AB","Dieppe, NB","Winnipeg, MB","Richmond Hill, ON","North Bay, ON","Markham, ON","Abbotsford, BC","Saint Brigitte De Laval, QC","Oakville, ON","Montréal, QC","London, ON","Oakville, ON","Toronto, ON","Winnipeg, MB","Vancouver, BC","Vernon, BC","Surrey, BC","Eagle Lake, ON","Richmond Hill, ON","Brockville, ON","Montréal, QC","Toronto, ON","Rockland, ON","Orleans, ON","Edmonton, AB","Hamilton, ON","Calgary, AB","Ajax, ON","Saskatoon, SK","Labrador City, NL","Windsor, ON","Calgary, AB","Fleurimont, QC","Abbotsford, BC","Guelph, ON","Moncton, NB","Estevan, SK","Bonnyville, AB","Winnipeg, MB","Whitby, ON","Stettler, AB","Edmonton, AB","Ottawa, ON","Headingley, MB","Winkler, MB","New Glasgow, NS","Calgary, AB","Ottawa, ON","Ottawa, ON","Newmarket, ON","Fort Erie, ON","Abbotsford, BC","Toronto, ON","Mission, BC","Toronto, ON","Ajax, ON","Ottawa, ON","Victoriaville, QC","Port Coquitlam, BC","Riverview, NB","Edmonton, AB","Orillia, ON","McBride, BC","St-Francois de Madawaska, NB","Prince George, BC","Vancouver, BC","Windsor, ON","Swift Current, SK","Salaberry-de-Valleyfield, QC","Barrie, ON","Brandon, MB","Waterloo, ON","Richmond, BC","Woodbridge, ON","Grande Prairie, AB","Saskatoon, SK","Newmarket, ON","Oakville, ON","Smith Falls, ON","Chateaugay, QC","Mayerthorpe, AB","Barrie, ON","Riverview, NB","Saskatoon, SK","Kamloops, BC","Winnipeg, MB","Windsor, ON","Chelmsford, ON","Fort St. James, BC","Oakville, ON","West Vancouver, BC","Fort St. John, BC","Stoney Creek, ON","Barrie, ON","Regina, SK","Charlottetown, PE","Montréal, QC","Winnipeg, MB","Toronto, ON","Montréal, QC","Markham, ON","Irma, AB","St-Eustache, QC","London, ON","Langley, BC","New Westminster, BC","Saskatoon, SK","Toronto, ON","Pointe-Claire, QC","Hamilton, ON","Vancouver, BC","Windsor, ON","Sault Ste. Marie, ON","London, ON","Windsor, ON","Saskatoon, SK","Burlington, ON","Saskatoon, SK","Coquitlam, BC","Toronto, ON","Charlottetown, PE","Sackville, NB","Edmonton, AB","Victoria, BC","Vancouver, BC","Kitchener, ON","Toronto, ON","Calgary, AB","Newtonville, ON","Halifax, NS","Dawson Creek, BC","Kelowna, BC","Fort McMurray, AB","London, ON","Lethbridge, AB","Trois-Rivieres, QC","Oakville, ON","Ottawa, ON","Arnprior, ON","Oshawa, ON","London, ON","Surrey, BC","Belleville, ON","Calgary, AB","Calgary, AB","Calgary, AB","Prince Albert, SK","Thunder Bay, ON","Moncton, NB","Fort St. John, BC","Mississauga, ON","Ottawa, ON","Rimouski, QC","Newmarket, ON","Wasaga Beach, ON","St-Hyacinthe, QC","Ottawa, ON","Orangeville, ON","Porcupine Plain, SK","North Vancouver, BC","Toronto, ON","Winnipeg, MB","Repentigny, QC","Stouffville, ON","Langley, BC","Longueuil, QC","Ottawa, ON","St. Andrews, NB","Etobicoke, ON","Victoria, BC","Belleville, ON","Richmond, BC","Sherbrooke, QC","Gatineau, QC","Burlington, ON","Barrie, ON","Richmond, BC","North Vancouver, BC","Sherbrooke, QC","Ottawa, ON","Whitehorse, YT","Brandon, MB","Debden, SK","Melfort, SK","Vancouver, BC","Oakville, ON","Toronto, ON","Valleyfield, QC","Markham, ON","Ottawa, ON","Markham, ON","Montréal, QC","Oshawa, ON","North Vancouver, BC","Cambridge, ON","Calgary, AB","L'Ancienne-Lorette, QC","St. Catharines, ON","Newmarket, ON","Toronto, ON","Port Moody, BC","Port Hope, ON","Edmonton, AB","Ottawa, ON","Victoria, BC","Surrey, BC","Orleans, ON","Sudbury, ON","Hamilton, ON","Toronto, ON","Salmon Arm, BC","Saint-Hyacinthe, QC","Kitchener, ON","Sarnia, ON","Winnipeg, MB","Calgary, AB","Sherwood Park, AB","Scarborough, ON","Provost, AB","Levis, QC","St. Thomas, ON","Montréal, QC","Edmonton, AB","Kelowna, BC","North Vancouver, BC","Winnipeg, MB","Hamilton, ON","Calgary, AB","Mississauga, ON","Brampton, ON","Winnipeg, MB","Mississauga, ON","Ottawa, ON","Calgary, AB","Fredericton, NB","Winnipeg, MB","Toronto, ON","St. Catharines, ON","Toronto, ON","Nobleton, ON","Edmonton, AB","Whistler, BC","Sorel-Tracy, QC","Beaconsfield, QC","Milton, ON","Antigonish, NS","Oakbank, MB","Edmonton, AB","Montréal, QC","Kitchener, ON","Kingston, ON","Salaberry-de-Valleyfield, QC","Toronto, ON","Montréal, QC","Lethbridge, AB","Toronto, ON","Lloydminster, AB","North Vancouver, BC","Scarborough, ON","Medicine Hat, AB","Halifax, NS","Saint-Bruno, QC","Sherbrooke, QC","North Vancouver, BC","Trois-Rivières, QC","Ottawa, ON","Calgary, AB","Brossard, QC","Hamilton, ON","Calgary, AB","Longueil, QC","Markham, ON","Bonnyville, AB","Chateauguay, QC","Gatineau, QC","Brandon, MB","Elmira, ON","Summerside, PE","Hamilton, ON","Mississauga, ON","Wawa, ON","Cobourg, ON","Souris, PE","Trois-Rivières, QC","McCreary, MB","Edmonton, AB","North Bay, ON","Fort Erie, ON","Toronto, ON","Vancouver, BC","Binbrook, ON","Ottawa, ON","Windsor, ON","Victoria, BC","Lacombe, AB","Brandon, MB","Fort Saskatchewan, AB","Fredericton, NB","Blanville, QC","Oakville, ON","Richmond, BC","Osoyoos, BC","Laval, QC","London, ON","Prince George, BC","Osoyoos, BC","Montréal, QC","Penticton, BC","Winnipeg, MB","Mississauga, ON","Calgary, AB","St. Albert, AB","Winnipeg, MB","Peachland, BC","Calgary, AB","Miramichi, NB","Mississauga, ON","Quebec, QC","Vaughan, ON","Toronto, ON","Almonte, ON","Ottawa, ON","Ottawa, ON","Montreal, QC","Toronto, ON","Edmonton, AB","Regina, SK","Calgary, AB","Toronto, ON","Montreal, QC","Newmarket, ON","Oakville, ON","Saint jean sur Richelieu, QC","St. Albert, AB","London, ON","London, ON","Maria, QC","Almonte, ON","Toronto, ON","Laval, QC","Newmarket, ON","London, ON","Calgary, AB","Canmore, AB","North Bay, ON","Windsor, ON","Toronto, ON","Trois-Rivières, QC","Barrie, ON","Winnipeg, MB","Levis, QC","Hamilton, ON","Trois-Rivières, QC","Pickering, ON","Peterborough, ON","Sherbrooke, QC","Quebec City, QC","Saint-Michel, QC","Mississauga, ON","Cochrane, AB"],
  USA: ["Miami, FL","Westwood, MA","Westland, MI","Bridgewater, NJ","Westborough, MA","Valparaiso, IN","Fort Collins, CO","Boston, MA","Buffalo, NY","Glen Mills, PA","Grand Forks, ND","Chicago, IL","Lawrence, KS","Fairfield, CT","Burnsville, MN","Odenton, MD","Boston, MA","Hancock, MI","Raleigh, NC","Edina, MN","Fairport, NY","Burnsville, MN","Jacksonville, FL","Lakeview, NY","Manchester, NH","Leesburg, VA","Memphis, TN","Long Valley, NJ","Greenwich, IL","Elk River, MN","Boston, MA","Burlington, MA","Fargo, ND","Glenco, IL","San Jose, CA","East Wenatchee, WA","Glencoe, IL","St. Paul, MN","Hamburg, NY","Fort Myers, FL","Scottsdale, AZ","St. Louis, MO","Wausau, WI","St. Louis Park, MN","Akwesasne, NY","Rosemount, MN","Pittsburgh, PA","Washington, MI","Lakeville, MN","Minot, ND","Troy, NY","New York, NY","Sewell, NJ","Waukegan, IL","Elmhurst, IL","Scottsdale, AZ","Roseau, MN","Roseau, MN","Minnetonka, MN","Woodcliff Lake, NJ","New Jersey, NJ","Baxter, MN","Carlsbad, CA","Hinsdale, IL","Chicago, IL","Okemos, MI","Hermantown, MN","Brandon, FL","Rogers, MN","Fairmont, MN","Boston, MA","Ann Arbor, MI","Fort Walton Beach, FL","Mission Viejo, CA","Rochester, NY","Yorktown Heights, NY","Des Moines, IA","Castle Rock, CO","Eden Prairie, MN","Edina, MN","Staten Island, NY","Mansfield, MA","Newburyport, MA","Chaska, MN","Duluth, MN","Maple Grove, MN","Boston, MA","Pontiac, MI","Elk Grove Village, IL","Anaheim Hills, CA","Hutchinson, MN","Cleveland, OH","Maple Grove, MN","Mission Viejo, CA","Plymouth, MI","Springfields, VT","Howell, MI","S. Louis Park, MN","Chicago, IL","Bowie, MD","Woodbury, MN","Plymouth, MN","Morristown, NJ","Northbrook, IL","Hingham, MA","Virginia Beach, VA","Buffalo, NY","Ham Lake, MN","Greenwich, CT","Amherst, NH","Livonia, MI","Glenview, IL","White Lake, MI","Las Vegas, NV","Carbondale, CO","East Amherst, NY","Pittsburgh, PA","Grand Forks, ND","Woodbury, MN","Chicago, IL","Seattle, WA","Washington Township, MI","Minneapolis, MN","Blaine, MN","Nashville, TN","Portland, ME","Albany, NY","St. Louis, MO","Great Falls, VA","San Diego, CA","Lake Forest, IL","Fairfield, CA","Scottsdale, AZ","Baltimore, MD","Shakopee, MN","Wayzata, MN","Mequon, WI","Edina, MN","Stillwater, MN","Norwell, MA","Vail, CO","Chicago, IL","Westland, MI","Robbinsdale, MN","Pittsburgh, PA","Manchester, VT","Naperville, IL","Scottsdale, AZ","Chicago, IL","Moorhead, MN","Roslyn, NY","Providence, RI","Allen, TX","Minnetonka, MN","Lincoln, NE","Los Angeles, CA","Arlington Heights, IL","Victoria, MN","Lakeville, MN","Bellingham, WA","Burnsville, MN","Buffalo, NY","Bismarck, ND","Nashua, NH","Hugo, MN","Broadview Heights, OH","Newport Beach, CA","Pontiac, MI","Moorhead, MN","Deerfield Beach, FL","Allen, TX","Arlington Heights, IL","Schenectady, NY","Coral Springs, FL","Sacramento, CA","Norwell, MA","Memphis, TN","Rogers, MN","Duluth, MN","Los Angeles, CA","Huntersville, NC","Charlotte, NC","Berlin, NJ","Cleveland, OH","Bellevue, WA","New York City, NY","Laguna Hills, CA","Sebastopol, CA","Meridian, ID","Excelsior, MN","Brownstown, MI","Fargo, ND","Apple Valley, MN","Boston, MA","Bloomfield Hills, MI","Chicago, IL","St. Cloud, MN","Bloomfield Hills, MI","Rockford, IL","Manchester, NH","Boston, MA","Mazama, WA","St. Louis Park, MN","Los Angeles, CA","Falls Church, VA","Saint Michael, MN","Fairbanks, AK","Troy, MI","Englewood, CO","San Jose, CA","Pittsburgh, PA","Edina, MN","Cranford, NJ","Winchester, MA","Kansas City, MO","Albany, NY","Venetia, PA","Edina, MN","Palo Alto, CA","San Jose, CA","Woodbury, MN","Berwyn, PA","Adrian, MI","Ithaca, NY","North Potomac, MD"],
  SWE: ["Norrkoping","Taby","Stockholm","Nykvarn","Halmstad","Gothenburg","Orebro","Stockholm","Stockholm","Gavle","Nykoping","Guldsmedshyttan","Ulricehamn","Angelholm, Skane","Gallivare","Gavle","Gothenburg","Malmo","Stockholm","Soderhamn","Stromstad","Stockholm","Arvika","Jonkoping","Umea","Stockholm","Solleftea","Ljungby","Kumla","Skelleftea","Hogas","Stockholm","Norrtalje","Gothenburg","Ornskoldsvik","Solvesborg","Kungsbacka","Karlstad","Skovde","Stockholm","Karlstad","Tingryd","Vaxjo","Balsta","Linkoping","Lerkil","Helsingborg","Skelleftea","Oskarshamn","Falun","Falun","Kungsbacka","Huddinge","Landskrona","Sodertalje","Skelleftea","Ornskoldsvik","Trollhattan","Taby","Norrtalje","Gislaved","Karlstad","Gavle","Lulea","Umea","Stockholm","Jarfalla","Vasteras","Stockholm","Hedesunda","Stockholm","Gavle","Stockholm","Stockholm","Stockholm","Stockholm","Stockholm","Orebro","Enkoping","Uppsala","Stockholm","Vackelsang","Ornskoldsvik","Mora","Stockholm","Stockholm","Vetlanda","Skovde","Stockholm","Örnsköldsvik","Linkoping","Halmstad","Stockholm","Huddinge","Ulricehamn","Stockholm","Stockholm","Umea","Stockholm","Karlstad","Sundsvall","Karlstad","Malmö"],
  RUS: ["Nizhny Tagil","Omsk","Chabarovsk","Mezhdurechensk","Chelyabinsk","Moscow","Moscow","Elektrostal","Zelenograd","Chelyabinsk","Chernushka","Togliatti","Angarsk","Moscow","Almetyevsk","Omsk","Balakhna","Novosibirsk","Novosibirsk","Magnitogorsk","Penza","Tuymazy","Cherepovets","Khanty-Mansiysk","Snezhinsk","Chelyabinsk","Glazov","Moscow","Moscow","Ussuriysk","Moscow","Voronezh","Kasli","St. Petersburg","Nizhnekamsk","Penza","Moscow","Moscow","Omsk","Omsk","Tyumen","Yekaterinburg","Moscow","Chelyabinsk","Novosibirsk","Nizhny Novgorod","St. Petersburg","St. Petersburg","Nizhny Tagil","Moscow","Salavat","Krasnoyarsk","Orenburg","Togliatti","Volsk","Klin","Togliatti","Krasnodar","St. Petersburg","Balakovo","Moscow","St. Petersburg","Chelyabinsk","Livny","Moscow","Moscow","Ufa","Magnitogorsk","Tolyatti","Irkutsk","Moscow","Elektrostal","Moscow","Magnitogorsk","Tver","Moscow","Tyumen","Chelyabinsk","St. Petersburg","Izhevsk","Moscow","Vologda","Novotroitsk","Yegoryevsk","Tomsk","Saint Petersburg","Yekaterinburg","Perm","None","Chelyabinsk","Moscow","Kopeysk","Novosibirsk","Samara","Ekaterinburg","Moscow","Yekaterinburg","Yekaterinburg"],
  FIN: ["Jyvaskyla","Lahti","Jyvaskyla","Hausjarvi","Helsinki","Helsinki","Helsinki","Helsinki","Helsinki","Kalajoki","Helsinki","Helsinki","Lahti","Hollola","Kuopio","Viiala","Valkeala","Kuopio","Helsinki","Oulu","Kerava","Ylojarvi","Oulu","Vantaa","Vantaa","Vaasa","Helsinki","Vantaa","Turku","Helsinki","Hameenlinna","Hamina","Helsinki","Salo","Tampere","Jyvaskyla","Mikkeli","Oulu","Kuopio","Espoo","Oulu","Lohja","Tampere","Tampere","Nokia","Kirkkonummi","Lahti","Helsinki","Espoo","Vaasa","Turku","Lahti","Nokia","Lahti","Tuusula","Joensuu","Tampere","Lahti","Kerava","Helsinki"],
  CZE: ["Prague","Prague","Slany","Pilsen","Brno","Prague","Liberec","Hradec Kralove","Prague","Pilsen","Jihlava","Chomutov","Ostrava","Kurim","Zlin","Ostrava","Kromeriz","Prague","Prague","Mlada Boleslav","Zlin","Karvina","Sternberk","Havlickuv Brod","Prague","Prague","Chomutov","Ceske Budejovice","Znojmo","Prague","Jablonec Nad Nisou","Hradec Kralove","Most","Zlin","Pelhrimov","Ostrov","Pilsen","Most","Litomerice","Havlickuv Brod","Trinec","Chomutov","Boskovice"],
  SVK: ["Kezmarok","Presov","Zvolen","Trencin","Poprad","Kosice","Banska Bystrica","Trstena","Trnava","Dolny Kubin","Zilina","Bratislava","Trencin","Povazska Bystrica","Liptovsky Mikulas","Nitra","Bratislava","Bratislava","Bratislava","Bratislava"],
  BLR: ["Minsk","Vitebsk","Minsk","Zhlobin","Minsk","Zhlobin","Minsk","Mogilev","Lida","Mogilev","Minsk","Minsk","Minsk","Minsk","Vitebsk","Mogilev","Brest","Grodno","Gomel","Novopolotsk"],
  DEU: ["Weingarten","Mannheim","Wolfsburg","Weiden i. d. Opf.","Weisswasser","Bayreuth","Nuremberg","Nurnberg","Munich","Schwetzingen","Erlangen","Kassel","Hanau","Munich","Mannheim","Cologne","Berlin","Augsburg","Landshut","Dusseldorf"],
  CHE: ["Olten, Cantons","Zurich","Cham","Therwil","Chur","Estavayer","Biel-Bienne","Zug","Lugano","Schiers, Grabunden","Zurich","Bern","Zug","Lugano","Davos","Geneva","Fribourg","Basel"],
  LVA: ["Jelgava","Riga","Jelgava","Riga","Riga","Valmiera","Talsi","Riga","Riga","Riga","Jelgava","Valmiera","Talsi","Liepaja","Ventspils"],
  DNK: ["Hjorring","Esbjerg","Frederikshavn","Frederikshavn","Hjorring","Esbjerg","Frederikshavn","Herning","Odense","Rodovre"],
  NOR: ["Trondheim","Oslo","Oslo","Oslo","Oslo","Oslo","Trondheim","Baerum","Stavanger","Bergen","Lillehammer"],
  AUT: ["Rankweil, Vorarlberg","Krems","Vienna","Salzburg","Klagenfurt","Villach","Graz","Innsbruck","Krems"],
};
export const TEAMS: Record<string, string[]> = {
  "AJHL": ["Brooks","Okotoks"],
  "AUSTRIA-2": ["RB Hockey Juniors"],
  "BCHL": ["Penticton","Sherwood Park","Victoria","West Kelowna","Brooks","Chilliwack","Cranbrook","Langley","Nanaimo","Salmon Arm","Wenatchee"],
  "BIG10": ["Michigan","Michigan State U.","Wisconsin","Minnesota","Penn State U."],
  "CCHA": ["Michigan Tech"],
  "CCHL": ["Kemptville"],
  "CZECHIA": ["Liberec","Mladá Boleslav","Brno","Karlovy Vary"],
  "CZECHIA-JR.": ["Trinec Jr.","C. Budejovice Jr.","KARLOVY VARY JR.","Liberec Jr.","Slavia Jr.","SPARTA JR."],
  "CZREP-JR.": ["Plzen Jr.","Sparta Jr."],
  "DENMARK": ["FREDERIKSHAVN"],
  "ECAC": ["DARTMOUTH","Harvard U.","Quinnipiac","RPI"],
  "FINLAND": ["HIFK","Pelicans","Tappara","Jyp","Kookoo","HPK","Ilves","K-Espoo","Kalpa","TPS"],
  "FINLAND-2": ["Jokipojat"],
  "FINLAND-JR.": ["Tappara Jr.","Jokerit Jr.","Karpat Jr.","Pelicans Jr.","Ilves Jr.","JYP Jr.","Lukko Jr.","HIFK Jr.","HPK Jr.","K-ESPOO JR.","Kalpa Jr.","Kookoo Jr.","TPS Jr.","Assat Jr.","Kiekko-Espoo Jr.","SAIPA JR."],
  "GERMANY": ["Munchen","Eisbaren Berlin","Mannheim"],
  "GERMANY-JR.": ["Eisbaren Berlin Jr.","Mannheim Jr."],
  "GOHL": ["KOMOKA"],
  "GOJHL": ["Leamington"],
  "H-EAST": ["Boston University","U. Mass.","BOSTON COLLEGE","Merrimack","Northeastern U.","PROVIDENCE","Vermont"],
  "HIGH-CT": ["Avon Old Farms H.S.","Taft School"],
  "HIGH-IN": ["Culver Academy"],
  "HIGH-MA": ["Dexter School","St. Sebastian's School","Belmont Hill H.S.","DEERFIELD","Milton Academy","Noble & Greenough","Phillips Andover Academy","St. Mark's School","THAYER ACADEMY","WINCHENDON"],
  "HIGH-MN": ["Shattuck-St. Mary's","Warroad","Minnetonka","Rogers","ANDOVER","Champlin Park","Edina","Gentry Academy","Hermantown","HOLY ANGELS","Northstar Christian U18","Prior Lake","Shakopee","Stillwater"],
  "HIGH-NY": ["Nichols School"],
  "HIGH-ON": ["St. Andrew's College"],
  "HIGH-RI": ["Mount St. Charles","St. George's School"],
  "KAZAKHSTAN U20": ["Barys Nur-Sultan U20"],
  "LATVIA": ["HS Riga","ZEMGALE"],
  "MJHL": ["Steinbach"],
  "NAHL": ["Chippewa","MINOT","NEW HAMPSHIRE"],
  "NCHC": ["Arizona State","Western Michigan","Denver","MIAMI","Nebraska-Omaha","NORTH DAKOTA"],
  "NTDP": ["USA U-18"],
  "NTDP - USHL": ["USA U-18"],
  "OHL": ["Flint","Guelph","London","North Bay","Ottawa","Sault Ste. Marie","Owen Sound","Kitchener","Barrie","Kingston","Saginaw","Sudbury","Windsor","Mississauga","Oshawa","Brantford","Erie","Hamilton","Peterborough","Niagara","Sarnia","Brampton"],
  "OJHL": ["St. Michael's","Cobourg","North York"],
  "QMJHL": ["Moncton","Quebec","Halifax","Baie Comeau","Cape Breton","Chicoutimi","Acadie-Bathurst","Gatineau","Rouyn-Noranda","Blainville-Boisbriand","Drummondville","Sherbrooke","Rimouski","Victoriaville","Saint John","Shawinigan","Charlottetown","NEWFOUNDLAND","VAL-D'OR"],
  "RUSSIA": ["Nizhny Novgorod","CSKA","Magnitogorsk","Minsk","SKA St. Petersburg","Vityaz"],
  "RUSSIA-2": ["Bars Kazan","Chelmet","TORPEDO-GORKY NN","Voronezh","Zvezda Moscow"],
  "RUSSIA-JR.": ["CSKA Jr.","Omsk Jr.","Spartak Jr.","Ufa Jr.","Yaroslavl Jr.","Magnitogorsk Jr.","Nizhny Novgorod Jr.","Yekaterinburg Jr.","Chelyabinsk Jr.","CSKA 2","Dinamo-Shinnik Jr.","Dynamo Moscow Jr.","Dynamo St. Petersburg Jr.","Khanty-Mansiysk Jr.","SKA St. Petersburg 2","AKM Tula Jr.","LOKO-76 Yaroslavl","SKA Saint Petersburg Jr.","Tyumen Jr.","Cherepovets Jr.","MYTISCHI JR.","Nizhny Novgorod 2","NOVOSIBIRSK JR.","Omsk 2","Riga 2","Stupino Jr.","Togliatti 2","TOGLIATTI JR.","VLADIVOSTOK JR.","Yaroslavl 2","Yekaterinburg 2","Yuzhno-Sakhalinsk 2"],
  "SLOVAKIA": ["Nitra","BRATISLAVA","Poprad","TRENCIN","Zvolen"],
  "SLOVAKIA-JR.": ["Bratislava Jr."],
  "SWE-JR. U18": ["Bjorkloven U18","Brynas U18","HV 71 U18","TROJA-LJUNGBY U18"],
  "SWEDEN": ["HV 71","Orebro","Rogle","Brynas","Linkoping","LULEA","Malmo","VAXJO"],
  "SWEDEN-2": ["Sodertalje","AIK","BJORKLOVEN","Djurgarden","MODO","Mora"],
  "SWEDEN-3": ["Falu IF"],
  "SWEDEN-4": ["BORO/VETLANDA"],
  "SWEDEN-JR.": ["Farjestad Jr.","Frolunda Jr.","HV 71 Jr.","Orebro Jr.","Skelleftea Jr.","Djurgarden Jr.","Leksand Jr.","Vaxjo Jr.","Brynas Jr.","Linkoping Jr.","Modo Jr.","Rogle Jr.","AIK Jr.","Lulea Jr.","Sodertalje Jr.","Vasteras Jr.","Malmo Jr.","TIMRA JR."],
  "SWISS": ["Zug","Davos","GENEVE"],
  "SWISS-JR.": ["Fribourg Jr.","Geneve Jr.","Langnau Jr.","Zug Jr."],
  "USHL": ["Muskegon","Youngstown","Chicago","Cedar Rapids","Dubuque","Lincoln","Sioux Falls","Waterloo","Fargo","Green Bay","Madison","Sioux City","Tri-City","Des Moines","Omaha"],
  "USMAAAE": ["Elite Hockey Academy 18U"],
  "WHL": ["Seattle","Everett","Prince George","Medicine Hat","Vancouver","Brandon","Kamloops","Portland","Saskatoon","Edmonton","Kelowna","Red Deer","Spokane","Swift Current","Prince Albert","Tri-City","Victoria","Calgary","Lethbridge","Regina","Wenatchee","Winnipeg","Moose Jaw","PENTICTON"],
};

/**
 * Teams to play against, added to `TEAMS` for leagues that list too few of their own (never read when a prospect is drawn, so the drawn teams stay as they were).
 * The AHL's names are the cities of its teams; a prospect there plays under his NHL team's name.
 */
export const OPPONENTS: Record<string, string[]> = {
  AHL: ['Belleville', 'Bridgeport', 'Calgary', 'Charlotte', 'Chicago', 'Cleveland', 'Coachella Valley', 'Colorado', 'Grand Rapids', 'Hartford', 'Hershey', 'Iowa', 'Laval', 'Lehigh Valley', 'Manitoba', 'Milwaukee', 'Ontario', 'Providence', 'Rochester', 'Rockford', 'San Diego', 'San Jose', 'Springfield', 'Syracuse', 'Texas', 'Toronto', 'Tucson', 'Utica', 'Wilkes-Barre'],
  AJHL: ['Calgary', 'Camrose', 'Drumheller', 'Fort McMurray', 'Grande Prairie', 'Lloydminster'],
  'AUSTRIA-2': ['Kitzbuhel', 'Lustenau', 'Ritten', 'Sterzing', 'Gherdeina'],
  CCHA: ['Bowling Green', 'Bemidji State', 'Ferris State', 'Lake Superior State', 'Minnesota State', 'St. Thomas'],
  CCHL: ['Brockville', 'Carleton Place', 'Hawkesbury', 'Pembroke', 'Rockland'],
  DENMARK: ['Aalborg', 'Esbjerg', 'Herning', 'Odense', 'Rodovre', 'Sonderjyske'],
  'FINLAND-2': ['Kiekko-Vantaa', 'Koovee', 'Peliitat', 'Sport', 'Titaanit'],
  GOHL: ['Chatham', 'Lambton', 'Strathroy', 'Woodstock'],
  GOJHL: ['Brantford', 'Cambridge', 'Chatham', 'Guelph', 'Listowel'],
  LATVIA: ['Mogo', 'Kurbads', 'Liepaja', 'Prizma'],
  MJHL: ['Dauphin', 'Neepawa', 'Portage', 'Selkirk', 'Virden', 'Winkler'],
  NAHL: ['Anchorage', 'Fairbanks', 'Janesville', 'Kenai River', 'Shreveport', 'Springfield'],
  OJHL: ['Aurora', 'Buffalo', 'Georgetown', 'Oakville', 'Toronto', 'Trenton'],
  'SLOVAKIA-JR.': ['Kosice Jr.', 'Poprad Jr.', 'Trencin Jr.', 'Zvolen Jr.'],
  'SWEDEN-3': ['Kiruna', 'Mariestad', 'Nybro', 'Vimmerby', 'Visby'],
  'SWEDEN-4': ['Alvsjo', 'Boras', 'Hudiksvall', 'Orsa'],
  USMAAAE: ['Chicago Mission', 'Little Caesars', 'Shattuck-St. Mary\'s', 'Compuware'],
  'HIGH-CT': ['Hotchkiss', 'Kent', 'Salisbury', 'Westminster'],
  'HIGH-IN': ['Brebeuf', 'Cathedral', 'Park Tudor', 'Zionsville'],
  'HIGH-NY': ['Brooks', 'Canisius', 'Nichols', 'Saint Joseph'],
  'HIGH-ON': ['Appleby', 'Lakefield', 'Pickering College', 'Ridley'],
  'HIGH-RI': ['La Salle', 'Mount Saint Charles', 'Portsmouth Abbey', 'Toll Gate'],
  'KAZAKHSTAN U20': ['Almaty U20', 'Astana U20', 'Karaganda U20', 'Temirtau U20'],
};
