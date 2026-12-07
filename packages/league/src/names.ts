/**
 * Names for rookies: nine countries with a share each (TUNING.rookies.countries) and their own lists of first and last
 * names. A name is drawn country first (by share), then a first and a last name; `drawName` never returns a full name in
 * `taken`.
 */
const words = (s: string): string[] => s.trim().split(/\s+/);

export type Country = { name: string; first: string[]; last: string[] };

export const COUNTRIES: Country[] = [
  {
    name: 'Canada',
    first: words(`Aiden Alex Andrew Ben Blake Braden Brady Brandon Brayden Caleb Cameron Carter Chase Cole Connor Cooper Dalton Dawson Dylan Ethan Evan Gavin Hayden Hudson Jack Jacob Jake Jordan Jaxon Kaiden Landon Liam Logan Lucas Mason Matthew Nathan Nolan Owen Parker Quinn Ryan Ryder Sawyer Scott Sean Spencer Tanner Tristan Tyler Wyatt Zach Jared Kyle Trevor Colby Riley Reid Shane Dustin Mitchell`),
    last: words(`Anderson Bailey Barrett Beaulieu Bélanger Bergeron Bouchard Boucher Brooks Brown Campbell Carter Chartrand Clarke Collins Cormier Côté Crawford Cunningham Dagenais Dawson Desrochers Dion Doucet Dubois Dufour Dumont Duncan Dupuis Ellis Faulkner Fisher Fleming Fontaine Forbes Fortin Fraser Gagnon Gallant Gauthier Gill Girard Graham Grant Hamilton Harper Hart Hawkins Henderson Hicks Hogan Hunter Jacobs Johnston Kane Keller Kelly Kerr Lachance Lacroix Lalonde Lambert Landry Langlois Lapointe Larocque Leblanc Leclerc Lefebvre Léger Lemieux Lévesque MacDonald MacKay MacLeod Marchand Martel Martin Mathieu McAllister McBride McCormick McDonald McGregor McKenzie Mercer Miller Mitchell Morin Morrison Murray Nadeau Nelson Nixon Ouellet Paquette Patterson Pelletier Perron Poirier Porter Proulx Reid Richard Ritchie Robertson Rousseau Roy Sanders Savard Scott Sinclair Smith Sutherland Tanguay Tessier Thibault Thompson Tremblay Turcotte Vachon Vaillancourt Walker Watson Wilson Wright Young`),
  },
  {
    name: 'USA',
    first: words(`Aaron Adam Austin Bradley Brett Bryce Caden Casey Chris Clay Colton Craig Dakota Derek Drew Eric Garrett Grant Hunter Ian Jackson Jason Jeremy Josh Justin Keegan Kevin Kyle Lance Luke Mark Max Michael Nick Noah Patrick Peter Preston Rhett Ross Ryan Seth Shane Shawn Tate Taylor Tommy Travis Trent Troy Tucker Vince Will Zane Brock Cody Grayson Jonah Miles Wade`),
    last: words(`Abbott Adams Allen Anders Baker Barnes Bell Bennett Black Bowman Boyd Bradley Brennan Brewer Bryant Burke Burns Butler Carlson Chapman Coleman Connolly Cook Cooper Cox Daniels Davis Dixon Donovan Doyle Duffy Edwards Evans Farrell Fitzgerald Flynn Foster Gallagher Garrett Gibson Gordon Gray Green Griffin Hall Hansen Harris Hayes Henry Hoffman Holland Howard Hughes Hurley Jackson James Jensen Jones Kaplan Kennedy King Knight Larson Lawson Lewis Logan Lynch Madden Malone Marshall Matthews Maxwell Meyer Moore Morgan Murphy Newman Nolan Olson Owens Palmer Parker Perry Peters Phillips Powell Price Quinn Ramsey Reed Reynolds Rhodes Riley Roberts Rogers Russell Ryan Sanders Schmidt Shaw Simmons Sullivan Sweeney Taylor Thomas Tucker Turner Wallace Ward Warren Watts Webb Wells West White Williams Wood Wright`),
  },
  {
    name: 'Sweden',
    first: words(`Adam Albin Alexander Anton Axel Carl Casper Daniel Elias Emil Erik Filip Gustav Hugo Isak Jakob Jesper Joel Johan Jonas Kasper Leo Linus Love Ludvig Magnus Marcus Mattias Max Melker Nils Noel Olle Oliver Oscar Pontus Rasmus Robin Samuel Sebastian Simon Theo Tobias Viktor Vilgot William Wilhelm Alvin Edvin Fredrik Hampus Lukas Mikael Niklas Patrik Staffan Tim Victor Anders`),
    last: words(`Abrahamsson Alm Andersson Arvidsson Axelsson Bengtsson Berg Bergström Björk Blomqvist Bolin Boström Carlsson Dahl Dahlberg Edberg Ek Eklund Ekström Engström Eriksson Falk Fors Forsberg Fredriksson Friberg Gustafsson Hagström Hallberg Hansson Hedlund Hellström Holm Holmgren Isaksson Jakobsson Jansson Jarl Johansson Jonsson Karlsson Klingberg Lange Larsson Lilja Lind Lindberg Lindgren Lindholm Lindqvist Lindström Ljungberg Lundberg Lundgren Lundin Lundqvist Magnusson Malm Månsson Mattsson Nilsson Nordin Nordström Norén Nyberg Nyström Olofsson Olsson Palm Pettersson Ploman Rask Reinholdsson Roos Rosén Sandberg Sandström Selin Sjöberg Sjögren Sjöström Skoglund Strand Ström Strömberg Sundberg Sundqvist Svensson Söderberg Thorell Törnqvist Ulfsson Wahlberg Wallin Wennberg Westberg Westerlund Wiklund Wikström Wirén Åberg Åkesson Ålund Öberg Öhman Östberg Östlund Öström Ekblad Hjalmarsson Kihlström Rydén Stenlund`),
  },
  {
    name: 'Finland',
    first: words(`Aarne Aatu Aleksi Antti Arttu Eemeli Eetu Elias Emil Eino Henri Ilmari Jami Jari Joel Joona Juho Jukka Julius Jussi Kalle Kasper Kimmo Lassi Leevi Markus Mikael Miro Niko Olli Onni Oskari Otto Pekka Petri Roope Saku Samuli Santeri Sami Tapio Teemu Tuomas Tuukka Valtteri Veeti Verneri Vilho Ville Waltteri Aku Atte Eero Henrik Jesse Konsta Matias Mauri Rasmus Topias`),
    last: words(`Aaltonen Ahonen Alanen Anttila Erkkilä Halonen Hakala Heikkilä Heino Heinonen Hietanen Hiltunen Hirvonen Hokkanen Holappa Honkanen Huttunen Häkkinen Hänninen Immonen Jääskeläinen Jokinen Jokela Juntunen Järvinen Kallio Kangas Karhunen Karjalainen Karppinen Kauppinen Keränen Kinnunen Kiviniemi Koivisto Koivunen Kokkonen Koskela Koskinen Kotilainen Kovanen Kuisma Kuusela Kärkkäinen Laakso Lahtinen Laine Lampinen Lappalainen Laukkanen Lehtinen Lehto Lehtonen Leinonen Lehtimäki Lindroos Linna Lähteenmäki Mäkelä Mäkinen Mäntylä Manninen Marttinen Miettinen Moilanen Mustonen Mattila Niemelä Niemi Nieminen Nikkola Nurmi Nurminen Ojala Oksanen Paananen Pakarinen Parkkinen Peltola Peltonen Penttinen Pesonen Pietilä Pitkänen Piirainen Pulkkinen Rantala Rantanen Rautio Rissanen Rönkkö Saarinen Salmela Salmi Salminen Salo Savolainen Seppälä Sihvonen Silvennoinen Sirola Suominen Taskinen Tervo Tikkanen Toivonen Tuomi Turunen Tähtinen Uotila Vainio Valkonen Vartiainen Virtanen Väisänen Ylönen Ylitalo Åberg`),
  },
  {
    name: 'Czechia',
    first: words(`Adam Aleš Antonín Daniel David Dominik Filip Jakub Jan Jaroslav Jindřich Jiří Josef Kamil Karel Lukáš Marek Martin Matěj Michal Miloš Miroslav Ondřej Patrik Pavel Petr Radek Radim Roman Samuel Štěpán Šimon Tomáš Václav Vít Vladimír Vojtěch Zdeněk Bedřich Dalibor Denis Ivo Jonáš Libor Ludvík Oldřich Rostislav Robin Stanislav Tadeáš Viktor Vilém Lubomír Radovan Matyáš Erik Jáchym Tobiáš`),
    last: words(`Beneš Bartoš Bednář Blažek Bureš Čermák Černý Dostál Doležal Dvořák Fiala Fišer Hájek Havlík Hlaváč Holub Horák Hrubý Jelínek Kadlec Kolář Kopecký Kovář Král Kratochvíl Krejčí Kubát Kučera Kříž Malý Marek Matoušek Mareš Moravec Novák Novotný Nový Pavlík Pokorný Polák Procházka Průša Růžička Řezník Sedláček Skála Šebesta Šimek Slavík Soukup Staněk Stejskal Šťastný Svoboda Světlík Šustr Tichý Toman Urban Vaněk Veselý Vlček Vojtek Zeman Zelenka Zíka Žák Adamec Babka Bezdíček Bílek Boháč Brabec Cibulka Dušek Ficek Fojtík Gregor Halada Hanák Havel Hejda Holan Hora Hrdina Hruška Janda Jirásek Kaňka Klíma Kocourek Konečný Kozák Krása Kuchař Lukeš Macek Mach Machala Mikulík Mráz Nedbal Němec Opletal Pecka Peřina Petr Plíšek Pospíšil Ptáček Rada Rýdl Sýkora Straka Šafránek Tomek Vacek Vrána`),
  },
  {
    name: 'Russia',
    first: words(`Aleksandr Aleksei Anatoli Andrei Anton Artem Artur Boris Daniil Danila Denis Dmitri Egor Evgeni Fedor Gleb Grigori Igor Ilya Ivan Kirill Konstantin Lev Maksim Matvei Mikhail Nikita Nikolai Oleg Pavel Pyotr Roman Ruslan Semyon Sergei Stanislav Timur Vadim Valeri Vasili Viktor Vitali Vladimir Vladislav Yaroslav Yuri Yegor Zakhar Arseni Bogdan Georgi Leonid Mark Rodion Savva Stepan Svyatoslav Timofei Tikhon`),
    last: words(`Abramov Afanasyev Alekseyev Andreyev Antonov Arkhipov Baranov Belov Bobrov Bogdanov Borisov Bykov Chernov Davydov Denisov Dmitriyev Dorofeyev Efimov Egorov Ermakov Fedorov Filatov Frolov Galkin Gavrilov Golubev Gorbunov Gordeyev Grigoryev Gusev Ignatov Ilyin Isakov Ivanov Kalinin Karpov Kazakov Kharitonov Kiselyov Klimov Kolesnikov Komarov Konovalov Korolev Kostin Kovalev Kozlov Krasnov Kudryavtsev Kuzmin Kuznetsov Larionov Lazarev Lebedev Loginov Lukin Makarov Maksimov Malyshev Markov Medvedev Melnikov Mironov Morozov Nazarov Nikiforov Nikitin Novikov Orlov Osipov Panov Pavlov Petrov Pletnev Polyakov Popov Prokhorov Romanov Rozhkov Rybakov Safonov Samoilov Savin Semyonov Shestakov Shilov Sidorov Smirnov Sokolov Solovyov Sorokin Stepanov Suvorov Tarasov Tikhonov Titov Trofimov Ushakov Vasilyev Vinogradov Volkov Voronin Yakovlev Yefimov Zaitsev Zakharov Zhukov Zimin Zotov Zubov`),
  },
  {
    name: 'Slovakia',
    first: words(`Adrián Andrej Dávid Dominik Erik Filip Jakub Juraj Ladislav Marek Martin Matúš Michal Miloš Patrik Peter Radoslav Róbert Samuel Šimon Tomáš Viktor Vladimír Branislav Ján`),
    last: words(`Baláž Barták Bielik Čech Dubovský Gajdoš Hudák Hrušovský Jurčo Kollár Kováč Kubiš Lipták Majerčík Mikuš Nagy Oravec Pavlík Remeň Sloboda Šimko Tóth Urbanec Valent Záhradník`),
  },
  {
    name: 'Germany',
    first: words(`Alexander Andreas Benedikt Christian Daniel Fabian Felix Florian Jonas Julian Kilian Leon Lukas Marcel Mathias Maximilian Moritz Niklas Noah Paul Philipp Sebastian Stefan Tim Tobias`),
    last: words(`Bauer Baumann Becker Brandt Ehrlich Fischer Franke Gruber Hartmann Hoffmann Keller Klein Köhler Krämer Lang Maier Neumann Richter Schäfer Schmid Schneider Schröder Vogel Weber Zimmermann`),
  },
  {
    name: 'Switzerland',
    first: words(`Aurel Dario Fabio Gian Jan Joël Kevin Lars Lorenz Luca Marco Marc Mattia Nico Noah Pascal Raphael Reto Sandro Silvan Simon Tim Timo Valentin Yannick`),
    last: words(`Aebischer Baumgartner Berger Bernasconi Bianchi Brunner Ferrari Frei Gerber Hofmann Huber Jäger Käser Keller Meier Moser Müller Odermatt Rossi Schmid Steiner Suter Vogel Weibel Zürcher`),
  },
];

