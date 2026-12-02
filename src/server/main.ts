// The Tirai server: static site + relay. Reads config/chain.json and config/limits.json; the accounts file path
// comes from TIRAI_ACCOUNTS (outside the image), envelopes are stored in TIRAI_DATA.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import abi from "../shared/ledger-abi.json" with { type: "json" };
import { createApp } from "./app.js";
import { buildRelay } from "./chain.js";
import { loadChainConfig } from "./config.js";
import { RateLimiter } from "./limits.js";
import { Store } from "./store.js";
import { evmOfQor } from "./addr.js";
import { lyingCard } from "./lie.js";

const root = resolve(process.env.TIRAI_ROOT ?? ".");
const cfg = loadChainConfig(resolve(root, "config/chain.json"));
const limits = JSON.parse(readFileSync(resolve(root, "config/limits.json"), "utf8"));
const accounts = process.env.TIRAI_ACCOUNTS;
if (!accounts) throw new Error("TIRAI_ACCOUNTS is not set");
const log = (l: string) => console.log(`${new Date().toISOString()} ${l}`);
const { relay } = await buildRelay(cfg, abi as any, accounts, log);
const auditor = evmOfQor(cfg.auditor);

// The relay's balance, read from the public REST API at most once per fundsCheckSeconds. Below relayFloorQor the
// demo stops sending (and says so) instead of failing transaction by transaction.
let fundsAt = 0;
let fundsCache: { paused: boolean; balanceQor: number | null } = { paused: false, balanceQor: null };
async function funds() {
  if (Date.now() - fundsAt < limits.fundsCheckSeconds * 1000) return fundsCache;
  fundsAt = Date.now();
  try {
    const r = await fetch(`${cfg.rest}/cosmos/bank/v1beta1/balances/${cfg.relay}/by_denom?denom=uqor`);
    const b = Number(((await r.json()) as { balance?: { amount?: string } }).balance?.amount ?? NaN) / 1e6;
    if (Number.isFinite(b)) fundsCache = { paused: b < limits.relayFloorQor, balanceQor: Math.round(b * 100) / 100 };
  } catch {
    /* keep the last answer: a REST hiccup must not pause the demo */
  }
  return fundsCache;
}

const app = createApp({
  funds,
  lyingCard: lyingCard(JSON.parse(readFileSync(resolve(root, process.env.TIRAI_STATIC ?? "dist", "cards/utility.json"), "utf8"))),
  relay,
  store: new Store(process.env.TIRAI_DATA ?? resolve(root, "state/data")),
  limiter: new RateLimiter(limits),
  auditor,
  staticDir: resolve(root, process.env.TIRAI_STATIC ?? "dist"),
  limits,
  rest: cfg.rest,
  explorerTx: cfg.explorerTx,
  explorerQuery: cfg.explorerQuery,
  publicConfig: {
    chainId: cfg.chainId, evmChainId: cfg.evmChainId, rest: cfg.rest, evmRpc: cfg.evmRpc, explorerTx: cfg.explorerTx,
    explorerAddress: cfg.explorerAddress, explorerQuery: cfg.explorerQuery,
    ledger: cfg.ledger, deployBlock: cfg.deployBlock, utility: cfg.utility, auditor: cfg.auditor, auditorEvm: auditor, relay: cfg.relay,
    limits: { commitsPerMeter: limits.commitsPerMeter, grantMaxSeconds: limits.grantMaxSeconds, relayFloorQor: limits.relayFloorQor },
  },
  log,
});
const port = Number(process.env.PORT ?? 8080);
createServer((req, res) => void app(req, res)).listen(port, process.env.HOST ?? "127.0.0.1", () => log(`tirai on :${port}`));
