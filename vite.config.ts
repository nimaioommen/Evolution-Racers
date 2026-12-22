import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages serves the site from /<repo name>/.
  base: '/Evolution-Racers/',
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
});
