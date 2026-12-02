// HTTP routes. Small on purpose: static files, the public config, and the four relayed writes.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";
import { envelopeFromText } from "@qorechain/qoreseal";
import type { Hex } from "viem";
import { dayOf, fromHexStr, meterIdOf, toHexStr, type Addr } from "../shared/tirai.js";
import type { RateLimiter } from "./limits.js";
import { RelayError, type Relay } from "./relay.js";
import type { Store } from "./store.js";

export interface AppDeps {
  relay: Pick<Relay, "enrol" | "commit" | "grant" | "revoke" | "consentNonce">;
  store: Store;
  limiter: RateLimiter;
  publicConfig: Record<string, unknown>;
  /** The relay's balance check: when it says paused, writes are refused with a clear reason. */
  /** A forged recipient card for the utility, served by the "make the relay lie" demo. */
  lyingCard?: unknown;
  funds?: () => Promise<{ paused: boolean; balanceQor: number | null }>;
  /** REST base used to find the Cosmos transaction that carried an EVM hash (explorer links). */
  rest?: string;
  explorerTx?: string;
  /** Appended to every explorer link; the explorer opens on mainnet without "?network=testnet". */
  explorerQuery?: string;
  auditor: Addr;
  staticDir: string;
  limits: { commitsPerMeter: number; maxEnvelopeBytes: number; grantMaxSeconds: number };
  now?: () => number;
  log?: (line: string) => void;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".mp4": "video/mp4",
  ".webmanifest": "application/manifest+json",
};

const SECURITY = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
    "connect-src 'self' https://api-testnet.qore.host https://evm-testnet.qore.host https://api-testnet-2.qore.host https://evm-testnet-2.qore.host; " +
    "media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

function ipOf(req: IncomingMessage): string {
  const cf = req.headers["cf-connecting-ip"];
  const xf = req.headers["x-forwarded-for"];
  const v = (Array.isArray(cf) ? cf[0] : cf) ?? (typeof xf === "string" ? xf.split(",")[0]!.trim() : undefined);
  return v ?? req.socket.remoteAddress ?? "?";
}

function json(res: ServerResponse, status: number, body: unknown) {
  const data = JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? String(v) : v));
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...SECURITY });
  res.end(data);
}

async function readBody(req: IncomingMessage, max = 64 * 1024): Promise<any> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > max) throw new RelayError("request too large", 413);
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RelayError("body must be JSON");
  }
}

const hex = (v: unknown, name: string): string => {
  if (typeof v !== "string" || !/^0x[0-9a-fA-F]*$/.test(v)) throw new RelayError(`${name} must be 0x hex`);
  return v.toLowerCase();
};
const int = (v: unknown, name: string): number => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw new RelayError(`${name} must be a whole number`);
  return v;
};
function envelopeOf(v: unknown, max: number): Uint8Array {
  if (typeof v !== "string" || v.length > max * 2) throw new RelayError("envelope missing or too large");
  try {
    return envelopeFromText(v);
  } catch {
    throw new RelayError("envelope is not QoreSeal text");
  }
}

