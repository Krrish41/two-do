import { defineConfig } from 'vitest/config'

const EMPTIES_THE_BIN = 'tests/e2e/bin.e2e.ts'

export default defineConfig(({ mode }) => ({
  test: {
    globalSetup: 'tests/e2e/globalSetup.ts',
    testTimeout: 60_000,
    // Each file opens a browser of its own. One that does not close is ended after 45 seconds, see people.ts.
    hookTimeout: 90_000,
    maxWorkers: 4,
    expect: { poll: { timeout: 8000, interval: 60 } },
    // All files share one database. The second group starts when the first one is done.
    projects:
      mode === 'random'
        ? [{ test: { name: 'random', include: ['tests/e2e/random.check.ts'] } }]
        : [
            { test: { name: 'together', include: ['tests/e2e/*.e2e.ts'], exclude: [EMPTIES_THE_BIN] } },
            { test: { name: 'afterwards', include: [EMPTIES_THE_BIN], sequence: { groupOrder: 1 } } },
          ],
  },
}))
