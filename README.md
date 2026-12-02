<p align="center"><img src="brand/logo-512.png" width="112" height="112" alt="Tirai"></p>

<h1 align="center">Tirai</h1>

<p align="center"><a href="https://github.com/aimanmalib/tirai/actions/workflows/ci.yml"><img src="https://github.com/aimanmalib/tirai/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="https://github.com/aimanmalib/tirai/actions/workflows/hostile.yml"><img src="https://github.com/aimanmalib/tirai/actions/workflows/hostile.yml/badge.svg" alt="Hostile calls, hourly"></a> <a href="https://github.com/aimanmalib/tirai/blob/main/LICENSE"><img src="https://img.shields.io/github/license/aimanmalib/tirai" alt="Licence: Apache-2.0"></a> <img src="https://img.shields.io/badge/QoreChain-Diana%20testnet-7a1f3d" alt="QoreChain Diana testnet"></p>

<p align="center"><b>Your smart meter knows when you are home. Tirai seals every reading so only your utility can open it.</b> · <i>Meter pintar anda tahu bila anda di rumah. Tirai memeterai setiap bacaan supaya hanya utiliti anda boleh membukanya.</i><br>
<a href="https://tirai.sasateguh.com"><b>live demo</b></a> · <a href="https://tirai.sasateguh.com/video/tirai.mp4"><b>demo video</b></a> · <a href="#judges-in-2-minutes">judges in 2 minutes</a> · <a href="#proof-on-testnet">proof on testnet</a> · <a href="#encrypted-apps-track-requirements">track requirements</a> · <a href="#run-it">run it</a> · <a href="#limits">limits</a> · <a href="AI_USAGE.md">AI usage</a> · <a href="README.ms.md">Bahasa Melayu</a><br>
Built in Malaysia by <a href="https://aimanmalib.com">Aiman Malib</a> · <a href="https://sasateguh.com">Sasa Teguh</a></p>

<p align="center"><a href="https://tirai.sasateguh.com/video/tirai.mp4"><b>▶︎ demo video, 89 s</b></a> · <a href="docs/tirai-judges.pdf"><b>judge pack (PDF, 2 pages)</b></a> · <a href="https://tirai.sasateguh.com"><b>live demo, no wallet</b></a> · <a href="#judges-in-2-minutes"><b>judges in 2 minutes</b></a></p>

<p align="center"><b>1,040 hostile calls against the live contract, 0 accepted</b> (simulated with eth_call, <a href="evidence/adversarial-2026-12-02.json">evidence</a>; 60 more every hour in CI, <a href="#hostile-calls-against-the-live-contract">how</a>)</p>

<p align="center"><img src="docs/images/screenshot-desktop.png" width="640" alt="The Tirai home page: the headline, and one day of half-hourly readings from a simulated home with the empty hours shaded"> <img src="docs/images/screenshot-mobile-ms.png" width="180" alt="The same page in Malay on an iPhone"></p>

