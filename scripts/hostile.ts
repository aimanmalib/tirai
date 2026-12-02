// Hostile campaign against the LIVE TiraiLedger on qorechain-diana. No key is needed: every attempt is an eth_call
// (a simulation of the transaction against the current chain state), built from real calldata the ledger has accepted
// and then forged, replayed or tampered with. Each attempt must be refused with the error the threat model expects.
// A positive control re-runs real transactions at the block before they landed: they must be ACCEPTED, which shows the
// simulation executes the ML-DSA-87 precompile rather than failing for an unrelated reason.
//
//   pnpm hostile                 full campaign (HOSTILE_N attempts, default 1040), writes evidence/adversarial-<date>.json
//   HOSTILE_N=60 pnpm hostile -- --ci   a small batch, no file; exit 1 if any attempt is accepted or refused for the wrong reason
import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { createPublicClient, http, encodeFunctionData, decodeErrorResult, decodeFunctionData, keccak256, type Hex } from "viem";
import abi from "../src/shared/ledger-abi.json" with { type: "json" };
import chainCfg from "../config/chain.json" with { type: "json" };

const RPC = process.env.QORE_EVM_RPC ?? chainCfg.evmRpc;
const L = chainCfg.ledger.address as Hex;
const N = Number(process.env.HOSTILE_N ?? 1040);
const CI = process.argv.includes("--ci");
const pub = createPublicClient({ transport: http(RPC, { retryCount: 3 }) });

const rnd = (n: number): Hex => `0x${Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString("hex")}`;
const flip = (h: Hex, seed: number): Hex => {
  const b = Buffer.from(h.slice(2), "hex");
  const i = seed % b.length;
  b[i] = b[i]! ^ (1 << (seed % 8));
  return `0x${b.toString("hex")}`;
};
const strangers = Array.from({ length: 8 }, () => rnd(20)); // addresses with no ML-DSA key on chain

type Attempt = { cls: string; why: string; data: Hex; expect: string[]; block?: bigint };
type Result = { cls: string; outcome: "refused" | "accepted" | "wrong-reason" | "rpc-error"; reason: string };

async function call(data: Hex, block?: bigint): Promise<{ ok: boolean; reason: string }> {
  const tag = block === undefined ? "latest" : `0x${block.toString(16)}`;
  const from = strangers[Math.floor(Math.random() * strangers.length)];
  try {
    await pub.request({ method: "eth_call", params: [{ from, to: L, data, gas: "0x2dc6c0" }, tag] } as never);
    return { ok: true, reason: "accepted" };
  } catch (e: any) {
    const raw = e?.cause?.data ?? e?.data;
    if (typeof raw === "string" && raw.startsWith("0x") && raw.length >= 10) {
      try { return { ok: false, reason: decodeErrorResult({ abi, data: raw as Hex }).errorName }; } catch { return { ok: false, reason: `undecoded:${raw.slice(0, 10)}` }; }
    }
    return { ok: false, reason: `rpc:${String(e?.shortMessage ?? e).slice(0, 80)}` };
  }
}

// ---- the real history: every write the ledger accepted, decoded
async function history() {
  const head = await pub.getBlockNumber();
  const txs: { hash: Hex; block: bigint }[] = [];
  const step = 2000n;
  for (let from = BigInt(chainCfg.ledger.deployBlock); from <= head; from += step) {
    const to = from + step - 1n > head ? head : from + step - 1n;
    const logs = await pub.getLogs({ address: L, fromBlock: from, toBlock: to });
    for (const l of logs) if (!txs.some((t) => t.hash === l.transactionHash)) txs.push({ hash: l.transactionHash!, block: l.blockNumber! });
  }
  const out: { fn: string; args: any[]; data: Hex; block: bigint }[] = [];
  for (let i = 0; i < txs.length; i += 8) {
    const got = await Promise.all(txs.slice(i, i + 8).map((t) => pub.getTransaction({ hash: t.hash })));
    for (const tx of got) {
      if (tx.to?.toLowerCase() !== L.toLowerCase()) continue;
      const d = decodeFunctionData({ abi, data: tx.input });
      out.push({ fn: d.functionName, args: [...(d.args ?? [])], data: tx.input, block: tx.blockNumber! });
    }
  }
  return { head, out };
}

