import { describe, expect, it } from "vitest";
import { batchVerify, mldsa87 } from "@qorechain/pqc";
import { pqKeyFromSeed, pqSign } from "@qorechain/qoresign";

describe("two ML-DSA-87 implementations agree", () => {
  const meter = pqKeyFromSeed(new Uint8Array(32).fill(9));
  const msg = new TextEncoder().encode("Tirai:reading:v1 test");
  const sig = pqSign(meter.secretKey, msg);
  it("@qorechain/pqc verifies a signature made with @qorechain/qoresign", () => {
    expect(mldsa87.verify(meter.publicKey, msg, sig)).toBe(true);
  });
  it("batchVerify names the first bad signature", () => {
    const bad = sig.slice(); bad[100] ^= 1;
    expect(batchVerify(mldsa87, [{ publicKey: meter.publicKey, message: msg, signature: sig }, { publicKey: meter.publicKey, message: msg, signature: bad }])).toBe(1);
  });
});
