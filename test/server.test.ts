import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateSealKeys, envelopeToText, seal, recipientOf } from "@qorechain/qoreseal";
import { createApp } from "../src/server/app.js";
import { RateLimiter } from "../src/server/limits.js";
import { RelayError } from "../src/server/relay.js";
import { Store } from "../src/server/store.js";
import { dayOf } from "../src/shared/tirai.js";

const NOW = Date.UTC(2026, 11, 2, 12);
const TODAY = dayOf(NOW / 1000);
const KEY = "0x" + "11".repeat(2592);
const SIG = "0x" + "22".repeat(4627);
const env = () => envelopeToText(seal({ chainId: "qorechain-diana", purpose: "t", recipients: [recipientOf(generateSealKeys())], plaintext: new Uint8Array([1, 2, 3]) }));

let dir: string;
let server: Server;
let base: string;
const calls: string[] = [];

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "tirai-test-"));
  mkdirSync(join(dir, "static"));
  writeFileSync(join(dir, "static", "index.html"), "<!doctype html><title>Tirai</title>");
  const relay = {
    async enrol() { calls.push("enrol"); return { tx: "0xe" as const, block: 1, gasUsed: 1, meterId: ("0x" + "ab".repeat(32)) as `0x${string}` }; },
    async commit(_k: string, day: number) {
      calls.push(`commit ${day}`);
      if (day === TODAY - 1) throw new RelayError("the ledger refuses this: DayNotAfterLast", 422);
      return { tx: "0xc" as const, block: 1, gasUsed: 1, envelopeHash: "0xhash" as `0x${string}` };
    },
    async grant() { calls.push("grant"); return { tx: "0xg" as const, block: 1, gasUsed: 1, envelopeHash: "0xh" as `0x${string}`, grantId: 0 }; },
    async revoke() { calls.push("revoke"); return { tx: "0xr" as const, block: 1, gasUsed: 1 }; },
    async consentNonce() { return 0n; },
  };
  const handle = createApp({
    relay, store: new Store(join(dir, "data")),
    limiter: new RateLimiter({ perIpWrites: 5, perIpWindowMinutes: 10, dailyWrites: 100, commitsPerMeter: 2 }, () => NOW),
    publicConfig: { ledger: "0xL" }, auditor: "0x0000000000000000000000000000000000000001", staticDir: join(dir, "static"),
    limits: { commitsPerMeter: 2, maxEnvelopeBytes: 16384, grantMaxSeconds: 86400 }, now: () => NOW,
  });
  server = createServer((q, s) => void handle(q, s));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

const post = (path: string, body: unknown, ip = "1.1.1.1") =>
  fetch(base + path, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });

describe("server", () => {
  it("serves the page with security headers and falls back to index.html", async () => {
    const r = await fetch(base + "/some/route");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await r.text()).toContain("<title>Tirai</title>");
  });

  it("refuses paths outside the static folder", async () => {
    const r = await fetch(base + "/..%2f..%2fetc%2fpasswd");
    expect([200, 400]).toContain(r.status);
    expect(await r.text()).not.toContain("root:");
  });

  it("enrols and commits, and stores the envelope", async () => {
    expect((await post("/api/enrol", { meterKey: KEY, householdKeyHash: "0x" + "33".repeat(32) })).status).toBe(200);
    const r = await post("/api/commit", { meterKey: KEY, day: TODAY, envelope: env(), sig: SIG });
    expect(r.status).toBe(200);
    const feed = await (await fetch(base + "/api/feed")).json();
    expect(feed.readings).toHaveLength(1);
    expect(feed.readings[0].envelope.startsWith("qoreseal:")).toBe(true);
  });

  it("passes the ledger's refusal through with its name", async () => {
    const r = await post("/api/commit", { meterKey: KEY, day: TODAY - 1, envelope: env(), sig: SIG }, "2.2.2.2");
    expect(r.status).toBe(422);
    expect((await r.json()).error).toContain("DayNotAfterLast");
  });

  it("refuses days outside the last week and non-QoreSeal envelopes", async () => {
    expect((await post("/api/commit", { meterKey: KEY, day: TODAY + 1, envelope: env(), sig: SIG }, "3.3.3.3")).status).toBe(400);
    expect((await post("/api/commit", { meterKey: KEY, day: TODAY, envelope: "hello", sig: SIG }, "3.3.3.3")).status).toBe(400);
  });

  it("refuses a grant longer than a day", async () => {
    const r = await post("/api/grant", { householdKey: KEY, meterId: "0x" + "ab".repeat(32), fromDay: TODAY, toDay: TODAY, expiresAt: NOW / 1000 + 2 * 86400, envelope: env(), sig: SIG }, "4.4.4.4");
    expect(r.status).toBe(400);
  });

  it("limits writes per address", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await post("/api/revoke", { householdKey: KEY, grantId: 0, sig: SIG }, "9.9.9.9")).status);
    expect(codes.slice(0, 5).every((c) => c === 200)).toBe(true);
    expect(codes.slice(5)).toEqual([429, 429]);
  });
});

describe("rate limiter", () => {
  it("stops the whole site at the daily cap and resets the next UTC day", () => {
    let t = NOW;
    const l = new RateLimiter({ perIpWrites: 100, perIpWindowMinutes: 1, dailyWrites: 2, commitsPerMeter: 1 }, () => t);
    expect(l.take("a")).toBeUndefined();
    expect(l.take("b")).toBeUndefined();
    expect(l.take("c")).toBe("daily-cap");
    t += 86_400_000;
    expect(l.take("c")).toBeUndefined();
  });
});

describe("explorer links", () => {
  it("sends a Cosmos hash straight to the explorer and refuses junk", async () => {
    const h = "A".repeat(64);
    const r = await fetch(`${base}/go/tx/${h}`, { redirect: "manual" });
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toContain(h);
    expect(r.headers.get("location")).toMatch(/\?network=testnet$/);
    const bad = await fetch(`${base}/go/tx/0x1234`, { redirect: "manual" });
    expect(bad.status).toBe(200); // not a hash: falls through to the page
  });
});

describe("relay floor", () => {
  it("refuses writes with relay-paused and reports it in the config", async () => {
    const d = mkdtempSync(join(tmpdir(), "tirai-floor-"));
    mkdirSync(join(d, "static"));
    writeFileSync(join(d, "static", "index.html"), "x");
    const calls: string[] = [];
    const handle = createApp({
      relay: { async enrol() { calls.push("enrol"); throw new Error("must not run"); } } as never,
      store: new Store(join(d, "data")),
      limiter: new RateLimiter({ perIpWrites: 5, perIpWindowMinutes: 10, dailyWrites: 100, commitsPerMeter: 2 }, () => NOW),
      publicConfig: {}, auditor: "0x0000000000000000000000000000000000000001", staticDir: join(d, "static"),
      limits: { commitsPerMeter: 2, maxEnvelopeBytes: 16384, grantMaxSeconds: 86400 },
      funds: async () => ({ paused: true, balanceQor: 0.4 }),
    });
    const srv = createServer((q, s) => void handle(q, s));
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const b = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    const r = await fetch(`${b}/api/enrol`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ meterKey: KEY, householdKeyHash: "0x" + "33".repeat(32) }) });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe("relay-paused");
    expect(calls).toEqual([]);
    expect((await (await fetch(`${b}/api/config`)).json()).relayStatus).toEqual({ paused: true, balanceQor: 0.4 });
    srv.close();
    rmSync(d, { recursive: true, force: true });
  });
});
