import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'off' },
  webServer: [
    { command: 'npx http-server -p 4173 -c-1 -s .', url: 'http://127.0.0.1:4173', reuseExistingServer: true },
    // オンライン対戦テスト用のシグナリングサーバー
    { command: 'node tests/peer-server.cjs', url: 'http://127.0.0.1:9000/peerjs/id', reuseExistingServer: true }
  ],
  projects: [
    // PW_CHROMIUM:手元のブラウザを使うときのパス(CI では使わない)
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {} } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'] } }
  ]
});