export function createApp(d: AppDeps) {
  const now = d.now ?? Date.now;
  const index = () => join(d.staticDir, "index.html");

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    if (req.method === "GET" && path === "/api/config") {
      const f = d.funds ? await d.funds() : { paused: false, balanceQor: null };
      return json(res, 200, { ...d.publicConfig, counts: d.store.counts(), relayStatus: f });
    }
    if (req.method === "GET" && path === "/api/demo/lying-card" && d.lyingCard) return json(res, 200, d.lyingCard);
    if (req.method === "GET" && path === "/api/feed") return json(res, 200, { readings: d.store.readings(30), grants: d.store.grants(30) });
    const m = /^\/api\/meter\/(0x[0-9a-f]{64})$/.exec(path);
    if (req.method === "GET" && m) {
      return json(res, 200, { readings: d.store.readings(50, m[1]), grants: d.store.grants(50, m[1]), consentNonce: String(await d.relay.consentNonce(m[1] as Hex)) });
    }
    if (req.method !== "POST") return json(res, 404, { error: "not found" });

    const body = await readBody(req);
    if (d.funds && (await d.funds()).paused) {
      return json(res, 503, { error: "relay-paused" });
    }
    const why = d.limiter.take(ipOf(req));
    if (why) return json(res, 429, { error: why });
    const at = new Date(now()).toISOString();

    if (path === "/api/enrol") {
      const r = await d.relay.enrol(hex(body.meterKey, "meterKey"), hex(body.householdKeyHash, "householdKeyHash") as Hex);
      d.store.add({ kind: "enrol", meterId: r.meterId, tx: r.tx, at });
      return json(res, 200, r);
    }
    if (path === "/api/commit") {
      const meterKey = hex(body.meterKey, "meterKey");
      const meterId = meterIdOf(fromHexStr(meterKey));
      if (d.store.readings(1000, meterId).length >= d.limits.commitsPerMeter) {
        return json(res, 429, { error: `the demo keeps ${d.limits.commitsPerMeter} days per meter; start a new meter to try again` });
      }
      const day = int(body.day, "day");
      const today = dayOf(now() / 1000);
      if (day < today - 7 || day > today) throw new RelayError("the demo commits days from the last week only");
      const envelope = envelopeOf(body.envelope, d.limits.maxEnvelopeBytes);
      const r = await d.relay.commit(meterKey, day, envelope, hex(body.sig, "sig"));
      d.store.add({ kind: "reading", meterId, meterKey, day, envelope: body.envelope, envelopeHash: r.envelopeHash, sig: body.sig, tx: r.tx, at });
      return json(res, 200, r);
    }
    if (path === "/api/grant") {
      const expiresAt = int(body.expiresAt, "expiresAt");
      if (expiresAt > now() / 1000 + d.limits.grantMaxSeconds) throw new RelayError("the demo grants at most one day of access");
      const envelope = envelopeOf(body.envelope, d.limits.maxEnvelopeBytes);
      const meterId = hex(body.meterId, "meterId") as Hex;
      const fromDay = int(body.fromDay, "fromDay");
      const toDay = int(body.toDay, "toDay");
      const r = await d.relay.grant({ householdKey: hex(body.householdKey, "householdKey"), meterId, auditor: d.auditor, fromDay, toDay, expiresAt, envelope, sig: hex(body.sig, "sig") });
      d.store.add({ kind: "grant", grantId: r.grantId, meterId, auditor: d.auditor, fromDay, toDay, expiresAt, envelope: body.envelope, envelopeHash: r.envelopeHash, tx: r.tx, at });
      return json(res, 200, r);
    }
    if (path === "/api/revoke") {
      const grantId = int(body.grantId, "grantId");
      const r = await d.relay.revoke({ householdKey: hex(body.householdKey, "householdKey"), grantId, sig: hex(body.sig, "sig") });
      d.store.add({ kind: "revoke", grantId, tx: r.tx, at });
      return json(res, 200, r);
    }
    return json(res, 404, { error: "not found" });
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse, path: string) {
    let file = normalize(join(d.staticDir, decodeURIComponent(path)));
    if (!file.startsWith(d.staticDir)) return json(res, 400, { error: "bad path" });
    if (!existsSync(file) || statSync(file).isDirectory()) file = index();
    const type = TYPES[extname(file)] ?? "application/octet-stream";
    const immutable = file.includes(`${join(d.staticDir, "assets")}/`);
    const headers: Record<string, string> = {
      "content-type": type, ...SECURITY,
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache, no-transform",
    };
    if (type.startsWith("video/")) {
      return streamVideo(req, res, file, headers);
    }
    let data = readFileSync(file);
    if (/text|json|javascript|svg|manifest/.test(type) && /gzip/.test(String(req.headers["accept-encoding"] ?? ""))) {
      data = gzipSync(data);
      headers["content-encoding"] = "gzip";
      headers["vary"] = "accept-encoding";
    }
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : data);
  }

  function streamVideo(req: IncomingMessage, res: ServerResponse, file: string, headers: Record<string, string>) {
    const size = statSync(file).size;
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
    headers["accept-ranges"] = "bytes";
    if (range) {
      const start = range[1] ? Number(range[1]) : size - Number(range[2]);
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start >= size || start > end) {
        res.writeHead(416, { "content-range": `bytes */${size}` });
        return res.end();
      }
      res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) });
      return createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, "content-length": String(size) });
    createReadStream(file).pipe(res);
  }

  // The public explorer's /tx/ page takes the Cosmos hash only; an EVM hash is looked up through the REST index
  // (pattern from Mentari decision 0033). The query shape is fixed here; visitors only supply a checked hash.
  const evmToCosmos = new Map<string, string>();
  async function explorerRedirect(res: ServerResponse, hash: string) {
    let cosmos = hash.startsWith("0x") ? evmToCosmos.get(hash.toLowerCase()) : hash.toUpperCase();
    if (!cosmos && d.rest) {
      const q = encodeURIComponent(`ethereum_tx.ethereumTxHash='${hash.toLowerCase()}'`);
      const r = await fetch(`${d.rest}/cosmos/tx/v1beta1/txs?query=${q}&limit=1`).catch(() => undefined);
      if (!r || !r.ok) return json(res, 502, { error: "the chain's REST index did not answer; try again" });
      const body = (await r.json()) as { tx_responses?: { txhash: string }[] };
      cosmos = body.tx_responses?.[0]?.txhash;
      if (cosmos) evmToCosmos.set(hash.toLowerCase(), cosmos);
    }
    if (!cosmos) return json(res, 404, { error: "no transaction with that hash on the testnet" });
    res.writeHead(302, { location: `${d.explorerTx ?? "https://explore.qore.network/tx/"}${cosmos}${d.explorerQuery ?? "?network=testnet"}`, "cache-control": "public, max-age=86400" });
    res.end();
  }

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    try {
      if (path === "/healthz") return json(res, 200, { ok: true });
      const go = /^\/go\/tx\/(0x[0-9a-fA-F]{64}|[0-9A-Fa-f]{64})$/.exec(path);
      if (go) return await explorerRedirect(res, go[1]!);
      if (path.startsWith("/api/")) return await api(req, res, path);
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "method not allowed" });
      return serveStatic(req, res, path);
    } catch (e) {
      const status = e instanceof RelayError ? e.status : 500;
      d.log?.(`${req.method} ${path} ${status}: ${(e as Error).message}`);
      return json(res, status, { error: status === 500 ? "the relay could not finish this; try again in a minute" : (e as Error).message });
    }
  };
}

export { toHexStr };
