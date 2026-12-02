# Contributing to Tirai

Thank you for looking. Tirai is a hackathon entry for Build Before Q-Day, so changes after the deadline wait until the
results are out.

## Set up

Node.js 22 (see `.nvmrc`), pnpm 12.9.1 and Foundry.

```bash
pnpm install --frozen-lockfile
(cd contracts && forge test)   # contracts: unit, fuzz and invariant tests
pnpm typecheck && pnpm test    # server and shared code
pnpm build                     # site into dist/, server into dist-server/
```

## Rules

- Testnet only. Never commit a mnemonic, private key or `.env` file; `state/` is ignored for that reason.
- Every number in the README or on the site comes from a test run or a transaction you can link.
- Text on the site lives in `src/web/locales/en.json` and `ms.json`; change both.
- One change per pull request, with the test that shows it works.
