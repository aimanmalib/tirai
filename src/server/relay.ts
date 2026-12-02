// The relay: pays gas for the browser. It only ever handles public keys, signatures and sealed envelopes; it never
// sees a reading. One queue, so the EVM nonce, the enrol nonce and the window are used in order.
import { getAddress, keccak256, type Abi, type Hex, type PublicClient, type WalletClient } from "viem";
import { pqSign, pqVerify, type PqKeyPair } from "@qorechain/qoresign";
import { enrolMessage, fromHexStr, grantMessage, meterIdOf, readingMessage, revokeMessage, toHexStr, type Addr } from "../shared/tirai.js";

export interface RelayDeps {
  pub: PublicClient;
  wallet: WalletClient;
  abi: Abi;
  ledger: Addr;
  evmChainId: number;
  /** The utility's ML-DSA-87 key: it signs enrolments (the utility decides which meters report to it). */
  utilityPq: PqKeyPair;
  /** Make sure the relay has a live EVM window scoped to the ledger before sending. */
  ensureWindow: () => Promise<void>;
  gas?: bigint;
  log?: (line: string) => void;
}

export interface Sent {
  tx: Hex;
  block: number;
  gasUsed: number;
}

export class RelayError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const KEY_LEN = 2592;
const SIG_LEN = 4627;

