// "Make the relay lie": what a dishonest relay could serve in place of the utility's recipient card. It takes the
// utility's real card and swaps in its own X25519 key, so half of anything sealed to the card would go to a key the relay holds.
// The card's signature (made with the utility's secp256k1 and ML-DSA-87 keys) no longer covers the fields, so a browser
// that checks the card against the keys on chain refuses to seal. Nothing here touches the chain or the real utility.
import { generateSealKeys } from "@qorechain/qoreseal";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

export function lyingCard<T extends { x25519PublicKey: string }>(realCard: T): T {
  return { ...realCard, x25519PublicKey: hex(generateSealKeys().x25519PublicKey) };
}