/** One country, by the shares (`shares[i]` for COUNTRIES[i]). */
export function drawCountry(rnd: () => number, shares: readonly number[]): Country {
  const total = shares.reduce((a, b) => a + b, 0);
  let x = rnd() * total;
  for (let i = 0; i < COUNTRIES.length; i++) { x -= shares[i] ?? 0; if (x < 0) return COUNTRIES[i]!; }
  return COUNTRIES[0]!;
}

/**
 * A full name not in `taken` (the same stream gives the same name). A country whose combinations are mostly taken is
 * left for the next one; nothing throws and nothing loops without end.
 */
export function drawName(rnd: () => number, shares: readonly number[], taken?: ReadonlySet<string>): string {
  let name = '', last = COUNTRIES[0]!;
  for (let tries = 0; tries < 200; tries++) {
    last = drawCountry(rnd, shares);
    name = `${last.first[Math.floor(rnd() * last.first.length)]!} ${last.last[Math.floor(rnd() * last.last.length)]!}`;
    if (taken === undefined || !taken.has(name)) return name;
  }
  // Walk the countries from the last one drawn, every combination in order.
  const at = COUNTRIES.indexOf(last);
  for (let k = 0; k < COUNTRIES.length; k++) {
    const c = COUNTRIES[(at + k) % COUNTRIES.length]!;
    for (const f of c.first) for (const l of c.last) if (!taken!.has(`${f} ${l}`)) return `${f} ${l}`;
  }
  // Every combination of every country taken: number the last draw.
  for (let k = 2; ; k++) if (!taken!.has(`${name} ${k}`)) return `${name} ${k}`;
}