A smart meter reports how much power a home used every half hour. That curve is personal: a flat line from eight in the
morning says nobody is in, a spike at six says someone is cooking, a quiet night says when people sleep. Researchers
showed in 2010 that off-the-shelf statistics pull sleeping routines, meal times and the number of people at home out of
plain meter data ([Molina-Markham et al., "Private memoirs of a smart meter", BuildSys '10](https://dl.acm.org/doi/10.1145/1878431.1878446)).
Readings travel through networks and land in systems that keep them for years, which is the setting where "harvest now,
decrypt later" matters.

Tirai keeps the meter honest and the readings private:

- The utility publishes a post-quantum encryption key (ML-KEM-1024) on QoreChain, bound to its ML-DSA-87 identity.
- The meter seals each day of readings **in the browser** to the utility's address, and signs the sealed bytes with its
  own ML-DSA-87 key.
- The chain stores only the hash of each sealed day, after the `pqcVerify` precompile accepts the meter's signature.
- The utility console decrypts **in the browser**, then checks the hash on chain and the meter's signature.
- The household can let an energy auditor read chosen days for a limited time, re-sealing them to the auditor's
  registered key and signing the consent, which lands on chain. It can withdraw that consent.
- Everyone else, including the relay that pays gas, sees envelopes and hashes.

Built for **Build Before Q-Day: The QoreChain Developer Fest**, Encrypted Apps track. I built it during the fest: the
first commit is [`2b2b6ab`](https://github.com/aimanmalib/tirai/commit/2b2b6ab) on 2 December 2026 (UTC). The
submitted version is **1.2.0**, git tag [`v1.2.0`](https://github.com/aimanmalib/tirai/releases/tag/v1.2.0) ([CHANGELOG](CHANGELOG.md)).

<p align="center"><img src="docs/images/screenshot-curtain.png" width="640" alt="The same day after Tirai seals it: a maroon curtain covers the bars, which is what everyone except the utility sees"></p>

## Judges in 2 minutes

1. Open <https://tirai.sasateguh.com>. Press **Install the meter**, then **Seal yesterday**: two real testnet
   transactions, about 10 seconds each, no wallet.
2. Press **Open with the utility key**: the day opens in your browser, its hash matches the ledger and the meter's
   ML-DSA-87 signature verifies. Then press **Make the relay lie**: the browser refuses to seal to a tampered card.

The longer walk-through follows.

The [demo video](https://tirai.sasateguh.com/video/tirai.mp4) (89 seconds) shows the same path on the live site. Its narration is an AI clone of my own voice (ElevenLabs).

No wallet is needed. A relay pays the gas on the testnet, and it never sees a reading.

1. Open <https://tirai.sasateguh.com> and press **Draw the curtain** to see the idea.
2. Under **Try it in five steps**: install a meter, seal yesterday, open it with the utility key, try it as a snoop,
   then grant the auditor one hour, open it as the auditor, and withdraw the consent. Each write is a real transaction
   with a link that opens it in the QoreChain explorer on the testnet.
3. Read the contract, [`contracts/src/TiraiLedger.sol`](contracts/src/TiraiLedger.sol), and the two recipient cards in
   [`public/cards/`](public/cards/).
4. You do not have to trust the site: `pnpm install --frozen-lockfile && pnpm verify` needs no key. It checks both
   accounts' keys and recipient cards on chain, then every sealed day and grant the site lists against the hashes and
   ML-DSA-87 signatures the chain holds ([`evidence/verify.txt`](evidence/verify.txt) is a run).

The same path runs as a browser test, [`e2e/flow.e2e.ts`](e2e/flow.e2e.ts), which passed against the live site in
WebKit with an iPhone 13 profile and against a local server in Chromium on 2 December 2026.

## Proof on testnet

Network: QoreChain `qorechain-diana` (EVM chain id 9800). Every hash below is in [`evidence/`](evidence/).

| What | Address or transaction |
| --- | --- |
| TiraiLedger | [`0xf0bf5d45a474db5ac80eece7cfb154e5d24d90b9`](https://explore.qore.network/address/0xf0bf5d45a474db5ac80eece7cfb154e5d24d90b9?network=testnet), deployed in block 11143391, tx [`0x96042cbc9283046a9eed5417180f0b70042af4c1cc0d1c8417039b4c35550061`](https://explore.qore.network/tx/0x96042cbc9283046a9eed5417180f0b70042af4c1cc0d1c8417039b4c35550061?network=testnet) |
| Utility account | `qor1zde7r3vz8ml578j63grvg0henwgp7ulkat7l54`: ML-DSA-87 key registered in [`95A82813E1DF4598DD71E0937181222D88C9790B15E5C9831354AE445593016C`](https://explore.qore.network/tx/95A82813E1DF4598DD71E0937181222D88C9790B15E5C9831354AE445593016C?network=testnet), ML-KEM-1024 key registered (`MsgRegisterKEMKey`) in [`F7955EF065E8DEE816620AEB807E03490456D9E608E73B24115CFAFE358A0B92`](https://explore.qore.network/tx/F7955EF065E8DEE816620AEB807E03490456D9E608E73B24115CFAFE358A0B92?network=testnet) |
| Auditor account | `qor1q6u6znuz48yr8ltp4p7v9f3j2zwh2m7hrpu4cf`: ML-DSA-87 key registered in [`9F3FCA4063936BEC8F882181617856EA9E504B2D2FD679F02AB8812C9D574279`](https://explore.qore.network/tx/9F3FCA4063936BEC8F882181617856EA9E504B2D2FD679F02AB8812C9D574279?network=testnet), ML-KEM-1024 key registered in [`ADA11398859FC3FF4F6E6A94688907CC7520F15053C9A7EB4BF9B07ADEF4281E`](https://explore.qore.network/tx/ADA11398859FC3FF4F6E6A94688907CC7520F15053C9A7EB4BF9B07ADEF4281E?network=testnet) |
| Relay account (pays gas) | `qor178y7v6tm4fltndzm60ld0c88w99xgszl7s2y5f`: ML-DSA-87 key registered in [`9FB04C2F86AE6E773BC7360754EA59B38566E71E92E02FAAC84E63DDEEA50C4E`](https://explore.qore.network/tx/9FB04C2F86AE6E773BC7360754EA59B38566E71E92E02FAAC84E63DDEEA50C4E?network=testnet), scoped EVM window opened in [`669DCB6CE9C84BB40871CA0B66ABAE2DFA0A41C8E16A39920F8FB8E94B6E5371`](https://explore.qore.network/tx/669DCB6CE9C84BB40871CA0B66ABAE2DFA0A41C8E16A39920F8FB8E94B6E5371?network=testnet) |
| First full run ([`scripts/proof.ts`](scripts/proof.ts)) | enrol [`0x0eb307c8d296ef38d32caad2beb382a0199d1580babbed4da1864c0aefdb6acc`](https://explore.qore.network/tx/0x0eb307c8d296ef38d32caad2beb382a0199d1580babbed4da1864c0aefdb6acc?network=testnet) · commit [`0xc9706b880d739ba3d196a38a86a0a7831cadcade1e2076db4ca3920bea692e46`](https://explore.qore.network/tx/0xc9706b880d739ba3d196a38a86a0a7831cadcade1e2076db4ca3920bea692e46?network=testnet) · grant [`0x53a201282db15a206fe160c498ba9bc0885e834e3a0749736302d17a704dcbb1`](https://explore.qore.network/tx/0x53a201282db15a206fe160c498ba9bc0885e834e3a0749736302d17a704dcbb1?network=testnet) |

The constructor of TiraiLedger refuses a utility without a possession-proven ML-DSA-87 key, so the deployment itself
shows that `pqcKeyStatus` found the utility's key on chain. In the first run a 307-byte day of readings became a
2,027-byte envelope ([`evidence/proof-2026-12-02T11-15-27-429Z.json`](evidence/proof-2026-12-02T11-15-27-429Z.json),
the envelope itself is next to it).

## Hostile calls against the live contract

[`scripts/hostile.ts`](scripts/hostile.ts) takes every write TiraiLedger has accepted on the testnet and turns it into
attacks: replays, signatures with one bit flipped, real signatures moved to another day or meter, 65-byte classical
signatures where ML-DSA-87 is required, strangers' household keys, auditors with no post-quantum key, days in the
future, consents beyond the range or the 30-day limit. Each attempt is an `eth_call`, a simulation against the live
contract at the current block: nothing is broadcast and no key is needed, so anyone can run `pnpm hostile`. Each must be
refused with the error the threat model expects. As a control, real transactions re-simulated at the block before they
landed must be accepted, which shows the simulation really runs the ML-DSA-87 check.

The run in [`evidence/adversarial-2026-12-02.json`](evidence/adversarial-2026-12-02.json): 1,040 attempts in 20
classes at block 11162374, 1,040 refused for the expected reason, 0 accepted; control 6 of 6 accepted. The
[hostile workflow](.github/workflows/hostile.yml) runs 60 more every hour until 16 December 2026 (UTC) and fails if
one is accepted.

## Encrypted Apps track requirements

The track asks for "ML-KEM-1024 encryption, registered recipient keys, ML-DSA key binding, client-side encryption and
decryption." Where each is:

| Requirement | Where it is met |
| --- | --- |
| ML-KEM-1024 encryption | Every day of readings and every audit copy is a QoreSeal envelope: ML-KEM-1024 combined with X25519 (`src/web/App.tsx`, `sealDay` and `grant`) |
| Registered recipient keys | The utility and the auditor registered their ML-KEM-1024 keys with `MsgRegisterKEMKey` ([`scripts/register.ts`](scripts/register.ts), transactions above). The browser reads them from `/qorechain/pqc/v1/kem/{address}` before sealing |
| ML-DSA key binding | Each account signed a recipient card with its secp256k1 and ML-DSA-87 keys ([`public/cards/`](public/cards/)); the browser verifies the card against both keys on chain before it seals. On the EVM side, TiraiLedger binds each meter key to its household key with the utility's ML-DSA-87 signature, checked through `pqcKeyStatus` and `pqcVerify` |
| Client-side encryption and decryption | Sealing, opening, signing and verifying run in the visitor's browser. The server only relays public keys, signatures and envelopes (`src/server/relay.ts`) |

## How it works

```mermaid
flowchart LR
    subgraph Browser
        M["Meter<br/>ML-DSA-87 device key"]
        H["Household<br/>ML-DSA-87 consent key"]
        U["Utility console<br/>opens with the utility key"]
        A["Auditor console"]
    end
    subgraph Server["Relay (one container)"]
        R["pays gas, stores envelopes<br/>never sees a reading"]
    end
    subgraph QoreChain["QoreChain diana"]
        K["Key registry<br/>ML-DSA-87 + ML-KEM-1024"]
        L["TiraiLedger (EVM)<br/>hashes, consent"]
        P["pqcVerify 0x…0a01<br/>pqcKeyStatus 0x…0a02"]
    end
    M -- "reads the utility's KEM key + card" --> K
    M -- "envelope + signature" --> R
    H -- "consent signature" --> R
    R -- "scoped EVM window" --> L
    L --> P
    U -- "hash check" --> L
    A -- "grantLive?" --> L
```

**Keys on chain.** The utility and the auditor each followed the QoreSeal workshop: register an ML-DSA-87 key with a
proof of possession, register an ML-KEM-1024 key with `MsgRegisterKEMKey` signed with both keys, then sign a recipient
card that ties the X25519 half of the hybrid key to both signing keys.

**Sealing.** The browser calls `sealToAddresses` from `@qorechain/qoreseal`: it reads the recipient's key from the
chain, checks the card, and seals. The purpose string `tirai-reading-v1` is part of what is sealed, so an envelope made
for Tirai cannot be opened as one from another app. Audit copies use `tirai-audit-v1`.

**The ledger.** [`TiraiLedger`](contracts/src/TiraiLedger.sol) has no owner, no upgrade and no payable function. Every
signed message starts with a domain tag and carries the chain id and the ledger's address.

| Function | What it checks |
| --- | --- |
| `enrol(meterKey, householdKeyHash, utilitySig)` | The utility's ML-DSA-87 signature over the meter key's hash, the household key's hash and a nonce. The key is read from the chain's registry on every call, so a rotated utility key takes effect at once |
| `commit(meterKey, day, envelopeHash, meterSig)` | The meter is enrolled, the day is after its last day and not in the future, and `pqcVerify` accepts the meter's signature over the hash. Only the hash is stored |
| `grant(householdKey, meterId, auditor, fromDay, toDay, expiresAt, envelopeHash, sig)` | The household key matches the enrolment, the auditor has a possession-proven ML-DSA-87 key, the days are committed, the expiry is within 30 days, and the signature covers all of it plus a counter |
| `revoke(householdKey, grantId, sig)` | The household's signature over the grant id and the next counter value |

**The relay.** [`src/server/relay.ts`](src/server/relay.ts) checks each signature with ML-DSA-87 before paying for a
transaction, simulates the call first, and sends from an EVM window scoped to the ledger alone, which it renews when it
runs low. Writes are limited per visitor and per day ([`config/limits.json`](config/limits.json)).

## Kits and network features

| Kit or feature | Where |
| --- | --- |
| `@qorechain/qoreseal` | sealing, opening, recipient cards, `MsgRegisterKEMKey` |
| `@qorechain/qoresign` | ML-DSA-87 keys and signatures in the browser and the scripts, hybrid transaction signing |
| `@qorechain/sdk` | unified accounts, ML-DSA-87 registration, EVM window messages |
| `@qorechain/evm` | EVM window status and cost |
| `@qorechain/pqc` | a second ML-DSA-87 implementation: the utility console and `pnpm verify` re-check every meter signature with it (`mldsa87.verify`, `batchVerify`), separately from QoreSign, which signs |
| `pqcVerify` (`0x…0a01`) and `pqcKeyStatus` (`0x…0a02`) | [`contracts/src/lib/Pqc.sol`](contracts/src/lib/Pqc.sol), called from `enrol`, `commit`, `grant`, `revoke` and the constructor |
| Scoped EVM window | the relay's window lists only TiraiLedger in `allowed_targets` ([`src/server/chain.ts`](src/server/chain.ts)) |

## Run it

You need Node.js 22, pnpm 12.9.1 and Foundry.

```bash
pnpm install --frozen-lockfile
(cd contracts && forge build && forge test)
pnpm build
```

To run your own copy on the testnet:

```bash
pnpm accounts                    # creates state/accounts.json (mode 600) and prints the public addresses
# fund the relay address from the faucet, then:
pnpm tsx scripts/register.ts     # relay ML-DSA-87 key; utility and auditor ML-DSA-87 + ML-KEM-1024 keys and cards
pnpm tsx scripts/deploy.ts       # TiraiLedger, written to config/chain.json
pnpm tsx scripts/demo-keys.ts    # the demo decryption seeds in public/demo-keys/
pnpm tsx scripts/proof.ts        # one full day: enrol, seal, commit, open, grant
TIRAI_ACCOUNTS=$PWD/state/accounts.json pnpm start   # site and relay on http://127.0.0.1:8080
```

`deploy/deploy.sh` builds the container from a clean `git archive` of `HEAD`, keeps the previous image for
`deploy/deploy.sh --rollback`, and checks the public health route.

## Tests

| Suite | Count on 2 December 2026 | Command |
| --- | --- | --- |
| Foundry unit and fuzz tests | 34 (31 unit, 3 fuzz with 512 runs each) | `cd contracts && forge test` |
| Foundry invariants | 4, driven by a handler that sends valid and forged commits | same |
| vitest (shared code, relay, server, relay lie, hybrid envelope, two ML-DSA-87 implementations) | 26 | `pnpm test` |
| Playwright (Chromium and WebKit iPhone 13) | 2 tests per browser; the chain test sends real transactions and runs only with `TIRAI_E2E_CHAIN=1` | `pnpm playwright test` |

The invariants check that no forged reading is ever accepted, that each meter's day count matches the accepted
commits, that a meter's last day never moves back or past today, and that enrolments do not change. CI runs the
contracts, the typecheck, the unit tests, the build and a gitleaks scan of the history on every push, and lints the
contracts with [Sisir](https://github.com/aimanmalib/sisir).

## Make the relay lie

The relay is the one party every reading passes through, so the site lets you turn it against you. Under step 2,
**Make the relay lie** asks the relay for the utility's recipient card, and it answers with the real card with its own
X25519 key swapped in ([`src/server/lie.ts`](src/server/lie.ts)). The browser checks the card against the utility's
secp256k1 and ML-DSA-87 keys on chain and refuses to seal: `CARD_INVALID`, nothing sealed, nothing sent. The relay
also cannot swap the ML-KEM-1024 key, because the browser reads that key from the chain's registry itself. Tests:
[`test/lie.test.ts`](test/lie.test.ts) and the browser test, which presses the button in Chromium and in WebKit on an
iPhone 13 profile.

Under step 4, **Break X25519 (quantum attacker)** plays the attacker this track is about: it opens your sealed day with
the utility's real X25519 secret and any ML-KEM-1024 secret but the utility's. The envelope stays closed, because the
hybrid key needs both halves ([`test/hybrid.test.ts`](test/hybrid.test.ts)).

<p align="center"><img src="docs/images/relay-lie-mobile.png" width="260" alt="On an iPhone: the Make the relay lie button and the refusal, CARD_INVALID, nothing was sealed or sent"></p>

## Post-quantum: what is signed, and where

| Message | Signed by | Checked by |
| --- | --- | --- |
| `"Tirai:enrol:v1", chain id, ledger, nonce, meterId, householdKeyHash` | utility (server) | `pqcKeyStatus` + `pqcVerify` in `enrol` |
| `"Tirai:reading:v1", chain id, ledger, meterId, day, envelopeHash` | meter (browser) | relay before sending, `pqcVerify` in `commit`, utility console after opening |
| `"Tirai:grant:v1", chain id, ledger, meterId, auditor, fromDay, toDay, expiresAt, envelopeHash, counter` | household (browser) | relay, `pqcVerify` in `grant` |
| `"Tirai:revoke:v1", chain id, ledger, grantId, counter` | household (browser) | `pqcVerify` in `revoke` |

The envelope itself is authenticated: change one bit and it does not open (`DECRYPTION_FAILED`, step 3 on the site).
The threat model is in [`docs/threat-model.md`](docs/threat-model.md).

## Limits

- **Demo role keys: the demo publishes two decryption seeds.** The utility's account keys and its identity on chain
  are not published, and neither are the auditor's. The utility's and the auditor's QoreSeal seeds are in
  [`public/demo-keys/`](public/demo-keys/) so that anyone can play those roles. They open envelopes and nothing else:
  the account secret words, the secp256k1 keys and the ML-DSA-87 keys are not derivable from them. A real utility keeps
  its seed in its own office, and the same code works with a key that is never published.
- **Readings are simulated in the browser.** A real meter would keep its ML-DSA-87 key in hardware. Here the meter key
  lives in the visitor's browser storage.
- **Consent cannot be taken back once used.** The expiry and the withdrawal are on chain and the auditor console obeys
  them, but once an auditor has opened a day, they have seen it.
- **The relay is trusted to relay.** It can refuse to send, and it learns when a meter reports. It cannot read, change
  or forge a reading: the ledger checks the meter's signature, and the hash ties the stored envelope to the chain.
- **The rate limit trusts the CDN's client address header.** Someone who reaches the origin directly could spread
  writes over made-up addresses; the daily cap for the whole site still holds.
- **The envelope store is a file on the server.** It holds ciphertext, public keys and signatures only, and every
  envelope can be checked against its hash on chain.
- Testnet only. Test QOR has no value.

## AI disclosure

I'm a solo builder in Malaysia. I built Tirai with AI coding agents, and [AI_USAGE.md](AI_USAGE.md) says how.

## Credits

- QoreChain workshop examples, [qorechain/build-before-qday](https://github.com/qorechain/build-before-qday)
  (Apache-2.0): workshop 3 QoreSeal (registration, cards, sealing) and the EVM window script; workshop 2 vault
  (`pqcVerify` and `pqcKeyStatus` calls). [`NOTICE`](NOTICE) lists them.
- QoreChain kits: `@qorechain/qoreseal`, `@qorechain/qoresign`, `@qorechain/sdk`, `@qorechain/evm`.
- My own fest entries, Apache-2.0: [Mentari](https://github.com/aimanmalib/mentari) (the `Pqc.sol` library, the test
  mocks and the deploy script pattern) and [Sisir](https://github.com/aimanmalib/sisir) (the contract lint in CI).
- Libraries: viem, React, Vite, noble and scure (through the kits), Foundry's forge-std, vitest, Playwright.
- Fonts: Familjen Grotesk and Atkinson Hyperlegible, SIL Open Font License 1.1, through Fontsource.
- Smart meter privacy research: Molina-Markham, Shenoy, Fu, Cecchet and Irwin, BuildSys '10.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## Licence

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

## Work with Sasa Teguh

I built this project. I run [Sasa Teguh](https://sasateguh.com), a studio in Malaysia that builds websites found on Google and in AI answers, and sets up systems like this one for businesses.

[Book a call](https://sasateguh.com/book) · hello@sasateguh.com · [More from Sasa Teguh](https://github.com/sasateguh)
