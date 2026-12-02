// pnpm accounts: create the accounts file once, then print PUBLIC addresses only.
import { ensureAccountsFile, readAccounts, relayAccount, sealAccount } from "./lib-accounts.js";

if (ensureAccountsFile()) console.log("created state/accounts.json (mode 600)");
const { mnemonics } = readAccounts();
for (const role of ["utility", "auditor"] as const) {
  const a = sealAccount(mnemonics[role]);
  console.log(`${role.padEnd(8)} ${a.address}  ${a.evm}`);
}
const r = await relayAccount(mnemonics.relay);
console.log(`${"relay".padEnd(8)} ${r.cosmos}  ${r.evm}`);
