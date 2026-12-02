import { expect, test } from "@playwright/test";

test("page loads in both languages with no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/?lang=en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your smart meter knows when you are home.");
  await expect(page.locator('a[href*="/address/0x"]')).toHaveAttribute("href", /\?network=testnet$/);
  await expect(page.getByRole("link", { name: /hostile calls against the live contract, 0 accepted/ })).toBeVisible();
  await page.getByRole("button", { name: "Draw the curtain" }).click();
  await expect(page.getByRole("button", { name: "Open the curtain" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Make the relay lie" }).click();
  await expect(page.getByText(/Refused before sealing: the card does not match/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Bahasa Melayu" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Meter pintar anda tahu bila anda di rumah.");
  const width = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(width).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("the full demo path on the testnet", async ({ page }, info) => {
  test.skip(!process.env.TIRAI_E2E_CHAIN, "set TIRAI_E2E_CHAIN=1 to send real testnet transactions");
  test.skip(info.project.name !== (process.env.TIRAI_E2E_PROJECT ?? "chromium"), "one chain run per invocation");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?lang=en");
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  await page.getByRole("button", { name: "Install the meter" }).click();
  await expect(page.getByText("Meter installed")).toBeVisible({ timeout: 90_000 });
  const txHref = await page.locator('a.tx[href^="/go/tx/"]').first().getAttribute("href");
  const go = await page.request.get(txHref!, { maxRedirects: 0 });
  expect(go.headers()["location"]).toMatch(/^https:\/\/explore\.qore\.network\/tx\/[0-9A-F]{64}\?network=testnet$/);

  await page.getByRole("button", { name: /^Seal yesterday/ }).click();
  await expect(page.getByText(/bytes of readings became/)).toBeVisible({ timeout: 120_000 });

  await page.getByRole("button", { name: "Open with the utility key" }).click();
  await expect(page.getByText("Hash matches the ledger")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Meter signature valid (ML-DSA-87)")).toBeVisible();

  await page.getByRole("button", { name: "Change one bit and try again" }).click();
  await expect(page.getByText(/Refused: one changed bit/)).toBeVisible();

  await page.getByRole("button", { name: "Try to open it with another key" }).click();
  await expect(page.getByText(/Cannot open: this key is not one of the keys/)).toBeVisible();
  await page.getByRole("button", { name: "Break X25519 (quantum attacker)" }).click();
  await expect(page.getByText(/Still closed: with the utility's X25519 secret/)).toBeVisible();

  await page.getByRole("button", { name: "Grant one hour" }).click();
  await expect(page.getByRole("button", { name: "Withdraw consent" })).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Open as the auditor" }).click();
  await expect(page.locator(".step").nth(4).locator("figcaption")).toContainText("kWh", { timeout: 60_000 });

  await page.getByRole("button", { name: "Withdraw consent" }).click();
  await expect(page.getByRole("button", { name: "Grant one hour" })).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Open as the auditor" }).click();
  await expect(page.getByText("Consent ended on chain.")).toBeVisible({ timeout: 60_000 });
  await page.screenshot({ path: `test-results/flow-${info.project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);
});
