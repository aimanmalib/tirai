// pnpm tsx scripts/deploy.ts: deploy TiraiLedger for the utility account, then write config/chain.json.
// The relay opens a short unscoped window (a scoped window refuses contract creation), deploys with an explicit gas
// limit and checks the receipt status.
import { readFileSync, writeFileSync } from "node:fs";
import { getAddress } from "viem";
import { readAccounts, relayAccount, sealAccount } from "./lib-accounts.js";
import { artifact, clients, openWindow, windowStatus } from "./lib-evm.js";

const { mnemonics } = readAccounts();
const relay = await relayAccount(mnemonics.relay);
const utility = sealAccount(mnemonics.utility);
const { pub, wallet } = clients(relay);
const w = await windowStatus(relay);
if (!w.live || (w as any).allowedTargets?.length) {
  console.log(`window: ${await openWindow(relay, { blocks: 300, maxTxs: 2, targets: [] })}`);
  await new Promise((r) => setTimeout(r, 10_000));
}
const art = artifact("TiraiLedger");
const hash = await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode, args: [getAddress(utility.evm)], gas: 3_000_000n });
const rc = await pub.waitForTransactionReceipt({ hash });
if (rc.status !== "success" || !rc.contractAddress) throw new Error(`deploy failed: ${hash}`);
console.log(`TiraiLedger ${rc.contractAddress} block ${rc.blockNumber} tx ${hash}`);
const path = new URL("../config/chain.json", import.meta.url);
let cfg: any = {};
try { cfg = JSON.parse(readFileSync(path, "utf8")); } catch {}
cfg.ledger = { address: rc.contractAddress, deployTx: hash, deployBlock: Number(rc.blockNumber) };
writeFileSync(path, JSON.stringify(cfg, null, 2) + "\n");
