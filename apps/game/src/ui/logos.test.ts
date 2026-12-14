import { beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { chip, clubLink, setClubTags } from './dom';
import { logoMark, logoOf } from './logos';

const clubs = (leagueJson as unknown as { clubs: { id: string; name: string; colour?: string }[] }).clubs;

beforeEach(() => {
  setClubTags([...clubs.map((c) => ({ id: c.id, name: c.name, colour: c.colour ?? '#336699' })), { id: 'XXX', name: 'Expansion Team', colour: '#aa3322' }] as never);
});

describe('team logos', () => {
  it('gives a data URI for a team with a file and null for one without', () => {
    expect(logoOf('VAN')?.startsWith('data:image/svg+xml,')).toBe(true);
    expect(logoOf('XXX')).toBeNull();
    expect(logoMark('XXX')).toBeNull();
  });
  it('has a logo for every team in the league file', () => {
    for (const c of clubs) expect(logoOf(c.id), c.id).not.toBeNull();
  });
  it('draws a mark in three sizes with no alt text', () => {
    for (const s of ['s', 'm', 'l'] as const) {
      const m = logoMark('VAN', s)!;
      expect(m.tagName).toBe('IMG');
      expect(m.classList.contains(`logo-${s}`)).toBe(true);
      expect(m.getAttribute('alt')).toBe('');
    }
    expect(logoMark('VAN')!.classList.contains('logo-s')).toBe(true);
  });
  it('a chip with a logo keeps the code and the team name as title, with no colour', () => {
    const c = chip('VAN');
    expect(c.classList.contains('has-logo')).toBe(true);
    expect(c.querySelector('img.logo-s')?.getAttribute('alt')).toBe('');
    expect(c.textContent).toBe('VAN');
    expect(c.title).toBe(clubs.find((x) => x.id === 'VAN')!.name);
    expect(c.style.background).toBe('');
  });
  it('a chip with no logo is the coloured chip as before', () => {
    const c = chip('XXX');
    expect(c.classList.contains('has-logo')).toBe(false);
    expect(c.querySelector('img')).toBeNull();
    expect(c.textContent).toBe('XXX');
    expect(c.style.background).not.toBe('');
  });
  it('a team link with its name holds the logo and the name', () => {
    const a = clubLink('VAN', true);
    expect(a.querySelector('img.logo')).not.toBeNull();
    expect(a.textContent).toBe(clubs.find((x) => x.id === 'VAN')!.name);
    expect(a.classList.contains('clink')).toBe(true);
    const x = clubLink('XXX', true);
    expect(x.querySelector('img')).toBeNull();
    expect(x.textContent).toContain('XXX');
  });
});
