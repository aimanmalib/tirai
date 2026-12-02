// One-off: move Tirai's share of test QOR from the coordinator's testnet funding account to the relay.
// The funding phrase is read from a file outside this repository and is never printed. When the funding account
// has no ML-DSA-87 key yet, it registers one first (the only transaction the chain accepts classically signed).
import { readFileSync } from "node:fs";
import { buildRegisterPqcKeyMsg, deriveUnifiedAccount, fetchPqcStatus, signProofOfPossession } from "@qorechain/sdk";
import { broadcastUnified, balanceUqor, NET } from "./lib-chain.js";
import { readAccounts, relayAccount } from "./lib-accounts.js";

const path = process.argv[2];
const qor = BigInt(process.argv[3] ?? "20");
if (!path) throw new Error("usage: take-funds <funding accounts file> [QOR]");
const fund = await deriveUnifiedAccount(JSON.parse(readFileSync(path, "utf8")).mnemonic, 0);
const relay = await relayAccount(readAccounts().mnemonics.relay);
const st = await fetchPqcStatus({ rest: NET.rest, address: fund.cosmos });
if (!st.registered) {
  const pop = signProofOfPossession({ chainId: NET.chainId, account: fund.cosmos, keypair: fund.pqc });
  const tx = await broadcastUnified(fund, "classical", [buildRegisterPqcKeyMsg(fund.cosmos, { pqcKeypair: fund.pqc, proofOfPossession: pop })]);
  console.log(`registered the funding account's ML-DSA-87 key: ${tx}`);
  await new Promise((r) => setTimeout(r, 8000));
}
const amount = [{ denom: "uqor", amount: String(qor * 1_000_000n) }];
const msg = { typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: { fromAddress: fund.cosmos, toAddress: relay.cosmos, amount } };
const tx = await broadcastUnified(fund, "hybrid", [msg]);
console.log(`sent ${qor} QOR ${fund.cosmos} -> ${relay.cosmos}: ${tx}`);
await new Promise((r) => setTimeout(r, 8000));
console.log(`relay balance ${(await balanceUqor(relay.cosmos)) / 1_000_000n} QOR`);
