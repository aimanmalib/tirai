// pnpm tsx scripts/proof.ts: one full Tirai day on diana, through the same relay code the demo server uses.
//   1. a new meter and household key pair (ML-DSA-87), enrolled by the utility
//   2. yesterday's readings sealed with QoreSeal to the utility's address (card checked against the chain)
//   3. the meter signs the envelope hash, the relay commits it (pqcVerify on chain)
//   4. the utility opens it; the auditor cannot
//   5. the household re-seals the day to the auditor and grants 1 hour of access; the auditor opens it
// Writes evidence/proof-<time>.json with public data only.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { keccak256 } from "viem";
import { pqKeyFromSeed, pqSign } from "@qorechain/qoresign";
import { envelopeToText, open } from "@qorechain/qoreseal";
import { sealToAddresses } from "@qorechain/qoreseal/network";
import abi from "../src/shared/ledger-abi.json" with { type: "json" };
import { buildRelay } from "../src/server/chain.js";
import { loadChainConfig } from "../src/server/config.js";
import {
  CHAIN_ID, PURPOSE_AUDIT, PURPOSE_READING, dayOf, decodeReadings, encodeReadings, fromHexStr, grantMessage, meterIdOf,
  readingMessage, simulateDay, toHexStr, type Addr,
} from "../src/shared/tirai.js";
import { readAccounts, sealAccount } from "./lib-accounts.js";

const cfg = loadChainConfig(new URL("../config/chain.json", import.meta.url));
const { relay, pub } = await buildRelay(cfg, abi as any, new URL("../state/accounts.json", import.meta.url).pathname);
const card = (r: string) => JSON.parse(readFileSync(`public/cards/${r}.json`, "utf8"));
const { mnemonics } = readAccounts();
const utility = sealAccount(mnemonics.utility);
const auditor = sealAccount(mnemonics.auditor);
const out: Record<string, unknown> = { ledger: cfg.ledger, at: new Date().toISOString() };

const meter = pqKeyFromSeed(randomBytes(32));
const home = pqKeyFromSeed(randomBytes(32));
const meterId = meterIdOf(meter.publicKey);
const enrol = await relay.enrol(toHexStr(meter.publicKey), keccak256(home.publicKey));
out.enrol = enrol;
console.log(`1 enrolled meter ${meterId}: ${enrol.tx} (gas ${enrol.gasUsed})`);

const day = dayOf(Date.now() / 1000) - 1;
const readings = simulateDay(meterId, day);
const envelope = await sealToAddresses({
  rest: cfg.rest, chainId: CHAIN_ID, purpose: PURPOSE_READING,
  recipients: [{ address: cfg.utility, card: card("utility") }], plaintext: encodeReadings(readings),
});
const sig = pqSign(meter.secretKey, fromHexStr(readingMessage(cfg.evmChainId, cfg.ledger, meterId, day, keccak256(envelope))));
const commit = await relay.commit(toHexStr(meter.publicKey), day, envelope, toHexStr(sig));
out.commit = { ...commit, day, envelopeBytes: envelope.length };
console.log(`2-3 sealed ${encodeReadings(readings).length} bytes into ${envelope.length}, committed day ${day}: ${commit.tx} (gas ${commit.gasUsed})`);

const onChain = await pub.readContract({ address: cfg.ledger, abi: abi as any, functionName: "readings", args: [meterId, BigInt(day)] });
if (onChain !== commit.envelopeHash) throw new Error("hash on chain differs");
const opened = decodeReadings(open({ chainId: CHAIN_ID, purpose: PURPOSE_READING, envelope, keys: utility.sealKeys(0) }));
if (JSON.stringify(opened) !== JSON.stringify(readings)) throw new Error("utility opened something else");
let auditorRefused = false;
try { open({ chainId: CHAIN_ID, purpose: PURPOSE_READING, envelope, keys: auditor.sealKeys(0) }); } catch { auditorRefused = true; }
if (!auditorRefused) throw new Error("auditor opened the utility's envelope");
out.utilityOpened = true;
out.auditorRefusedBeforeGrant = true;
console.log("4 utility opened the day; auditor could not");

const audit = await sealToAddresses({
  rest: cfg.rest, chainId: CHAIN_ID, purpose: PURPOSE_AUDIT,
  recipients: [{ address: cfg.auditor, card: card("auditor") }], plaintext: encodeReadings(readings),
});
const expiresAt = Math.floor(Date.now() / 1000) + 3600;
const nonce = await relay.consentNonce(meterId);
const gsig = pqSign(home.secretKey, fromHexStr(grantMessage(cfg.evmChainId, cfg.ledger, meterId, auditor.evm as Addr, day, day, expiresAt, keccak256(audit), nonce)));
const grant = await relay.grant({ householdKey: toHexStr(home.publicKey), meterId, auditor: auditor.evm as Addr, fromDay: day, toDay: day, expiresAt, envelope: audit, sig: toHexStr(gsig) });
out.grant = { ...grant, expiresAt };
const auditOpened = decodeReadings(open({ chainId: CHAIN_ID, purpose: PURPOSE_AUDIT, envelope: audit, keys: auditor.sealKeys(0) }));
if (auditOpened.wh.join() !== readings.wh.join()) throw new Error("auditor opened something else");
console.log(`5 granted auditor 1 hour (grant ${grant.grantId}): ${grant.tx}; auditor opened the re-sealed day`);

mkdirSync("evidence", { recursive: true });
const file = `evidence/proof-${out.at!.toString().replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify(out, (_k, v) => (typeof v === "bigint" ? String(v) : v), 2) + "\n");
writeFileSync(file.replace(".json", ".envelope.txt"), envelopeToText(envelope) + "\n");
console.log(`wrote ${file}`);
