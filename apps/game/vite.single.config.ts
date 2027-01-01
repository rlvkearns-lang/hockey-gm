import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The page can carry portraits where a viewer blocks remote images: supply
// NHL_HEADSHOTS_DIR with <NHL ID>.webp files, and the build writes them to
// faces.json beside the page (a page with hundreds of pictures in it cannot be opened by everyone).
// The usual build needs neither the directory nor a network connection.
function headshots(dir: string | undefined): Record<string, string> {
  const photos: Record<string, string> = {};
  if (!dir) return photos;
  for (const file of readdirSync(dir).sort()) {
    const id = /^([1-9]\d*)\.webp$/.exec(file)?.[1];
    if (!id) continue;
    const bytes = readFileSync(join(dir, file));
    if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') {
      throw new Error(`Invalid headshot: ${file}`);
    }
    photos[id] = bytes.toString('base64');
  }
  return photos;
}

const dir = process.env.NHL_HEADSHOTS_DIR;
let out = '';
const faces: Plugin = {
  name: 'faces',
  configResolved(c) { out = resolve(c.root, c.build.outDir); },
  closeBundle() { if (dir) writeFileSync(join(out, 'faces.json'), JSON.stringify(headshots(dir))); },
};

export default defineConfig({
  plugins: [viteSingleFile(), faces],
  define: { __NHL_FACES__: JSON.stringify(Boolean(dir)) },
  build: { outDir: 'dist-single', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
