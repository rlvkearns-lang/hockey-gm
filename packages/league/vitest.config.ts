import { defineConfig } from 'vitest/config';

/** The default run leaves out the multi-season shape test (vitest.seasons.config.ts, `npm run test:seasons`). */
export default defineConfig({ test: { include: ['test/**/*.test.ts'], exclude: ['test/seasons-shape.test.ts', '**/node_modules/**'], testTimeout: 120_000 } });
