import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  test: {
    // The random test compares everything there is, so it cannot share the database with the others
    include: [mode === 'random' ? 'tests/e2e/random.check.ts' : 'tests/e2e/*.e2e.ts'],
    globalSetup: 'tests/e2e/globalSetup.ts',
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Each file opens a browser of its own
    maxWorkers: 4,
    expect: { poll: { timeout: 8000, interval: 60 } },
  },
}))
