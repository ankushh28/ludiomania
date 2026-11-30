import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    env: { NODE_ENV: 'test', MONGODB_URI: 'mongodb://localhost/test', JWT_SECRET: 'test-secret-test-secret-123' },
    testTimeout: 20000,
    coverage: {
      include: ['src/**'],
      // Floors just under what the suite measures WITHOUT a database (60.6 / 83.3 / 73.5 on 2026-11-30); the real-DB suite in CI adds more.
      thresholds: { lines: 55, statements: 55, branches: 78, functions: 68 },
    },
  },
});
