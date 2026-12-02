// EVM-lane helpers: the relay's clients, its EVM window, and the ledger artifact.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { evmWindowCost, evmWindowStatus } from "@qorechain/evm";
import { openEvmWindowMsg, type UnifiedAccount } from "@qorechain/sdk";
import { broadcastUnified, NET } from "./lib-chain.js";

export const chain = defineChain({
  id: NET.evmChainId,
  name: NET.chainId,
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [NET.evmRpc] } },
});

export function clients(acc: UnifiedAccount) {
  const transport = http(NET.evmRpc);
  return {
    pub: createPublicClient({ chain, transport }),
    wallet: createWalletClient({ chain, transport, account: privateKeyToAccount(acc.privateKey as Hex) }),
  };
}

export function artifact(name: string): { abi: any; bytecode: Hex } {
  const j = JSON.parse(readFileSync(new URL(`../contracts/out/${name}.sol/${name}.json`, import.meta.url), "utf8"));
  return { abi: j.abi, bytecode: j.bytecode.object };
}

/** Open a window: unscoped (for a deploy) when `targets` is empty, otherwise scoped to those contracts. */
export async function openWindow(acc: UnifiedAccount, o: { blocks: number; maxTxs: number; targets: string[]; gasPerTx?: bigint }) {
  const perTx = evmWindowCost({ gas: o.gasPerTx ?? 3_000_000n, maxFeePerGas: 250_000_000_000n });
  const msg = openEvmWindowMsg({
    sender: acc.cosmos,
    blocks: BigInt(o.blocks),
    maxTxs: BigInt(o.maxTxs),
    maxValue: perTx * BigInt(o.maxTxs),
    ...(o.targets.length ? { allowedTargets: o.targets } : {}),
  });
  return broadcastUnified(acc, "hybrid", [msg]);
}

export async function windowStatus(acc: UnifiedAccount) {
  return evmWindowStatus({ rest: NET.rest, address: acc.cosmos });
}
