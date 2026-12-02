import { describe, expect, it } from "vitest";
import { generateSealKeys, open, recipientOf, seal } from "@qorechain/qoreseal";

// What a quantum attacker who broke X25519 holds: the recipient's X25519 secret, but not its ML-KEM-1024 secret.
describe("hybrid envelope", () => {
  const utility = generateSealKeys();
  const env = seal({ chainId: "qorechain-diana", purpose: "tirai-reading-v1", recipients: [recipientOf(utility)], plaintext: new Uint8Array([1, 2, 3]) });
  it("opens with both secrets", () => {
    expect(open({ chainId: "qorechain-diana", purpose: "tirai-reading-v1", envelope: env, keys: utility })).toEqual(new Uint8Array([1, 2, 3]));
  });
  it("does not open with the X25519 secret alone", () => {
    const other = generateSealKeys();
    const xOnly = { ...utility, mlkemSecretKey: other.mlkemSecretKey };
    expect(() => open({ chainId: "qorechain-diana", purpose: "tirai-reading-v1", envelope: env, keys: xOnly })).toThrow();
  });
});
