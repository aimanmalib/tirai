import { describe, expect, it } from "vitest";
import { keccak256 } from "viem";
import { pqKeyFromSeed, pqSign } from "@qorechain/qoresign";
import { Relay, RelayError } from "../src/server/relay.js";
import { fromHexStr, grantMessage, meterIdOf, readingMessage, revokeMessage, toHexStr } from "../src/shared/tirai.js";

const LEDGER = "0x00000000000000000000000000000000000000aa" as const;
const AUDITOR = "0x00000000000000000000000000000000000000bb" as const;
const meter = pqKeyFromSeed(new Uint8Array(32).fill(1));
const home = pqKeyFromSeed(new Uint8Array(32).fill(2));
const other = pqKeyFromSeed(new Uint8Array(32).fill(3));
const utility = pqKeyFromSeed(new Uint8Array(32).fill(4));
const meterId = meterIdOf(meter.publicKey);

function relay() {
  const sent: string[] = [];
  const pub = {
    async readContract({ functionName }: { functionName: string }) {
      if (functionName === "meters") return [keccak256(home.publicKey), 5n, 1n, 1n, 0n];
      if (functionName === "grants") return { meterId };
      if (functionName === "grantCount") return 1n;
      throw new Error(functionName);
    },
    async simulateContract() { return {}; },
    async estimateContractGas() { return 100_000n; },
    async waitForTransactionReceipt() { return { status: "success", blockNumber: 1n, gasUsed: 1n }; },
  };
  const wallet = { account: { address: "0x1" }, chain: undefined, async writeContract({ functionName }: { functionName: string }) { sent.push(functionName); return "0xabc"; } };
  const r = new Relay({ pub: pub as never, wallet: wallet as never, abi: [], ledger: LEDGER, evmChainId: 9800, utilityPq: utility, ensureWindow: async () => {} });
  return { r, sent };
}
const env = new Uint8Array([1, 2, 3, 4]);

describe("relay", () => {
  it("sends a commit the meter signed", async () => {
    const { r, sent } = relay();
    const sig = pqSign(meter.secretKey, fromHexStr(readingMessage(9800, LEDGER, meterId, 20_000, keccak256(env))));
    await r.commit(toHexStr(meter.publicKey), 20_000, env, toHexStr(sig));
    expect(sent).toEqual(["commit"]);
  });

  it("refuses, before paying gas, a commit signed by another key or for another envelope", async () => {
    const { r, sent } = relay();
    const bad = pqSign(other.secretKey, fromHexStr(readingMessage(9800, LEDGER, meterId, 20_000, keccak256(env))));
    await expect(r.commit(toHexStr(meter.publicKey), 20_000, env, toHexStr(bad))).rejects.toBeInstanceOf(RelayError);
    const good = pqSign(meter.secretKey, fromHexStr(readingMessage(9800, LEDGER, meterId, 20_000, keccak256(env))));
    await expect(r.commit(toHexStr(meter.publicKey), 20_000, new Uint8Array([9]), toHexStr(good))).rejects.toThrow(/does not match/);
    expect(sent).toEqual([]);
  });

  it("refuses a grant whose signature names another auditor", async () => {
    const { r, sent } = relay();
    const msg = grantMessage(9800, LEDGER, meterId, "0x00000000000000000000000000000000000000cc", 1, 1, 2_000_000_000, keccak256(env), 0n);
    const sig = pqSign(home.secretKey, fromHexStr(msg));
    await expect(r.grant({ householdKey: toHexStr(home.publicKey), meterId, auditor: AUDITOR, fromDay: 1, toDay: 1, expiresAt: 2_000_000_000, envelope: env, sig: toHexStr(sig) })).rejects.toThrow(/does not match/);
    expect(sent).toEqual([]);
  });

  it("refuses a withdrawal not signed by the household", async () => {
    const { r, sent } = relay();
    const bad = pqSign(meter.secretKey, fromHexStr(revokeMessage(9800, LEDGER, 0n, 0n)));
    await expect(r.revoke({ householdKey: toHexStr(home.publicKey), grantId: 0, sig: toHexStr(bad) })).rejects.toThrow(/withdrawal/);
    const good = pqSign(home.secretKey, fromHexStr(revokeMessage(9800, LEDGER, 0n, 0n)));
    await r.revoke({ householdKey: toHexStr(home.publicKey), grantId: 0, sig: toHexStr(good) });
    expect(sent).toEqual(["revoke"]);
  });

  it("refuses keys and signatures of the wrong length", async () => {
    const { r } = relay();
    await expect(r.commit("0x1234", 1, env, "0x00")).rejects.toThrow(/length/);
    await expect(r.enrol("0x1234", keccak256(env))).rejects.toThrow(/2592/);
  });
});
