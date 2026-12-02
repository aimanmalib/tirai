// pnpm verify: re-check Tirai from public endpoints, with no key. You do not have to trust the site.
//   1. the utility's and the auditor's ML-DSA-87 and ML-KEM-1024 keys are registered, and each recipient card verifies
//      against both keys on chain
//   2. for each sealed day the site lists: the envelope's hash equals readings(meterId, day) on chain, and the meter's
//      ML-DSA-87 signature over that hash verifies
//   3. for each grant: the envelope's hash equals the one in the ledger's grant record
// SITE (default https://tirai.sasateguh.com) gives the envelopes; the chain gives everything they are checked against.
import { readFileSync } from "node:fs";
import { createPublicClient, http, keccak256, type Hex } from "viem";
import { batchVerify, mldsa87 } from "@qorechain/pqc";
import { fetchPqKeyStatus } from "@qorechain/qoresign/network";
import { envelopeFromText, verifyRecipientCard } from "@qorechain/qoreseal";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import abi from "../src/shared/ledger-abi.json" with { type: "json" };
import { CHAIN_ID, fromHexStr, readingMessage } from "../src/shared/tirai.js";

const site = (process.env.SITE ?? "https://tirai.sasateguh.com").replace(/\/$/, "");
const cfg = JSON.parse(readFileSync(new URL("../config/chain.json", import.meta.url), "utf8"));
const ledger = cfg.ledger.address as `0x${string}`;
const pub = createPublicClient({ transport: http(cfg.evmRpc) });
let pass = 0, fail = 0;
const check = (ok: boolean, what: string) => { ok ? pass++ : fail++; console.log(`${ok ? "ok  " : "FAIL"} ${what}`); };

for (const role of ["utility", "auditor"] as const) {
  const address = cfg[role] as string;
  const pq = await fetchPqKeyStatus({ rest: cfg.rest, address });
  const kem = await fetchKemKey({ rest: cfg.rest, address });
  check(!!pq.registered && !!pq.publicKey, `${role} ${address}: ML-DSA-87 key registered`);
  check(!!kem.registered && kem.publicKey?.length === 1568, `${role}: ML-KEM-1024 key registered (1568 bytes)`);
  const card = await (await fetch(`${site}/cards/${role}.json`)).json();
  try {
    verifyRecipientCard({ card, chainId: CHAIN_ID, address, pqPublicKey: pq.publicKey!, mlkemPublicKey: kem.publicKey! });
    check(true, `${role}: recipient card verifies against both keys on chain`);
  } catch (e) {
    check(false, `${role}: recipient card: ${(e as Error).message}`);
  }
}

const feed = await (await fetch(`${site}/api/feed`)).json() as {
  readings: { meterId: Hex; meterKey: Hex; day: number; envelope: string; sig: Hex }[];
  grants: { grantId: number; envelope: string }[];
};
const sigItems: { publicKey: Uint8Array; message: Uint8Array; signature: Uint8Array }[] = [];
for (const r of feed.readings) {
  const env = envelopeFromText(r.envelope);
  const hash = keccak256(env);
  const onChain = (await pub.readContract({ address: ledger, abi, functionName: "readings", args: [r.meterId, BigInt(r.day)] })) as Hex;
  check(onChain.toLowerCase() === hash.toLowerCase(), `meter ${r.meterId.slice(0, 10)}… day ${r.day}: envelope hash is the one on chain`);
  const msg = readingMessage(cfg.evmChainId, ledger, r.meterId, r.day, hash);
  check(keccak256(fromHexStr(r.meterKey)) === r.meterId, `meter ${r.meterId.slice(0, 10)}… day ${r.day}: meter id is the hash of its key`);
  sigItems.push({ publicKey: fromHexStr(r.meterKey), message: fromHexStr(msg), signature: fromHexStr(r.sig) });
}
// Every meter signature at once, with @qorechain/pqc (a second ML-DSA-87 implementation from the signer's QoreSign).
const firstBad = batchVerify(mldsa87, sigItems);
check(firstBad === -1, `${sigItems.length} meter ML-DSA-87 signatures verify (@qorechain/pqc batchVerify)${firstBad >= 0 ? `: #${firstBad} fails` : ""}`);
for (const g of feed.grants) {
  const rec = (await pub.readContract({ address: ledger, abi, functionName: "grants", args: [BigInt(g.grantId)] })) as { envelopeHash: Hex };
  check(rec.envelopeHash.toLowerCase() === keccak256(envelopeFromText(g.envelope)).toLowerCase(), `grant ${g.grantId}: audit envelope hash is the one on chain`);
}
console.log(`\n${pass} of ${pass + fail} checks passed (${feed.readings.length} sealed days, ${feed.grants.length} grants, site ${site}, ledger ${ledger})`);
process.exit(fail ? 1 : 0);
