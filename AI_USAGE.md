# AI usage

I built Tirai with AI coding agents. This file says how: the workflow, what the agents generated, and what I did myself.

## Workflow

I work with Claude models through Claude Code. Tirai was built in one day, 2 December 2026 (UTC), by one builder
session, inside a pipeline I set up for hackathons.

1. **Coordinator.** A coordinator session read the fest rules, the prize page, the FAQ and the project gallery on
   2 December, and wrote a short brief for three new entries, one per track I had not entered. For this track it named
   the problem (smart meter data shows when a home is empty), the shape of the product (utility key on chain, meter
   signs and seals in the browser, chain keeps hashes only, time-boxed auditor consent, a "spy" view), the schedule
   with fallback scope at each checkpoint, and the rules (testnet only, no secrets in the repository, every public
   number from a test or a transaction).
2. **Builder.** One Claude Code session (Claude Opus 5.5) ran as a self-paced loop. In each pass it checked the time
   against the checkpoints, built the next part, ran its tests, committed and pushed, and wrote progress to a report
   file for the coordinator. It wrote the contract, the tests, the server, the site, the scripts and these documents.
3. **Checks the agent could not talk its way past.** Foundry unit, fuzz and invariant tests; vitest; a Playwright run
   that clicks the whole demo path and sends real testnet transactions in Chromium and in WebKit with an iPhone 13
   profile; a gitleaks scan; a house style linter for public text; CI on GitHub.

## After the first version (2 December, from 14:50 UTC)

A separate read-only session reviewed Tirai the way a judge would: it scored it against the rubric with the competing
entries, pressed the live demo twice, and wrote a ranked list of upgrades. The same builder session then built that
list one item at a time (version 1.1.0 in CHANGELOG.md), each with tests, a green CI run, a deploy and a check of the
live site in WebKit on an iPhone 13 profile. It left out one suggested kit, QoreScan, because it inventories a
QoreChain node and Tirai does not run one.

## What the agents generated

- `contracts/`: TiraiLedger, the tests and the invariant handler. `Pqc.sol` and the test mocks were adapted from my
  earlier entry Mentari.
- `src/`: the shared message builders, the relay server, the envelope store, the rate limiter, and the site in English
  and Malay.
- `scripts/`: account creation, key registration, deployment and the end-to-end proof run.
- The README, the Malay README, this file and the threat model.

## What I did

- I set the direction for my pipeline on 2 December: enter every track I am eligible for and make each entry as strong
  as it can be, without mistakes.
- I registered for the fest myself, with my GitHub, X and QoreX accounts.
- I set the standing rules the agents work under: testnet only, no keys in repositories or logs, no posts or messages
  in my name, bilingual sites, and text that passes my style linter.

## Where AI output was checked against something outside the model

- Every transaction hash in the README comes from a script run recorded in `evidence/`.
- The relay and the browser verify every ML-DSA-87 signature before anything is sent, and the contract verifies it
  again with `pqcVerify` on chain.
- The research claim about meter data comes from the paper it cites; the agent opened the paper's page before quoting it.