function attempts(h: Awaited<ReturnType<typeof history>>["out"], today: bigint, now: bigint): Attempt[] {
  const enc = (functionName: string, args: unknown[]) => encodeFunctionData({ abi, functionName, args } as never);
  const enrols = h.filter((x) => x.fn === "enrol");
  const commits = h.filter((x) => x.fn === "commit");
  const grants = h.filter((x) => x.fn === "grant");
  const revokes = h.filter((x) => x.fn === "revoke");
  const pick = <T,>(a: T[], i: number) => a[i % a.length]!;
  const gens: ((i: number) => Attempt | undefined)[] = [
    // utility signature (enrol)
    (i) => { const e = pick(enrols, i); return { cls: "replay-enrol", why: "send a real enrolment again", data: e.data, expect: ["AlreadyEnrolled"] }; },
    (i) => { const e = pick(enrols, i); return { cls: "forged-utility-signature", why: "new meter key, real utility signature with one bit flipped", data: enc("enrol", [rnd(2592), e.args[1], flip(e.args[2], i)]), expect: ["BadSignature"] }; },
    (i) => { const e = pick(enrols, i); return { cls: "stolen-utility-signature", why: "real utility signature reused for a different meter and household", data: enc("enrol", [rnd(2592), rnd(32), e.args[2]]), expect: ["BadSignature"] }; },
    (i) => { const e = pick(enrols, i); return { cls: "classical-signature-only", why: "enrolment signed with a 65-byte secp256k1-style signature instead of ML-DSA-87", data: enc("enrol", [rnd(2592), e.args[1], rnd(65)]), expect: ["BadSignatureLength"] }; },
    (i) => { const e = pick(enrols, i); return { cls: "malformed-key", why: "meter key of the wrong length", data: enc("enrol", [rnd(1312 + (i % 7)), e.args[1], e.args[2]]), expect: ["BadKeyLength"] }; },
    // meter signature (commit)
    (i) => { const c = pick(commits, i); return { cls: "replay-commit", why: "send a real sealed day again", data: c.data, expect: ["DayNotAfterLast"] }; },
    (i) => { const c = pick(commits, i); return { cls: "cross-day-replay", why: "real meter signature moved to today", data: enc("commit", [c.args[0], today, c.args[2], c.args[3]]), expect: ["BadKeySignature", "DayNotAfterLast"] }; },
    (i) => { const c = pick(commits, i); return { cls: "tampered-envelope-hash", why: "real signature, envelope hash with one bit flipped, sent for today", data: enc("commit", [c.args[0], today, flip(c.args[2], i), c.args[3]]), expect: ["BadKeySignature", "DayNotAfterLast"] }; },
    (i) => { const c = pick(commits, i); return { cls: "forged-meter-signature", why: "real meter signature with one bit flipped, sent for today", data: enc("commit", [c.args[0], today, c.args[2], flip(c.args[3], i * 31 + 7)]), expect: ["BadKeySignature", "DayNotAfterLast"] }; },
    (i) => { const c = pick(commits, i); return { cls: "classical-signature-only", why: "a sealed day signed with a 65-byte classical signature", data: enc("commit", [c.args[0], today, c.args[2], rnd(65)]), expect: ["BadSignatureLength", "DayNotAfterLast"] }; },
    (i) => { const c = pick(commits, i); return { cls: "future-day", why: "seal a day that has not happened yet", data: enc("commit", [c.args[0], today + 1n + BigInt(i % 30), c.args[2], c.args[3]]), expect: ["DayInFuture"] }; },
    (i) => { const c = pick(commits, i); return { cls: "unknown-meter", why: "a meter the utility never enrolled", data: enc("commit", [rnd(2592), today, c.args[2], c.args[3]]), expect: ["UnknownMeter"] }; },
    (i) => { const c = pick(commits, i); return { cls: "empty-envelope", why: "commit a zero envelope hash", data: enc("commit", [c.args[0], today, `0x${"00".repeat(32)}`, c.args[3]]), expect: ["EmptyEnvelope"] }; },
    // household signature (grant)
    (i) => { const g = pick(grants, i); return { cls: "replay-grant", why: "send a real consent again", data: g.data, expect: ["BadExpiry", "BadKeySignature"] }; },
    (i) => { const g = pick(grants, i); const a = [...g.args]; a[5] = now + 1800n; a[7] = flip(a[7], i); return { cls: "forged-household-signature", why: "consent with a fresh expiry and the real household signature, one bit flipped", data: enc("grant", a), expect: ["BadKeySignature"] }; },
    (i) => { const g = pick(grants, i); const a = [...g.args]; a[0] = rnd(2592); a[5] = now + 1800n; return { cls: "not-the-household", why: "consent signed by a stranger's key", data: enc("grant", a), expect: ["NotHousehold"] }; },
    (i) => { const g = pick(grants, i); const a = [...g.args]; a[2] = strangers[i % strangers.length]; a[5] = now + 1800n; return { cls: "recipient-without-pq-key", why: "grant to an auditor address with no registered ML-DSA-87 key", data: enc("grant", a), expect: ["AuditorNotQuantumReady"] }; },
    (i) => { const g = pick(grants, i); const a = [...g.args]; a[5] = now + 1800n; a[7] = rnd(65); return { cls: "classical-signature-only", why: "consent to the real auditor signed with a 65-byte classical signature", data: enc("grant", a), expect: ["BadSignatureLength"] }; },
    (i) => { const g = pick(grants, i); const a = [...g.args]; a[4] = BigInt(a[4]) + 100000n; a[5] = now + 1800n; return { cls: "beyond-range", why: "consent for days the meter never sealed", data: enc("grant", a), expect: ["BadRange"] }; },
    (i) => { const g = pick(grants, i); const a = [...g.args]; a[5] = now + 86400n * 30n + 1n + BigInt(i); return { cls: "over-limit-expiry", why: "consent longer than the contract's maximum", data: enc("grant", a), expect: ["BadExpiry"] }; },
    (i) => { const g = pick(grants, i); const a = [...g.args]; a[1] = keccak256(rnd(2592)); return { cls: "unknown-meter", why: "consent for a meter that does not exist", data: enc("grant", a), expect: ["UnknownMeter"] }; },
    // household signature (revoke)
    (i) => revokes.length ? { cls: "replay-revoke", why: "withdraw an already withdrawn consent again", data: pick(revokes, i).data, expect: ["AlreadyRevoked"] } : undefined,
    (i) => { const r = revokes.length ? pick(revokes, i) : undefined; return r ? { cls: "not-the-household", why: "withdraw someone's consent with a stranger's key", data: enc("revoke", [rnd(2592), r.args[1], r.args[2]]), expect: ["NotHousehold"] } : undefined; },
    (i) => { const r = revokes.length ? pick(revokes, i) : undefined; return r ? { cls: "unknown-grant", why: "withdraw a consent that does not exist", data: enc("revoke", [r.args[0], 10n ** 9n + BigInt(i), r.args[2]]), expect: ["UnknownGrant"] } : undefined; },
  ];
  const out: Attempt[] = [];
  for (let i = 0; out.length < N; i++) {
    const a = gens[i % gens.length]!(Math.floor(i / gens.length));
    if (a) out.push(a);
    if (i > N * 4) break;
  }
  return out;
}

