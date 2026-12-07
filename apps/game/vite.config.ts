import { defineConfig } from 'vite';

export default defineConfig({ test: { include: ['src/**/*.test.ts'], environment: 'jsdom', testTimeout: 60_000 } } as Parameters<typeof defineConfig>[0]);
