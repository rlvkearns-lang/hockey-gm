/**
 * Additional listed forward positions, for display and browsing only.
 * Elite Prospects team rosters, 2026-27 (checked 2026-12-23). Match to
 * league.json by unique normalized name, age within one year and listed position.
 * Keep the NHL ID and explicit roles only. No guesses for W, F, or shot side.
 * The game's primary position still determines coach and simulation behaviour.
 */
type Forward = 'C' | 'LW' | 'RW';
const roles: Readonly<Record<string, readonly [Forward, Forward]>> = {
  // https://www.eliteprospects.com/team/1580/anaheim-ducks
  8484153: ['C', 'LW'], // Leo Carlsson
  8481538: ['RW', 'LW'], // Judd Caulfield
  8482118: ['RW', 'C'], // Sam Colangelo
  8483445: ['LW', 'RW'], // Cutter Gauthier
  8475798: ['C', 'LW'], // Mikael Granlund
  8478421: ['LW', 'RW'], // A.J. Greer
  8473986: ['LW', 'RW'], // Alex Killorn
  8482408: ['LW', 'RW'], // Jeff Malott
  8481754: ['C', 'LW'], // Nikita Nesterenko
  8480068: ['C', 'LW'], // Ryan Poehling
  8484762: ['RW', 'LW'], // Beckett Sennecke
  8478873: ['RW', 'C'], // Troy Terry
  8478366: ['RW', 'LW'], // Frank Vatrano
  8485512: ['C', 'LW'], // Tim Washe
  // https://www.eliteprospects.com/team/52/boston-bruins
  8479987: ['C', 'RW'], // Morgan Geekie
  8485395: ['C', 'LW'], // James Hagens
  8479661: ['LW', 'RW'], // Tanner Jeannot
  8480355: ['C', 'RW'], // Mark Kastelic
  8482177: ['C', 'LW'], // Marat Khusnutdinov
  8476374: ['C', 'LW'], // Sean Kuraly
  8477496: ['C', 'RW'], // Elias Lindholm
  8483489: ['C', 'LW'], // Fraser Minten
  8479999: ['C', 'LW'], // Casey Mittelstadt
  8482175: ['RW', 'LW'], // JJ Peterka
  8483505: ['C', 'RW'], // Matthew Poitras
  8478401: ['C', 'LW'], // Pavel Zacha
  // https://www.eliteprospects.com/team/53/buffalo-sabres
  8475842: ['C', 'RW'], // Sam Carrick
  8479941: ['RW', 'C'], // Justin Danforth
  8484797: ['C', 'RW'], // Konsta Helenius
  8482896: ['C', 'LW'], // Tyson Kozak
  8479359: ['LW', 'RW'], // Beck Malenstyn
  8480064: ['C', 'LW'], // Josh Norris
  8482097: ['RW', 'LW'], // Jack Quinn
  8475722: ['LW', 'RW'], // Jason Zucker
  8483500: ['C', 'LW'], // Noah Ostlund
  // https://www.eliteprospects.com/team/54/calgary-flames
  8474150: ['C', 'LW'], // Mikael Backlund
  8484154: ['C', 'LW'], // Jonathan Castagna
  8482679: ['RW', 'LW'], // Matt Coronato
  8480797: ['LW', 'RW'], // Joel Farabee
  8480028: ['C', 'LW'], // Morgan Frost
  8484860: ['RW', 'LW'], // Matvei Gridin
  8476456: ['LW', 'RW'], // Jonathan Huberdeau
  8483609: ['RW', 'LW'], // Adam Klapka
  8482747: ['LW', 'RW'], // Brennan Othmann
  8476458: ['C', 'RW'], // Ryan Strome
  8484234: ['LW', 'RW'], // Aydar Suniev
  // https://www.eliteprospects.com/team/55/carolina-hurricanes
  8482809: ['RW', 'C'], // Jackson Blake
  8477478: ['LW', 'RW'], // William Carrier
  8477940: ['LW', 'RW'], // Nikolaj Ehlers
  8476873: ['LW', 'C'], // Mark Jankowski
  8480829: ['C', 'LW'], // Jesperi Kotkaniemi
  8480762: ['LW', 'RW'], // Eric Robinson
  8473533: ['C', 'LW'], // Jordan Staal
  8482702: ['C', 'RW'], // Logan Stankoven
  8480830: ['RW', 'LW'], // Andrei Svechnikov
  // https://www.eliteprospects.com/team/56/chicago-blackhawks
  8484144: ['C', 'LW'], // Connor Bedard
  8477479: ['LW', 'RW'], // Tyler Bertuzzi
  8485554: ['LW', 'RW'], // Dillon Boucher
  8485391: ['C', 'LW'], // Anton Frondell
  8476822: ['C', 'RW'], // Luke Glendening
  8483450: ['C', 'RW'], // Ryan Greene
  8474141: ['RW', 'LW'], // Patrick Kane
  8484390: ['RW', 'C'], // Roman Kantserov
  8484197: ['C', 'LW'], // Oliver Moore
  8483493: ['C', 'RW'], // Frank Nazar
  // https://www.eliteprospects.com/team/57/colorado-avalanche
  8486171: ['RW', 'C'], // T.J. Hughes
  8475172: ['C', 'LW'], // Nazem Kadri
  8480448: ['C', 'LW'], // Parker Kelly
  8482742: ['LW', 'C'], // Zachary L'Heureux
  8477476: ['LW', 'RW'], // Artturi Lehkonen
  8480039: ['C', 'RW'], // Martin Necas
  8475754: ['C', 'LW'], // Brock Nelson
  8481186: ['RW', 'C'], // Logan O'Connor
  8478462: ['C', 'RW'], // Nicolas Roy
  // https://www.eliteprospects.com/team/58/columbus-blue-jackets
  8475745: ['C', 'RW'], // Charlie Coyle
  8483432: ['C', 'LW'], // Luca Del Bel Belluz
  8484166: ['C', 'LW'], // Adam Fantilli
  8478856: ['RW', 'LW'], // Conor Garland
  8482720: ['LW', 'RW'], // Matthew Knies
  8479066: ['LW', 'RW'], // Ryan Lomberg
  8480806: ['C', 'LW'], // Isac Lundeström
  8477497: ['C', 'LW'], // Sean Monahan
  8477501: ['RW', 'LW'], // Valeri Nichushkin
  8479671: ['RW', 'LW'], // Mathieu Olivier
  8482451: ['LW', 'C'], // Mikael Pyyhtia
  8482705: ['C', 'LW'], // Cole Sillinger
  8481716: ['LW', 'C'], // Dmitri Voronkov
  8485469: ['C', 'RW'], // Jack Williams
  // https://www.eliteprospects.com/team/59/dallas-stars
  8480840: ['C', 'LW'], // Oskar Bäck
  8476889: ['C', 'LW'], // Radek Faksa
  8478449: ['C', 'LW'], // Roope Hintz
  8484829: ['C', 'LW'], // Justin Hryckowian
  8484938: ['RW', 'C'], // Arttu Hyry
  8482740: ['C', 'RW'], // Wyatt Johnston
  8481641: ['LW', 'RW'], // Joel Kiviranta
  8474102: ['LW', 'RW'], // David Perron
  8480027: ['LW', 'RW'], // Jason Robertson
  8475794: ['C', 'RW'], // Tyler Seguin
  8479351: ['C', 'LW'], // Sam Steel
  // https://www.eliteprospects.com/team/60/detroit-red-wings
  8478891: ['C', 'RW'], // Mason Appleton
  8478042: ['LW', 'RW'], // Viktor Arvidsson
  8484794: ['RW', 'LW'], // Michael Brandsegg-Nygård
  8477429: ['C', 'LW'], // Andrew Copp
  8481523: ['C', 'RW'], // Kirby Dach
  8479337: ['RW', 'LW'], // Alex DeBrincat
  8484471: ['C', 'LW'], // Emmitt Finnie
  8483464: ['C', 'LW'], // Marco Kasper
  8482802: ['LW', 'RW'], // Carter Mazur
  8479992: ['C', 'LW'], // Michael Rasmussen
  8482078: ['LW', 'RW'], // Lucas Raymond
  // https://www.eliteprospects.com/team/61/edmonton-oilers
  8479638: ['RW', 'LW'], // Justin Brazeau
  8482703: ['C', 'LW'], // Colton Dach
  8477450: ['C', 'LW'], // Jason Dickinson
  8480842: ['C', 'LW'], // Filip Hallander
  8479368: ['LW', 'RW'], // Max Jones
  8478472: ['RW', 'LW'], // Mathieu Joseph
  // https://www.eliteprospects.com/team/62/florida-panthers
  8477935: ['C', 'LW'], // Sam Bennett
  8474189: ['C', 'LW'], // Lars Eller
  8479981: ['LW', 'RW'], // Jonah Gadjovich
  8477903: ['RW', 'LW'], // Garnet Hathaway
  8478147: ['LW', 'RW'], // Bokondji Imama
  8482113: ['C', 'LW'], // Anton Lundell
  8480185: ['C', 'LW'], // Eetu Luostarinen
  8477933: ['C', 'RW'], // Sam Reinhart
  8479314: ['LW', 'RW'], // Matthew Tkachuk
  8477409: ['C', 'LW'], // Carter Verhaeghe
  8483771: ['LW', 'RW'], // Sandis Vilmanis
  // https://www.eliteprospects.com/team/79/los-angeles-kings
  8476469: ['RW', 'LW'], // Joel Armia
  8477942: ['LW', 'RW'], // Kevin Fiala
  8475287: ['LW', 'C'], // Erik Haula
  8482726: ['C', 'LW'], // Samuel Helenius
  8482155: ['RW', 'LW'], // Alex Laferriere
  8476872: ['C', 'LW'], // Scott Laughton
  8481732: ['LW', 'C'], // Andre Lee
  // https://www.eliteprospects.com/team/63/minnesota-wild
  8481557: ['LW', 'RW'], // Matt Boldy
  8476399: ['LW', 'RW'], // Blake Coleman
  8475220: ['LW', 'RW'], // Marcus Foligno
  8473422: ['LW', 'RW'], // Nick Foligno
  8477451: ['RW', 'C'], // Ryan Hartman
  8477446: ['C', 'RW'], // Michael McCarron
  8485702: ['RW', 'C'], // Maxim Shabanov
  8481477: ['C', 'LW'], // Nico Sturm
  8478508: ['C', 'LW'], // Yakov Trenin
  8483525: ['RW', 'C'], // Danila Yurov
  // https://www.eliteprospects.com/team/64/montreal-canadiens
  8476981: ['RW', 'LW'], // Josh Anderson
  8481540: ['RW', 'LW'], // Cole Caufield
  8476479: ['C', 'LW'], // Phillip Danault
  8484984: ['RW', 'C'], // Ivan Demidov
  8478133: ['C', 'RW'], // Jake Evans
  8475184: ['LW', 'RW'], // Chris Kreider
  8481618: ['C', 'LW'], // Alex Newhook
  8483515: ['LW', 'RW'], // Juraj Slafkovský
  8480074: ['LW', 'C'], // Alexandre Texier
  // https://www.eliteprospects.com/team/65/nashville-predators
  8482145: ['C', 'RW'], // Mavrik Bourque
  8480835: ['C', 'LW'], // Jack Drury
  8481535: ['LW', 'RW'], // Nils Hoglander
  8475799: ['RW', 'LW'], // Nino Niederreiter
  // https://www.eliteprospects.com/team/66/new-jersey-devils
  8480003: ['C', 'LW'], // Jesper Boqvist
  8479407: ['LW', 'RW'], // Jesper Bratt
  8477015: ['RW', 'LW'], // Connor Brown
  8479996: ['C', 'RW'], // Cody Glass
  8480002: ['C', 'LW'], // Nico Hischier
  8481559: ['C', 'LW'], // Jack Hughes
  8483695: ['C', 'LW'], // Amadeus Lombardi
  8477511: ['RW', 'LW'], // Anthony Mantha
  8478414: ['RW', 'LW'], // Timo Meier
  // https://www.eliteprospects.com/team/67/new-york-islanders
  8478445: ['C', 'RW'], // Mathew Barzal
  8478115: ['LW', 'RW'], // Pierre Engvall
  8482476: ['LW', 'RW'], // Emil Heineman
  8481601: ['RW', 'LW'], // Simon Holmstrom
  8481711: ['LW', 'RW'], // Matias Maccelli
  8476292: ['LW', 'RW'], // Ondrej Palat
  // https://www.eliteprospects.com/team/68/new-york-rangers
  8482877: ['RW', 'LW'], // Jaroslav Chmelar
  8482157: ['LW', 'RW'], // Will Cuylle
  8481604: ['RW', 'LW'], // Pavel Dorofeyev
  8481789: ['LW', 'C'], // Tye Kartye
  8482109: ['LW', 'RW'], // Alexis Lafrenière
  8480802: ['C', 'LW'], // Ryan McLeod
  8479390: ['RW', 'LW'], // Taylor Raddysh
  8482460: ['C', 'RW'], // Matt Rempe
  8480009: ['RW', 'LW'], // Eeli Tolvanen
  // https://www.eliteprospects.com/team/69/ottawa-senators
  8480208: ['RW', 'C'], // Drake Batherson
  8477444: ['LW', 'RW'], // Andre Burakovsky
  8476393: ['C', 'LW'], // Nick Cousins
  8481528: ['C', 'RW'], // Dylan Cozens
  8482667: ['LW', 'C'], // William Eklund
  8477998: ['LW', 'C'], // Warren Foegele
  8482092: ['C', 'LW'], // Ridly Greig
  8483676: ['C', 'LW'], // Stephen Halliday
  8478173: ['RW', 'LW'], // Hayden Hodgson
  8482116: ['C', 'LW'], // Tim Stützle
  8480188: ['LW', 'RW'], // Fabian Zetterlund
  // https://www.eliteprospects.com/team/70/philadelphia-flyers
  8484142: ['C', 'LW'], // Denver Barkey
  8478047: ['LW', 'RW'], // Michael Bunting
  8480220: ['LW', 'C'], // Noah Cates
  8477989: ['C', 'LW'], // Christian Dvorak
  8483787: ['RW', 'C'], // Cole Knuble
  8478439: ['RW', 'LW'], // Travis Konecny
  8480015: ['RW', 'LW'], // Owen Tippett
  // https://www.eliteprospects.com/team/71/pittsburgh-penguins
  8483833: ['C', 'RW'], // Atley Calvert
  8482475: ['RW', 'LW'], // Egor Chinakhov
  8480980: ['C', 'LW'], // Connor Dewar
  8481481: ['C', 'LW'], // Blake Lizotte
  8481582: ['LW', 'RW'], // Nick Robertson
  8475810: ['RW', 'LW'], // Bryan Rust
  8481725: ['LW', 'RW'], // Elmer Soderblom
  // https://www.eliteprospects.com/team/73/san-jose-sharks
  8484801: ['C', 'LW'], // Macklin Celebrini
  8484911: ['RW', 'C'], // Collin Graf
  8478975: ['LW', 'C'], // Mason Marchment
  8485402: ['C', 'LW'], // Michael Misa
  8482859: ['C', 'LW'], // Zack Ostapchuk
  8484227: ['C', 'RW'], // Will Smith
  8486103: ['LW', 'RW'], // Ivar Stenberg
  8477505: ['C', 'LW'], // Alexander Wennberg
  // https://www.eliteprospects.com/team/27336/seattle-kraken
  8484800: ['C', 'LW'], // Berkly Catton
  8480876: ['C', 'LW'], // Curtis Douglas
  8483442: ['RW', 'LW'], // Jagger Firkus
  8477919: ['C', 'RW'], // Frederick Gaudreau
  8481554: ['RW', 'C'], // Kaapo Kakko
  8482259: ['C', 'LW'], // Bobby McMann
  8482874: ['RW', 'LW'], // Jacob Melanson
  8483570: ['C', 'LW'], // Ben Meyers
  8482713: ['RW', 'C'], // Mackie Samoskevich
  8476905: ['C', 'LW'], // Chandler Stephenson
  8482751: ['C', 'RW'], // Ryan Winterton
  // https://www.eliteprospects.com/team/74/st-louis-blues
  8481013: ['RW', 'LW'], // Jonatan Berggren
  8479346: ['C', 'LW'], // Dillon Dube
  8477527: ['LW', 'RW'], // Ross Johnston
  8482745: ['C', 'LW'], // Mason McTavish
  8482089: ['LW', 'RW'], // Jake Neighbours
  8484230: ['C', 'LW'], // Otto Stenberg
  8480023: ['C', 'RW'], // Robert Thomas
  // https://www.eliteprospects.com/team/75/tampa-bay-lightning
  8483447: ['C', 'RW'], // Conor Geekie
  8482201: ['C', 'LW'], // Gage Goncalves
  8482518: ['C', 'RW'], // Lucas Mercuri
  8481624: ['RW', 'LW'], // Ilya Mikheyev
  8484770: ['RW', 'C'], // Sam O'Reilly
  8477149: ['RW', 'LW'], // Scott Sabourin
  8479705: ['LW', 'RW'], // Jeffrey Viel
  // https://www.eliteprospects.com/team/76/toronto-maple-leafs
  8479520: ['LW', 'RW'], // Brandon Duhaime
  8478057: ['C', 'LW'], // Dakota Joshua
  8479772: ['RW', 'C'], // Zack MacEwen
  8480893: ['RW', 'LW'], // Kirill Marchenko
  8477426: ['LW', 'C'], // Nick Paul
  8478458: ['C', 'RW'], // Jack Roslovic
  8476925: ['C', 'RW'], // Colton Sissons
  8475166: ['C', 'LW'], // John Tavares
  8477425: ['LW', 'RW'], // Miles Wood
  // https://www.eliteprospects.com/team/40261/utah-mammoth
  8485594: ['RW', 'LW'], // Yegor Borikov
  8483431: ['C', 'LW'], // Logan Cooley
  8478474: ['LW', 'RW'], // Lawson Crouse
  8482699: ['RW', 'LW'], // Dylan Guenther
  8480849: ['C', 'LW'], // Barrett Hayton
  8479343: ['RW', 'LW'], // Clayton Keller
  8480855: ['C', 'LW'], // Jack McBain
  8477070: ['C', 'LW'], // Liam O'Brien
  8477951: ['C', 'RW'], // Nick Schmaltz
  8478831: ['C', 'RW'], // Kevin Stenlund
  8479977: ['RW', 'LW'], // Kailer Yamamoto
  // https://www.eliteprospects.com/team/77/vancouver-canucks
  8483395: ['LW', 'RW'], // Arshdeep Bains
  8478444: ['RW', 'LW'], // Brock Boeser
  8481024: ['C', 'RW'], // Linus Karlsson
  8483476: ['RW', 'LW'], // Jonathan Lekkerimäki
  8484406: ['C', 'LW'], // Ty Mueller
  8482055: ['LW', 'RW'], // Drew O'Connor
  8484901: ['C', 'LW'], // Jacob Quillan
  8481133: ['LW', 'RW'], // Cole Reinhardt
  8481163: ['C', 'RW'], // Chase Wouters
  // https://www.eliteprospects.com/team/22211/vegas-golden-knights
  8483890: ['RW', 'LW'], // Braeden Bowman
  8475343: ['C', 'RW'], // Nic Dowd
  8483553: ['C', 'RW'], // Marc Gatcomb
  8476881: ['C', 'LW'], // Tomas Hertl
  8479353: ['C', 'LW'], // Brett Howden
  8481534: ['C', 'RW'], // Raphael Lavoie
  8478109: ['LW', 'RW'], // Victor Olofsson
  // https://www.eliteprospects.com/team/78/washington-capitals
  8478463: ['RW', 'LW'], // Anthony Beauvillier
  8484186: ['RW', 'C'], // Ryan Leonard
  8484999: ['LW', 'C'], // Ilya Protas
  8482088: ['C', 'RW'], // Justin Sourdif
  // https://www.eliteprospects.com/team/9966/winnipeg-jets
  8486025: ['C', 'RW'], // Viggo Björck
  8480113: ['LW', 'C'], // Alex Iafallo
  8481043: ['LW', 'RW'], // Cole Koepke
  8476392: ['C', 'LW'], // Adam Lowry
  8482110: ['C', 'RW'], // Dawson Mercer
  8476480: ['C', 'LW'], // Vladislav Namestnikov
  8480014: ['C', 'RW'], // Gabriel Vilardi
};

export function positionsOf(id: string, primary: string): readonly string[] {
  const pair = roles[id];
  return pair?.[0] === primary ? pair : [primary];
}

export function positionLabel(p: { id: string; position: string }): string {
  return positionsOf(p.id, p.position).join('/');
}