const started = new Date();
const { head, out: hist } = await history();
const blk = await pub.getBlock({ blockNumber: head });
const today = blk.timestamp / 86400n;
const list = attempts(hist, today, blk.timestamp);
const results: Result[] = [];
for (let i = 0; i < list.length; i += 10) {
  const batch = list.slice(i, i + 10);
  const got = await Promise.all(batch.map((a) => call(a.data, head)));
  got.forEach((g, j) => {
    const a = batch[j]!;
    const outcome = g.ok ? "accepted" : g.reason.startsWith("rpc:") ? "rpc-error" : a.expect.includes(g.reason) ? "refused" : "wrong-reason";
    results.push({ cls: a.cls, outcome, reason: g.reason });
  });
}
// positive control: real transactions replayed at the block before they were included must be accepted
const controls = hist.filter((x) => x.fn === "commit" || x.fn === "enrol").slice(-6);
const control = await Promise.all(controls.map(async (c) => ({ fn: c.fn, block: Number(c.block - 1n), ...(await call(c.data, c.block - 1n)) })));

const byClass: Record<string, { attempts: number; refused: number; accepted: number; wrongReason: number; rpcError: number; reasons: Record<string, number>; why: string }> = {};
for (const [k, r] of results.entries()) {
  const c = (byClass[r.cls] ??= { attempts: 0, refused: 0, accepted: 0, wrongReason: 0, rpcError: 0, reasons: {}, why: list[k]!.why });
  c.attempts++;
  c.reasons[r.reason] = (c.reasons[r.reason] ?? 0) + 1;
  if (r.outcome === "refused") c.refused++; else if (r.outcome === "accepted") c.accepted++; else if (r.outcome === "wrong-reason") c.wrongReason++; else c.rpcError++;
}
const total = (k: "refused" | "accepted" | "wrongReason" | "rpcError") => Object.values(byClass).reduce((s, c) => s + c[k], 0);
let sha = process.env.GITHUB_SHA ?? "";
try { sha ||= execSync("git rev-parse HEAD", { encoding: "utf8" }).trim(); } catch { /* not a checkout */ }
const report = {
  method: "eth_call: each attempt is simulated against the live contract's current state at the block below; nothing is broadcast and no key is used",
  network: chainCfg.chainId, evmChainId: chainCfg.evmChainId, contract: L, block: Number(head), blockTime: new Date(Number(blk.timestamp) * 1000).toISOString(),
  startedAt: started.toISOString(), finishedAt: new Date().toISOString(), commit: sha,
  realTransactionsUsedAsMaterial: hist.length,
  attempts: results.length, refused: total("refused"), accepted: total("accepted"), wrongReason: total("wrongReason"), rpcErrors: total("rpcError"),
  classes: byClass,
  positiveControl: { note: "real transactions re-simulated at the block before they landed: must be accepted", results: control, accepted: control.filter((c) => c.ok).length },
};
const failed = report.accepted > 0 || report.wrongReason > 0 || control.some((c) => !c.ok) || report.rpcErrors > results.length / 20;
if (!CI) {
  const file = `evidence/adversarial-${started.toISOString().slice(0, 10)}.json`;
  writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
  console.log(file);
}
for (const [k, c] of Object.entries(byClass)) console.log(`${k.padEnd(28)} ${String(c.attempts).padStart(4)} refused ${String(c.refused).padStart(4)} ${JSON.stringify(c.reasons)}`);
console.log(`${report.attempts} hostile calls at block ${report.block}: ${report.refused} refused as expected, ${report.accepted} accepted, ${report.wrongReason} wrong reason, ${report.rpcErrors} RPC errors; control ${report.positiveControl.accepted}/${control.length} accepted`);
process.exit(failed ? 1 : 0);
