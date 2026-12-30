import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// A private standalone build can include portraits even when a file viewer
// blocks remote images. Supply NHL_HEADSHOTS_DIR with <NHL ID>.webp files.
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
    photos[id] = 'data:image/webp;base64,' + bytes.toString('base64');
  }
  return photos;
}

export default defineConfig({
  plugins: [viteSingleFile()],
  define: { __NHL_HEADSHOTS__: JSON.stringify(headshots(process.env.NHL_HEADSHOTS_DIR)) },
  build: { outDir: 'dist-single', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
