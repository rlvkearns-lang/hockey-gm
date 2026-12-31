/** The menu's line icons, drawn on one 24-unit grid in the text's colour. */
const PATHS: Record<string, string> = {
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  inbox: 'M4 13V5h16v8m-16 0v6h16v-6m-16 0h5l1.5 3h3L15 13h5',
  schedule: 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4',
  lines: 'M12 5.5a2 2 0 1 0 0 .01M5.5 9.5a2 2 0 1 0 0 .01M18.5 9.5a2 2 0 1 0 0 .01M8.5 17a2 2 0 1 0 0 .01M15.5 17a2 2 0 1 0 0 .01',
  roster: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 2.5-6 6-6s6 2 6 6M16 4.5a3.3 3.3 0 0 1 0 6.200M18 14.500c2 .8 3 2.700 3 5.500',
  people: 'M4 5h16v11h-8l-4 4v-4H4zM9 9.500v.6M15 9.500v.6M9 12.300c1.500 1.400 4.500 1.400 6 0',
  contracts: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5',
  prospects: 'M7 7a4 4 0 0 0-4 4v4a3 3 0 0 0 6 0v-3h6v3a3 3 0 0 0 6 0v-4a4 4 0 0 0-4-4M7 7V5h2v7M17 7V5h-2v7',
  staff: 'M12 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM5 20c0-4 3-6 7-6s7 2 7 6M12 14v4',
  tactics: 'M5 5l4 4m0-4L5 9M17 17a2.500 2.500 0 1 0 0 .01M8 19c0-6 8-3 8-10m0 0-2.500 2.500M16 9l2.500 2.500',
  trades: 'M4 8h15l-4-4M20 16H5l4 4',
  'free-agents': 'M10 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-4 3-6 7-6 1.500 0 2.800.3 4 .9M18 14v6m-3-3h6',
  draft: 'M5 21V4h13l-3 4 3 4H5',
  standings: 'M5 6h14M5 12h14M5 18h14',
  stats: 'M5 20V11m5 9V5m5 15v-7m5 7V8',
  history: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4.500 3.500 5M17 6h3c0 3-1 4.500-3.500 5M12 14v4m-4 2h8',
  playoffs: 'M4 5h5v6h6M4 17h5v-6M15 11h5',
  saves: 'M5 4h12l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  settings: 'M4 7h9m5 0h2M4 17h2m5 0h9M15.500 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.500 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  hurt: 'M12 5v14M5 12h14',
  back: 'M5 13l5 5L20 7',
  team: 'M12 3l2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.8z',
};

export function icon(name: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name] ?? PATHS.menu!);
  svg.append(path);
  return svg;
}