/** The pools of the countries under the "Other" share (a dozen names each), by country code. */
export const OTHER_POOLS: Record<string, Country> = {
  LVA: { name: 'Latvia', first: words(`Arturs Davis Edgars Janis Kristaps Martins Niks Rihards Roberts Sandis Toms Valters`), last: words(`Balodis Berzins Bumbulis Dzintars Kalnins Kruze Liepins Ozolins Petersons Sprogis Vitols Zarins`) },
  DNK: { name: 'Denmark', first: words(`Anders Christian Frederik Jesper Kasper Lasse Mads Mikkel Morten Nikolaj Rasmus Simon`), last: words(`Andersen Christensen Hansen Jensen Jorgensen Kristensen Larsen Madsen Moller Nielsen Pedersen Rasmussen`) },
  NOR: { name: 'Norway', first: words(`Andreas Eirik Henrik Jonas Kristian Magnus Mats Ole Sander Sebastian Thomas Trond`), last: words(`Berg Bakke Dahl Eriksen Haugen Hansen Johansen Kristiansen Larsen Nilsen Olsen Solberg`) },
  AUT: { name: 'Austria', first: words(`Alexander Dominik Florian Lukas Manuel Marco Mario Matthias Paul Patrick Stefan Thomas`), last: words(`Bauer Gruber Hofer Huber Leitner Maier Moser Pichler Steiner Wagner Wimmer Winkler`) },
};