export class Relay {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly d: RelayDeps) {}

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job, job);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async read<T>(fn: string, args: unknown[] = []): Promise<T> {
    return (await this.d.pub.readContract({ address: this.d.ledger, abi: this.d.abi, functionName: fn, args })) as T;
  }

  private async send(fn: string, args: unknown[]): Promise<Sent> {
    await this.d.ensureWindow();
    // Simulate first (plain eth_call, no state override: the PQC precompiles are absent under overrides on diana),
    // so a call the ledger would refuse costs nothing and returns the ledger's own error name.
    let gas: bigint;
    try {
      await this.d.pub.simulateContract({ address: this.d.ledger, abi: this.d.abi, functionName: fn, args, account: this.d.wallet.account! });
      // The chain charges at least half of the gas limit, so the limit follows the estimate closely.
      const est = await this.d.pub.estimateContractGas({ address: this.d.ledger, abi: this.d.abi, functionName: fn, args, account: this.d.wallet.account! });
      gas = (est * 125n) / 100n;
    } catch (e) {
      const name = (e as { cause?: { data?: { errorName?: string } } }).cause?.data?.errorName;
      throw new RelayError(`the ledger refuses this: ${name ?? (e as Error).message.split("\n")[0]}`, 422);
    }
    const tx = await this.d.wallet.writeContract({
      address: this.d.ledger, abi: this.d.abi, functionName: fn, args, gas: this.d.gas ?? gas,
      chain: this.d.wallet.chain, account: this.d.wallet.account!,
    });
    const rc = await this.d.pub.waitForTransactionReceipt({ hash: tx, timeout: 60_000 });
    if (rc.status !== "success") throw new RelayError(`transaction reverted: ${tx}`, 502);
    this.d.log?.(`${fn} ${tx} gas ${rc.gasUsed}`);
    return { tx, block: Number(rc.blockNumber), gasUsed: Number(rc.gasUsed) };
  }

  /** Enrol a meter for a household: the utility signs, the relay sends. */
  enrol(meterKeyHex: string, householdKeyHash: Hex): Promise<Sent & { meterId: Hex }> {
    return this.serial(async () => {
      const meterKey = fromHexStr(meterKeyHex);
      if (meterKey.length !== KEY_LEN) throw new RelayError("the meter key must be an ML-DSA-87 public key (2592 bytes)");
      if (!/^0x[0-9a-f]{64}$/.test(householdKeyHash)) throw new RelayError("householdKeyHash must be 32 bytes of hex");
      const meterId = meterIdOf(meterKey);
      const nonce = await this.read<bigint>("enrolNonce");
      const msg = enrolMessage(this.d.evmChainId, this.d.ledger, nonce, meterId, householdKeyHash);
      const onChain = await this.read<Hex>("enrolMessage", [meterId, householdKeyHash, nonce]);
      if (onChain.toLowerCase() !== msg.toLowerCase()) throw new RelayError("enrol message differs from the ledger's", 500);
      const sig = pqSign(this.d.utilityPq.secretKey, fromHexStr(msg));
      return { ...(await this.send("enrol", [toHexStr(meterKey), householdKeyHash, toHexStr(sig)])), meterId };
    });
  }

  /** Commit one sealed day. The relay checks the hash and the meter's signature before paying for it. */
  commit(meterKeyHex: string, day: number, envelope: Uint8Array, sigHex: string): Promise<Sent & { envelopeHash: Hex }> {
    return this.serial(async () => {
      const meterKey = fromHexStr(meterKeyHex);
      const sig = fromHexStr(sigHex);
      if (meterKey.length !== KEY_LEN || sig.length !== SIG_LEN) throw new RelayError("bad key or signature length");
      if (!Number.isInteger(day) || day < 0) throw new RelayError("bad day");
      const envelopeHash = keccak256(envelope);
      const msg = readingMessage(this.d.evmChainId, this.d.ledger, meterIdOf(meterKey), day, envelopeHash);
      if (!pqVerify(meterKey, fromHexStr(msg), sig)) throw new RelayError("the meter signature does not match this envelope", 422);
      return { ...(await this.send("commit", [toHexStr(meterKey), BigInt(day), envelopeHash, toHexStr(sig)])), envelopeHash };
    });
  }

  grant(a: { householdKey: string; meterId: Hex; auditor: Addr; fromDay: number; toDay: number; expiresAt: number; envelope: Uint8Array; sig: string }) {
    return this.serial(async () => {
      const key = fromHexStr(a.householdKey);
      const sig = fromHexStr(a.sig);
      if (key.length !== KEY_LEN || sig.length !== SIG_LEN) throw new RelayError("bad key or signature length");
      const envelopeHash = keccak256(a.envelope);
      const m = await this.read<readonly [Hex, bigint, bigint, bigint, bigint]>("meters", [a.meterId]);
      const msg = grantMessage(this.d.evmChainId, this.d.ledger, a.meterId, getAddress(a.auditor), a.fromDay, a.toDay, a.expiresAt, envelopeHash, m[4]);
      if (!pqVerify(key, fromHexStr(msg), sig)) throw new RelayError("the household signature does not match this grant", 422);
      const sent = await this.send("grant", [toHexStr(key), a.meterId, getAddress(a.auditor), BigInt(a.fromDay), BigInt(a.toDay), BigInt(a.expiresAt), envelopeHash, toHexStr(sig)]);
      const grantId = (await this.read<bigint>("grantCount")) - 1n;
      return { ...sent, envelopeHash, grantId: Number(grantId) };
    });
  }

  revoke(a: { householdKey: string; grantId: number; sig: string }) {
    return this.serial(async () => {
      const key = fromHexStr(a.householdKey);
      const sig = fromHexStr(a.sig);
      if (key.length !== KEY_LEN || sig.length !== SIG_LEN) throw new RelayError("bad key or signature length");
      const g = await this.read<{ meterId: Hex }>("grants", [BigInt(a.grantId)]).catch(() => {
        throw new RelayError("no such grant");
      });
      const nonce = await this.consentNonce(g.meterId);
      const msg = revokeMessage(this.d.evmChainId, this.d.ledger, BigInt(a.grantId), nonce);
      if (!pqVerify(key, fromHexStr(msg), sig)) throw new RelayError("the household signature does not match this withdrawal", 422);
      return this.send("revoke", [toHexStr(key), BigInt(a.grantId), toHexStr(sig)]);
    });
  }

  /** The consent nonce a household signs next. */
  async consentNonce(meterId: Hex): Promise<bigint> {
    return (await this.read<readonly [Hex, bigint, bigint, bigint, bigint]>("meters", [meterId]))[4];
  }
}

