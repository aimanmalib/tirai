import { readFileSync } from "node:fs";
import type { ChainConfig } from "./chain.js";

/** config/chain.json, flattened into what the relay needs. */
export function loadChainConfig(path: string | URL): ChainConfig & { auditor: string; utility: string; relay: string; explorerTx: string; explorerAddress: string; explorerQuery: string; deployBlock: number } {
  const c = JSON.parse(readFileSync(path, "utf8"));
  return { ...c, ledger: c.ledger.address, deployBlock: c.ledger.deployBlock };
}
