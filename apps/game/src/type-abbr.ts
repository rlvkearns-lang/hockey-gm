/**
 * A skater's type as a table writes it: three letters, the full word as the cell's `title`. Places with room (the prospect panel, the player page, the
 * hover cards) keep the full word. A goalie has none. Reads the league's wording ("Two-way forward") and the engine's ("Two-Way Forward") alike.
 */
const ABBR: Record<string, string> = {
  playmaker: 'PLM', sniper: 'SNP', 'two-way forward': 'TWF', speedster: 'SPD', 'power forward': 'PWF', 'shutdown forward': 'SHD', grinder: 'GRN', enforcer: 'ENF',
  'offensive defenceman': 'OFD', 'two-way defenceman': 'TWD', 'defensive defenceman': 'DFD',
};

/** The three letters for a type, or null for a goalie and for a word that has none. */
export const typeAbbr = (type: string): string | null => ABBR[type.trim().toLowerCase()] ?? null;
