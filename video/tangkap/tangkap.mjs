// Capture for the demo film: presses the real demo path once on the live site (4 relayed transactions) and saves a
// 1920x1080 screenshot after each step, the position of the element each scene zooms to, and what each press returned.
//   node video/tangkap/tangkap.mjs        (BASE_URL to use another server)
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const url = process.env.BASE_URL ?? "https://tirai.sasateguh.com";
const out = new URL("./", import.meta.url).pathname;
const shots = new URL("../assets/", import.meta.url).pathname;
mkdirSync(shots, { recursive: true });
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
const log = { url, at: new Date().toISOString(), scenes: {} };

async function shot(name, locator, extra = {}) {
  if (locator) await locator.scrollIntoViewIfNeeded();
  if (locator) await page.evaluate(() => window.scrollBy(0, -120));
  await page.waitForTimeout(700);
  const box = locator ? await locator.boundingBox() : null;
  await page.screenshot({ path: `${shots}${name}.png` });
  log.scenes[name] = { box: box && Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v * 4 / 3)])), ...extra };
  console.log(name, JSON.stringify(extra));
}
const step = (n) => page.locator(".step").nth(n - 1);

await page.goto(`${url}/?lang=en`);
await page.evaluate(() => localStorage.clear());
await page.reload();
await shot("hero-open", page.locator(".hero-chart"));
await page.getByRole("button", { name: "Draw the curtain" }).click();
await page.waitForTimeout(1300);
await shot("hero-drawn", page.locator(".hero-chart"));

await page.getByRole("button", { name: "Install the meter" }).click();
await page.getByText("Meter installed").waitFor({ timeout: 90_000 });
await shot("install", step(1), { tx: await step(1).locator("a.tx").getAttribute("href") });

await page.getByRole("button", { name: /^Seal yesterday/ }).click();
await page.getByText(/bytes of readings became/).waitFor({ timeout: 120_000 });
const sizes = await page.getByText(/bytes of readings became/).textContent();
await shot("seal", step(2), { sizes, tx: await step(2).locator("a.tx").first().getAttribute("href") });

await page.getByRole("button", { name: "Open with the utility key" }).click();
await page.getByText("Hash matches the ledger").waitFor({ timeout: 60_000 });
await shot("open", step(3).locator(".checks"));
await page.getByRole("button", { name: "Change one bit and try again" }).click();
await page.getByText(/Refused: one changed bit/).waitFor();
await shot("tamper", step(3).locator(".refused"), { text: await step(3).locator(".refused").textContent() });

await page.getByRole("button", { name: "Try to open it with another key" }).click();
await page.getByText(/Cannot open: this key/).waitFor();
await shot("spy", step(4), { text: await step(4).locator(".refused").textContent() });

await page.getByRole("button", { name: "Grant one hour" }).click();
await page.getByRole("button", { name: "Withdraw consent" }).waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Open as the auditor" }).click();
await step(5).locator("figcaption").waitFor({ timeout: 60_000 });
await shot("audit", step(5), { tx: await step(5).locator("a.tx").first().getAttribute("href") });
await page.getByRole("button", { name: "Withdraw consent" }).click();
await page.getByRole("button", { name: "Grant one hour" }).waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Open as the auditor" }).click();
await page.getByText("Consent ended on chain.").waitFor({ timeout: 60_000 });
await shot("revoked", step(5).locator(".refused"));
await shot("how", page.locator("#how"));
await b.close();
writeFileSync(`${out}log.json`, JSON.stringify(log, null, 2) + "\n");
console.log("ok");
