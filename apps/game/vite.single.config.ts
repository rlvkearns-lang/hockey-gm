import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * One self-contained index.html in dist-single/: all script and style inlined, the simulation worker inlined too
 * (imported with `?worker&inline`, so it starts from a blob), no network requests at all.
 */
export default defineConfig({ plugins: [viteSingleFile()], build: { outDir: 'dist-single', emptyOutDir: true, chunkSizeWarningLimit: 4000 } });
