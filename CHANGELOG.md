# Changelog

## 1.2.0, 2 December 2026 (UTC)

- A hostile campaign against the live TiraiLedger: `pnpm hostile` turns every accepted write into replays, one-bit
  forgeries, classical-only signatures, strangers' keys, recipients without a post-quantum key and out-of-limit consents,
  simulated with `eth_call` (no key, nothing broadcast). 1,040 attempts, 1,040 refused for the expected reason, 0 accepted
  (`evidence/adversarial-2026-12-02.json`). A workflow runs 60 every hour until 16 December and fails if one is accepted.
  The site's footer links to it. No contract change.

## 1.1.3, 2 December 2026 (UTC)

- Every explorer link opens the QoreChain explorer on the testnet (`?network=testnet`): the site's transaction links, the ledger link in the footer, every transaction hash in the README's proof table (now clickable) and the judge pack. No contract change.

## 1.1.2, 2 December 2026 (UTC)

- When the day's relayed transactions are used up, the site says so in English and Malay and when it starts again, instead of showing a raw error. The relay was funded to the end of judging (16 December).

## 1.1.1, 2 December 2026 (UTC)

- README in English and Malay: a "Judges in 2 minutes" path and a link line to the demo video (89 s) at the top, and a two-page judge pack, docs/tirai-judges.pdf. No code change.

## 1.1.0, 2 December 2026 (UTC), after an independent review

- "Make the relay lie": the relay serves the utility's card with its own X25519 key, and the browser refuses to seal.
- "Break X25519 (quantum attacker)": the utility's X25519 key alone does not open a sealed day.
- The relay pauses itself below a funds floor, with a clear message; an hourly low-funds warning on the host.
- The utility console and `pnpm verify` re-check meter signatures with `@qorechain/pqc`.
- The published seeds are labelled as demo role keys. The narration was checked against the script by transcription.

## 1.0.0, 2 December 2026 (UTC)

- TiraiLedger on the diana testnet: utility-signed enrolment, meter-signed commits of sealed days, household-signed
  grants and withdrawals, all checked with `pqcVerify` and `pqcKeyStatus`.
- Utility and auditor accounts with ML-DSA-87 and ML-KEM-1024 keys registered, and signed recipient cards.
- The site in English and Malay: five steps on the testnet with no wallet, a relay that pays gas from a scoped EVM window.
