import { defineConfig } from '@playwright/test'
const site = process.env.JIANWEI_SITE
const baseURL = site || 'http://127.0.0.1:4398/'
const browserPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 960 },
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        launchOptions: browserPath ? { executablePath: browserPath } : {},
      },
    },
    ...(process.env.JIANWEI_WEBKIT ? [{ name: 'webkit', use: { browserName: 'webkit' as const } }] : []),
  ],
  webServer: site
    ? undefined
    : { command: 'npm run preview -- --port 4398', url: baseURL, reuseExistingServer: false },
})
