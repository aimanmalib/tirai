// Publish the demo utility's and auditor's DECRYPTION seeds (QoreSeal key #0) so judges can play those roles.
// Only the 32-byte seal seed is written: it gives the ML-KEM-1024 and X25519 keys, nothing else. The account's
// secret words, its secp256k1 key and its ML-DSA-87 key are not derivable from it, so the accounts stay safe.
import { mkdirSync, writeFileSync } from "node:fs";
import { readAccounts, sealAccount } from "./lib-accounts.js";
import { toHexStr } from "../src/shared/tirai.js";

const { mnemonics } = readAccounts();
mkdirSync("public/demo-keys", { recursive: true });
for (const role of ["utility", "auditor"] as const) {
  const a = sealAccount(mnemonics[role]);
  const k = a.sealKeys(0);
  writeFileSync(`public/demo-keys/${role}.json`, JSON.stringify({
    note: "Testnet demo only. Decryption seed of QoreSeal key #0, published on purpose so anyone can play this role.",
    address: a.address, keyIndex: 0, seed: toHexStr(k.seed), mlkemPublicKey: toHexStr(k.mlkemPublicKey).slice(0, 66) + "…",
  }, null, 2) + "\n");
  console.log(`public/demo-keys/${role}.json`);
}
