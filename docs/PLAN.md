# Tirai plan

Track: **Encrypted Apps**. Track requirements (organiser's words): "ML-KEM-1024 encryption, registered recipient keys,
ML-DSA key binding, client-side encryption and decryption."

## The problem

Half-hourly smart meter data shows when a home is occupied and what runs in it. Tirai keeps the meter honest (every
reading is signed) while making the readings unreadable to everyone except the utility the household chose.

## Parts

| Part | What it does | Where |
| --- | --- | --- |
| Utility and auditor accounts | ML-DSA-87 key (proof of possession) and ML-KEM-1024 key registered on chain with `MsgRegisterKEMKey`, plus a recipient card signed with both signing keys | `scripts/register.ts`, `public/cards/` |
| Meter (in the browser) | Simulates a day of readings, signs the day with its own ML-DSA-87 key, seals it with QoreSeal to the utility's address after checking the card against the chain | `src/web/` |
| TiraiLedger (EVM) | Enrols a meter (utility's ML-DSA-87 signature, checked with `pqcKeyStatus` + `pqcVerify`), stores only the hash of each sealed day after `pqcVerify` of the meter's signature, logs time-boxed consent to an auditor signed by the household key | `contracts/src/TiraiLedger.sol` |
| Relay (server) | Pays gas from a scoped EVM window. Sees only envelopes and signatures, never plaintext | `src/server/` |
| Utility console (in the browser) | Opens envelopes with the utility's decryption key, checks the meter signature and the hash on chain | `src/web/` |
| Spy view | What anyone else sees: the chain record and the envelope bytes | `src/web/` |

## Rubric map

| Criterion | How Tirai answers it |
| --- | --- |
| Works as described (25) | Live demo with no wallet: run a meter, seal, commit, open as the utility, grant an auditor, watch the spy fail |
| QoreChain tech (25) | `MsgRegisterKEMKey` ×2, recipient cards, `pqcVerify` + `pqcKeyStatus` in TiraiLedger, scoped EVM window, @qorechain/qoreseal, qoresign, sdk, evm in package.json |
| PQ correctness (20) | ML-KEM-1024 + X25519 hybrid envelopes, ML-DSA-87 on every reading, consent and enrolment; messages bound to chain id + contract + nonce; tamper and replay tests |
| Originality (15) | Meter privacy: no meter or energy project in the track gallery on 2 December |
| Clarity (15) | README, EN + BM site, decision notes, threat model, limits stated plainly |

## Limits known up front

- The demo utility's and auditor's *decryption* keys are published so judges can play those roles. Their account keys are not.
- Time-boxed consent is enforced by the consoles reading the chain; once an auditor has opened an envelope, the plaintext is theirs.
