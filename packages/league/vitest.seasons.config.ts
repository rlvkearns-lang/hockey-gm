import { defineConfig } from 'vitest/config';

/** The multi-season shape test only (`npm run test:seasons`): three real seasons through the stats sim. */
export default defineConfig({ test: { include: ['test/seasons-shape.test.ts'], testTimeout: 300_000 } });
