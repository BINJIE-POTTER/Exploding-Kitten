import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { defineConfig } from '@playwright/test'

const url = 'http://127.0.0.1:4183'
const chrome =
  process.env.PW_CHROME_CHANNEL ??
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : undefined)
// Keep Firefox's platform profile registry in a writable test-only directory.
const firefoxHome = resolve('.cache/playwright-firefox')
const mac = process.platform === 'darwin'
if (mac) mkdirSync(firefoxHome, { recursive: true })
const firefoxEnv = mac
  ? {
      CFFIXED_USER_HOME: firefoxHome,
      HOME: firefoxHome,
      TMPDIR: tmpdir(),
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      LANG: 'en_US.UTF-8',
    }
  : undefined

export default defineConfig({
  testDir: './e2e',
  timeout: 65_000,
  expect: { timeout: 9000 },
  workers: 1,
  use: {
    baseURL: url,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    actionTimeout: 9500,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        channel: chrome,
        launchOptions: { args: ['--enable-unsafe-swiftshader'] },
      },
    },
    { name: 'webkit', testIgnore: '**/*.chromium.spec.ts', use: { browserName: 'webkit' } },
    {
      name: 'firefox',
      testIgnore: '**/*.chromium.spec.ts',
      use: { browserName: 'firefox', isMobile: false, launchOptions: { env: firefoxEnv } },
    },
  ],
  webServer: {
    command: 'node dist/server.mjs',
    env: { PORT: '4183', HOST: '127.0.0.1', PUBLIC_ORIGIN: url },
    url: url + '/healthz',
    reuseExistingServer: process.env.PW_REUSE === '1',
  },
})
