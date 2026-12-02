// Build the relay from the accounts file: the relay's unified account sends, the utility's ML-DSA-87 key signs
// enrolments. The window is re-opened, scoped to the ledger alone, whenever it runs low.
import { readFileSync, statSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http, type Abi, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { StargateClient } from "@cosmjs/stargate";
import { addressFromPublicKey, deriveCanonicalPqKey, deriveClassicalKey } from "@qorechain/qoresign";
import { deriveUnifiedAccount, EthNativeSigner, openEvmWindowMsg, type UnifiedAccount } from "@qorechain/sdk";
import { evmWindowCost, evmWindowStatus } from "@qorechain/evm";
import { Relay } from "./relay.js";
import type { Addr } from "../shared/tirai.js";

export interface ChainConfig {
  chainId: string;
  evmChainId: number;
  rest: string;
  rpc: string;
  evmRpc: string;
  ledger: Addr;
  window: { blocks: number; maxTxs: number; renewBelowTxs: number; renewBelowBlocks: number; gasPerTx: number };
}

export function readSecrets(path: string): { relay: string; utility: string } {
  const mode = statSync(path).mode & 0o777;
  if (mode & 0o077) throw new Error(`${path} is readable by others; chmod 600`);
  const f = JSON.parse(readFileSync(path, "utf8"));
  return { relay: f.mnemonics.relay, utility: f.mnemonics.utility };
}

async function broadcast(cfg: ChainConfig, acc: UnifiedAccount, messages: any[]): Promise<string> {
  const r = await fetch(`${cfg.rest}/cosmos/auth/v1beta1/accounts/${acc.cosmos}`);
  const body = (await r.json()) as any;
  const a = body.account?.base_account ?? body.account;
  const signer = new EthNativeSigner(acc, { signMode: "hybrid", rest: cfg.rest });
  const transport = await StargateClient.connect(cfg.rpc);
  try {
    const res = await signer.signAndBroadcast(transport, {
      chainId: cfg.chainId, accountNumber: BigInt(a.account_number), sequence: BigInt(a.sequence ?? "0"),
      fee: { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" }, messages,
    });
    if (res.code !== 0) throw new Error(`window refused (code ${res.code}): ${res.rawLog ?? ""}`);
    return res.transactionHash;
  } finally {
    transport.disconnect();
  }
}

export async function buildRelay(cfg: ChainConfig, abi: Abi, secretsPath: string, log = (l: string) => console.log(l)) {
  const secrets = readSecrets(secretsPath);
  const relayAcc = await deriveUnifiedAccount(secrets.relay, 0);
  const classical = deriveClassicalKey({ mnemonic: secrets.utility });
  const utilityAddress = addressFromPublicKey(classical.publicKey, "secp256k1").bech32;
  const utilityPq = deriveCanonicalPqKey({ mnemonic: secrets.utility, address: utilityAddress });
  const chain = defineChain({
    id: cfg.evmChainId, name: cfg.chainId,
    nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 }, rpcUrls: { default: { http: [cfg.evmRpc] } },
  });
  const pub = createPublicClient({ chain, transport: http(cfg.evmRpc) }) as PublicClient;
  const wallet = createWalletClient({ chain, transport: http(cfg.evmRpc), account: privateKeyToAccount(relayAcc.privateKey as Hex) });

  let lastWindowTx: string | undefined;
  const ensureWindow = async () => {
    const w: any = await evmWindowStatus({ rest: cfg.rest, address: relayAcc.cosmos });
    const scoped = (w.allowedTargets ?? []).map((x: string) => x.toLowerCase());
    const ok = w.live && scoped.length === 1 && scoped[0] === cfg.ledger.toLowerCase()
      && Number(w.remainingTxs) >= cfg.window.renewBelowTxs && Number(w.remainingBlocks) >= cfg.window.renewBelowBlocks;
    if (ok) return;
    const perTx = evmWindowCost({ gas: BigInt(cfg.window.gasPerTx), maxFeePerGas: 250_000_000_000n });
    const msg = openEvmWindowMsg({
      sender: relayAcc.cosmos, blocks: BigInt(cfg.window.blocks), maxTxs: BigInt(cfg.window.maxTxs),
      maxValue: perTx * BigInt(cfg.window.maxTxs), allowedTargets: [cfg.ledger],
    });
    lastWindowTx = await broadcast(cfg, relayAcc, [msg]);
    log(`opened a window scoped to the ledger: ${lastWindowTx}`);
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const n: any = await evmWindowStatus({ rest: cfg.rest, address: relayAcc.cosmos });
      if (n.live && (n.allowedTargets ?? []).length === 1) return;
    }
    throw new Error("the new window did not appear");
  };

  const relay = new Relay({ pub, wallet, abi, ledger: cfg.ledger, evmChainId: cfg.evmChainId, utilityPq, ensureWindow, log });
  return { relay, pub, relayAcc, utilityAddress, windowTx: () => lastWindowTx };
}
