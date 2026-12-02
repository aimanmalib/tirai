import { describe, expect, it } from "vitest";
import { deriveSealKeys, signRecipientCard, verifyRecipientCard } from "@qorechain/qoreseal";
import { addressFromPublicKey, deriveCanonicalPqKey, deriveClassicalKey } from "@qorechain/qoresign";
import { lyingCard } from "../src/server/lie.js";

// A test account (public test phrase, never funded).
const mnemonic = "abandon ".repeat(23) + "art";
const classical = deriveClassicalKey({ mnemonic });
const address = addressFromPublicKey(classical.publicKey, "secp256k1").bech32;
const pq = deriveCanonicalPqKey({ mnemonic, address });
const keys = deriveSealKeys({ mnemonic });
const real = signRecipientCard({ chainId: "qorechain-diana", address, keys, classicalKey: classical, pqKey: pq });
const check = (card: unknown) => verifyRecipientCard({ card: card as never, chainId: "qorechain-diana", address, pqPublicKey: pq.publicKey, mlkemPublicKey: keys.mlkemPublicKey });

describe("make the relay lie", () => {
  it("the real card verifies against the account's keys", () => {
    expect(() => check(real)).not.toThrow();
  });
  it("the relay's card (real card, relay's X25519 key) is refused against the same keys", () => {
    const forged = lyingCard(real as unknown as { x25519PublicKey: string });
    expect(forged.x25519PublicKey).not.toBe((real as unknown as { x25519PublicKey: string }).x25519PublicKey);
    expect(() => check(forged)).toThrow();
  });
});
