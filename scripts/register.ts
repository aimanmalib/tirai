// pnpm tsx scripts/register.ts: put every Tirai account's keys on chain, once. Each step reads first, so a second
// run sends nothing. Utility and auditor follow workshop-3/01-qoreseal/seal.mjs (qorechain/build-before-qday,
// Apache-2.0): ML-DSA-87 key with proof of possession, then the ML-KEM-1024 key, then a signed recipient card.
import { mkdirSync, writeFileSync } from "node:fs";
import { encodeSecp256k1Pubkey } from "@cosmjs/amino";
import { encodePubkey, makeAuthInfoBytes } from "@cosmjs/proto-signing";
import { TxBody } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import { buildRegisterPqKeyMessage, signHybrid } from "@qorechain/qoresign";
import { broadcastTx, fetchPqKeyStatus, simulateTx, submitWithSignBytesFallback } from "@qorechain/qoresign/network";
import { buildRegisterKemKeyMessage, describeKemRegistryError, signRecipientCard, toHex } from "@qorechain/qoreseal";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { buildRegisterPqcKeyMsg, fetchPqcStatus, signProofOfPossession } from "@qorechain/sdk";
import { readAccounts, relayAccount, sealAccount } from "./lib-accounts.js";
import { balanceUqor, broadcastUnified, getJson, NET } from "./lib-chain.js";

type SealAcc = ReturnType<typeof sealAccount>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sendSeal(acc: SealAcc, msgs: { typeUrl: string; value: Uint8Array }[], mode: "hybrid" | "classicalOnly") {
  const info = (await getJson(`/cosmos/auth/v1beta1/account_info/${acc.address}`))?.info;
  if (!info) throw new Error(`${acc.address} does not exist on chain yet`);
  const bodyBytes = TxBody.encode(TxBody.fromPartial({ messages: msgs })).finish();
  const sign = (gas: bigint) =>
    signHybrid({
      chainId: NET.chainId,
      accountNumber: BigInt(info.account_number),
      bodyBytes,
      authInfoBytes: makeAuthInfoBytes(
        [{ pubkey: encodePubkey(encodeSecp256k1Pubkey(acc.classical.publicKey)), sequence: BigInt(info.sequence ?? "0") }],
        [{ denom: "uqor", amount: ((gas + 9n) / 10n).toString() }],
        Number(gas), undefined, undefined, 1,
      ),
      classicalKey: acc.classical,
      pqKey: acc.pq,
      mode,
    }).txBytes;
  const sim = await simulateTx({ rest: NET.rest, txBytes: sign(600_000n) });
  const res = mode === "hybrid"
    ? await submitWithSignBytesFallback({ rest: NET.rest, chainId: NET.chainId, sign: () => sign(sim.suggestedGasLimit) })
    : await broadcastTx({ rest: NET.rest, txBytes: sign(sim.suggestedGasLimit) });
  if (res.code !== 0) throw new Error(`refused: ${describeKemRegistryError(res.codespace, res.code) ?? res.log}`);
  for (let i = 0; i < 40; i++) {
    const tx = await getJson(`/cosmos/tx/v1beta1/txs/${res.txhash}`);
    if (tx) {
      if (tx.tx_response.code !== 0) throw new Error(`failed in block: ${tx.tx_response.raw_log}`);
      return res.txhash as string;
    }
    await sleep(1500);
  }
  throw new Error(`${res.txhash} was not committed`);
}

const { mnemonics } = readAccounts();
const relay = await relayAccount(mnemonics.relay);
const log: Record<string, string> = {};

const rs = await fetchPqcStatus({ rest: NET.rest, address: relay.cosmos });
if (!rs.registered) {
  const pop = signProofOfPossession({ chainId: NET.chainId, account: relay.cosmos, keypair: relay.pqc });
  log.relayPqKey = await broadcastUnified(relay, "classical", [buildRegisterPqcKeyMsg(relay.cosmos, { pqcKeypair: relay.pqc, proofOfPossession: pop })]);
  console.log(`relay ML-DSA-87 key: ${log.relayPqKey}`);
  await sleep(8000);
}

for (const role of ["utility", "auditor"] as const) {
  const acc = sealAccount(mnemonics[role]);
  if ((await balanceUqor(acc.address)) < 1_000_000n) {
    const msg = { typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: MsgSend.fromPartial({ fromAddress: relay.cosmos, toAddress: acc.address, amount: [{ denom: "uqor", amount: "2000000" }] }) };
    log[`${role}Fund`] = await broadcastUnified(relay, "hybrid", [msg]);
    console.log(`funded ${role} 2 QOR: ${log[`${role}Fund`]}`);
    await sleep(8000);
  }
  const pq = await fetchPqKeyStatus({ rest: NET.rest, address: acc.address });
  if (!pq.registered) {
    const msg = buildRegisterPqKeyMessage({ chainId: NET.chainId, account: acc.address, pqKey: acc.pq, classicalPublicKey: acc.classical.publicKey });
    log[`${role}PqKey`] = await sendSeal(acc, [msg], "classicalOnly");
    console.log(`${role} ML-DSA-87 key: ${log[`${role}PqKey`]}`);
  }
  const keys = acc.sealKeys(0);
  const kem = await fetchKemKey({ rest: NET.rest, address: acc.address });
  if (!(kem.registered && kem.publicKey && toHex(kem.publicKey) === toHex(keys.mlkemPublicKey))) {
    log[`${role}KemKey`] = await sendSeal(acc, [buildRegisterKemKeyMessage({ sender: acc.address, mlkemPublicKey: keys.mlkemPublicKey })], "hybrid");
    console.log(`${role} ML-KEM-1024 key: ${log[`${role}KemKey`]}`);
  }
  const card = signRecipientCard({ chainId: NET.chainId, address: acc.address, keys, classicalKey: acc.classical, pqKey: acc.pq });
  mkdirSync("public/cards", { recursive: true });
  writeFileSync(`public/cards/${role}.json`, JSON.stringify(card, null, 2) + "\n");
  console.log(`${role} card written to public/cards/${role}.json`);
}
mkdirSync("evidence", { recursive: true });
if (Object.keys(log).length) writeFileSync(`evidence/register-${Date.now()}.json`, JSON.stringify(log, null, 2) + "\n");
