import { defineConfig, devices } from "@playwright/test";

// Runs against a running Tirai server (BASE_URL), on Chromium and on WebKit as an iPhone 13.
// The flow test sends real testnet transactions through the relay; run it sparingly.
export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.e2e\.ts/,
  timeout: 240_000,
  retries: 0,
  use: { baseURL: process.env.BASE_URL ?? "http://127.0.0.1:8091", trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "iphone13", use: { ...devices["iPhone 13"] } },
  ],
});
