import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    coverage: {
      include: ['src/**'],
      // Measured 97.8 / 94.4 / 96.4 on 2026-11-30. The engine is the part of the system that must not regress.
      thresholds: { lines: 92, statements: 92, branches: 88, functions: 92 },
    },
  },
});