/** The name pool for a country code (BLR draws from Russia's pool; "Other" codes from OTHER_POOLS). */
export function poolFor(code: string): Country {
  const by = (n: string): Country => COUNTRIES.find((c) => c.name === n)!;
  switch (code) {
    case 'CAN': return by('Canada');
    case 'USA': return by('USA');
    case 'SWE': return by('Sweden');
    case 'FIN': return by('Finland');
    case 'CZE': return by('Czechia');
    case 'RUS': case 'BLR': return by('Russia');
    case 'SVK': return by('Slovakia');
    case 'DEU': return by('Germany');
    case 'CHE': return by('Switzerland');
    default: return OTHER_POOLS[code] ?? by('Canada');
  }
}

/** A full name from one country's pool, not in `taken` (the same stream gives the same name; a taken name is redrawn, then the pool is walked, then numbered). */
export function drawNameFrom(rnd: () => number, country: Country, taken: ReadonlySet<string>): string {
  let name = '';
  for (let tries = 0; tries < 100; tries++) {
    name = `${country.first[Math.floor(rnd() * country.first.length)]!} ${country.last[Math.floor(rnd() * country.last.length)]!}`;
    if (!taken.has(name)) return name;
  }
  for (const f of country.first) for (const l of country.last) if (!taken.has(`${f} ${l}`)) return `${f} ${l}`;
  for (let k = 2; ; k++) if (!taken.has(`${name} ${k}`)) return `${name} ${k}`;
}
