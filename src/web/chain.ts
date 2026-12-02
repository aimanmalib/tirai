// Browser-side chain access: public config from the relay server, EVM reads straight from the public RPC
// (QoreChain sends CORS headers), and the relay's write routes.
import { createPublicClient, http, type Hex } from "viem";
import abi from "../shared/ledger-abi.json" with { type: "json" };

export interface PublicConfig {
  chainId: string;
  evmChainId: number;
  rest: string;
  evmRpc: string;
  explorerTx: string;
  explorerAddress?: string;
  explorerQuery?: string;
  ledger: `0x${string}`;
  utility: string;
  auditor: string;
  auditorEvm: `0x${string}`;
  relay: string;
  limits: { commitsPerMeter: number; grantMaxSeconds: number };
  counts?: Record<string, number>;
  relayStatus?: { paused: boolean; balanceQor: number | null };
}

let cfgPromise: Promise<PublicConfig> | undefined;
export const loadConfig = () => (cfgPromise ??= fetch("/api/config").then((r) => r.json()));

export async function ledgerRead<T>(fn: string, args: unknown[] = []): Promise<T> {
  const cfg = await loadConfig();
  const pub = createPublicClient({ transport: http(cfg.evmRpc) });
  return (await pub.readContract({ address: cfg.ledger, abi, functionName: fn, args })) as T;
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j as T;
}

export const getJson = <T,>(path: string): Promise<T> => fetch(path).then((r) => r.json());

export const shortHex = (h: string, n = 6) => (h.length > 2 * n + 4 ? `${h.slice(0, n + 2)}…${h.slice(-n)}` : h);
export type { Hex };
