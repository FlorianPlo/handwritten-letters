import { defineConfig } from 'vitest/config';

// One local worker per file, started once.
export default defineConfig({ test: { include: ['test/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000 } });
