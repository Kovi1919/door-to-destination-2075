import { defineConfig } from '@playwright/test';

// Uses the locally installed Google Chrome (channel "chrome") so no browser download is needed.
// Set PW_CHANNEL=msedge to try Microsoft Edge, or run `npx playwright install chromium` and set PW_CHANNEL=chromium.
const channel = process.env.PW_CHANNEL ?? 'chrome';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  outputDir: 'e2e/.results',
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5181',
    ...(channel === 'chromium' ? {} : { channel }),
    headless: true,
  },
  webServer: {
    command: 'npx vite --port 5181 --strictPort',
    url: 'http://localhost:5181',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
