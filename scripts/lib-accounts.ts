// Testnet accounts for Tirai. The secret words live in state/accounts.json (mode 600, ignored by git) and are
// never printed. Utility and auditor follow the QoreSeal workshop derivation (qoresign); the relay, which deploys
// and sends EVM transactions, uses the SDK's unified account so the same key signs on both lanes.
import { closeSync, constants, existsSync, mkdirSync, openSync, readFileSync, statSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import { generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { addressFromPublicKey, deriveCanonicalPqKey, deriveClassicalKey } from "@qorechain/qoresign";
import { deriveSealKeys } from "@qorechain/qoreseal";
import { deriveUnifiedAccount } from "@qorechain/sdk";
import { bech32 } from "@scure/base";

export const ROLES = ["utility", "auditor", "relay"] as const;
export type Role = (typeof ROLES)[number];
type AccountsFile = { version: 1; createdAt: string; mnemonics: Record<Role, string> };

export const ACCOUNTS_PATH = process.env.TIRAI_ACCOUNTS ?? new URL("../state/accounts.json", import.meta.url).pathname;

export function ensureAccountsFile(path = ACCOUNTS_PATH): boolean {
  if (existsSync(path)) return false;
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const mnemonics = Object.fromEntries(ROLES.map((r) => [r, generateMnemonic(wordlist, 256)])) as Record<Role, string>;
  const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
  try {
    writeSync(fd, JSON.stringify({ version: 1, createdAt: new Date().toISOString(), mnemonics }, null, 2) + "\n");
  } finally {
    closeSync(fd);
  }
  return true;
}

export function readAccounts(path = ACCOUNTS_PATH): AccountsFile {
  const mode = statSync(path).mode & 0o777;
  if (mode & 0o077) throw new Error(`${path} has mode ${mode.toString(8)}; run chmod 600 on it`);
  const f = JSON.parse(readFileSync(path, "utf8")) as AccountsFile;
  if (f.version !== 1) throw new Error("unknown accounts file");
  return f;
}

export function evmOf(qor: string): `0x${string}` {
  const bytes = bech32.fromWords(bech32.decode(qor as `${string}1${string}`).words);
  return `0x${Buffer.from(bytes).toString("hex")}`;
}

/** A QoreSeal-style account: classical key, canonical ML-DSA-87 key, seal keys by index. */
export function sealAccount(mnemonic: string) {
  const classical = deriveClassicalKey({ mnemonic });
  const address = addressFromPublicKey(classical.publicKey, "secp256k1").bech32;
  const pq = deriveCanonicalPqKey({ mnemonic, address });
  return { classical, address, evm: evmOf(address), pq, sealKeys: (index = 0) => deriveSealKeys({ mnemonic, index }) };
}

export async function relayAccount(mnemonic: string) {
  return deriveUnifiedAccount(mnemonic, 0);
}
