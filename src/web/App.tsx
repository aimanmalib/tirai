import { useEffect, useMemo, useState, type ReactNode } from "react";
import { keccak256 } from "viem";
import { pqSign } from "@qorechain/qoresign";
import { mldsa87 } from "@qorechain/pqc";
import { envelopeFromText, envelopeToText, generateSealKeys, open, parseEnvelope, sealKeysFromSeed } from "@qorechain/qoreseal";
import { sealToAddresses } from "@qorechain/qoreseal/network";
import {
  CHAIN_ID, PURPOSE_AUDIT, PURPOSE_READING, dayLabel, dayOf, decodeReadings, encodeReadings, fromHexStr, grantMessage,
  readingMessage, revokeMessage, simulateDay, toHexStr, type DayReadings,
} from "../shared/tirai.js";
import { api, getJson, ledgerRead, loadConfig, shortHex, type PublicConfig } from "./chain.js";
import { create, forget, load, save, type Home } from "./home.js";
import { useI18n } from "./i18n.js";
import { DayChart } from "./parts/DayChart.js";

interface ReadingRec { meterId: string; meterKey: string; day: number; envelope: string; envelopeHash: string; sig: string; tx: string }
interface GrantRec { grantId: number; fromDay: number; toDay: number; expiresAt: number; envelope: string; envelopeHash: string; tx: string; revokedTx?: string }
interface MeterView { readings: ReadingRec[]; grants: GrantRec[]; consentNonce: string }
interface Opened { day: DayReadings; hashOk: boolean; sigOk: boolean }

const SAMPLE_ID = `0x${"7a".repeat(32)}` as const;
const errText = (e: unknown) => (e as { code?: string }).code ?? (e as Error).message;

export function App() {
  const { t, lang, setLang, list } = useI18n();
  const [cfg, setCfg] = useState<PublicConfig>();
  const [home, setHome] = useState<Home | undefined>(() => load());
  const [view, setView] = useState<MeterView>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [heroDrawn, setHeroDrawn] = useState(false);
  const [opened, setOpened] = useState<Opened>();
  const [tamper, setTamper] = useState<string>();
  const [spy, setSpy] = useState<string>();
  const [audit, setAudit] = useState<{ grantId: number; live: boolean; day?: DayReadings }>();
  const [lie, setLie] = useState<string>();
  const [quantum, setQuantum] = useState<string>();
  const [sizes, setSizes] = useState<{ plain: number; sealed: number }>();
  const today = dayOf(Date.now() / 1000);
  const sample = useMemo(() => simulateDay(SAMPLE_ID, today - 1), [today]);

  useEffect(() => { loadConfig().then(setCfg).catch(() => setError("config")); }, []);
  const refresh = async (h = home) => { if (h?.saved.enrolTx) setView(await getJson<MeterView>(`/api/meter/${h.meterId}`)); };
  useEffect(() => { void refresh(); }, [home?.meterId]);

  const run = (name: string, job: () => Promise<void>) => async () => {
    setBusy(name);
    setError(undefined);
    try { await job(); } catch (e) { setError(errText(e)); } finally { setBusy(undefined); }
  };

  const install = run("install", async () => {
    const h = create();
    const r = await api<{ tx: string }>("/api/enrol", { meterKey: toHexStr(h.meter.publicKey), householdKeyHash: keccak256(h.household.publicKey) });
    h.saved.enrolTx = r.tx;
    save(h.saved);
    setHome(h);
    setOpened(undefined); setTamper(undefined); setSpy(undefined); setAudit(undefined);
    await refresh(h);
  });

  const reset = () => { forget(); setHome(undefined); setView(undefined); setOpened(undefined); setTamper(undefined); setSpy(undefined); setAudit(undefined); setSizes(undefined); };

  const sealDay = (day: number) => run(`seal-${day}`, async () => {
    if (!home || !cfg) return;
    const readings = simulateDay(home.meterId, day);
    const plaintext = encodeReadings(readings);
    const card = await getJson("/cards/utility.json");
    const envelope = await sealToAddresses({ rest: cfg.rest, chainId: CHAIN_ID, purpose: PURPOSE_READING, recipients: [{ address: cfg.utility, card: card as never }], plaintext });
    const sig = pqSign(home.meter.secretKey, fromHexStr(readingMessage(cfg.evmChainId, cfg.ledger, home.meterId, day, keccak256(envelope))));
    setBusy("commit");
    await api("/api/commit", { meterKey: toHexStr(home.meter.publicKey), day, envelope: envelopeToText(envelope), sig: toHexStr(sig) });
    setSizes({ plain: plaintext.length, sealed: envelope.length });
    setOpened(undefined); setTamper(undefined); setSpy(undefined);
    await refresh();
  });

  const makeRelayLie = run("lie", async () => {
    if (!cfg) return;
    const forged = await getJson("/api/demo/lying-card");
    try {
      await sealToAddresses({ rest: cfg.rest, chainId: CHAIN_ID, purpose: PURPOSE_READING, recipients: [{ address: cfg.utility, card: forged as never }], plaintext: new Uint8Array([1]) });
      setLie("ACCEPTED");
    } catch (e) { setLie(errText(e)); }
  });

  const latest = view?.readings[0];

  const openAsUtility = run("open", async () => {
    if (!latest || !cfg) return;
    const k = await getJson<{ seed: string }>("/demo-keys/utility.json");
    const envelope = envelopeFromText(latest.envelope);
    const day = decodeReadings(open({ chainId: CHAIN_ID, purpose: PURPOSE_READING, envelope, keys: sealKeysFromSeed(fromHexStr(k.seed)) }));
    const onChain = await ledgerRead<string>("readings", [latest.meterId, BigInt(latest.day)]);
    const hash = keccak256(envelope);
    // Checked with @qorechain/pqc, a second ML-DSA-87 implementation from the one (QoreSign) that signed it.
    const sigOk = mldsa87.verify(fromHexStr(latest.meterKey), fromHexStr(readingMessage(cfg.evmChainId, cfg.ledger, latest.meterId as `0x${string}`, latest.day, hash)), fromHexStr(latest.sig));
    setOpened({ day, hashOk: onChain.toLowerCase() === hash.toLowerCase(), sigOk });
  });

  const tryTamper = run("tamper", async () => {
    if (!latest) return;
    const k = await getJson<{ seed: string }>("/demo-keys/utility.json");
    const env = envelopeFromText(latest.envelope);
    env[env.length - 20]! ^= 1;
    try {
      open({ chainId: CHAIN_ID, purpose: PURPOSE_READING, envelope: env, keys: sealKeysFromSeed(fromHexStr(k.seed)) });
      setTamper("OPENED");
    } catch (e) { setTamper(errText(e)); }
  });

  const trySpy = run("spy", async () => {
    if (!latest) return;
    try {
      open({ chainId: CHAIN_ID, purpose: PURPOSE_READING, envelope: envelopeFromText(latest.envelope), keys: generateSealKeys() });
      setSpy("OPENED");
    } catch (e) { setSpy(errText(e)); }
  });

  // A quantum attacker who broke X25519: the utility's real X25519 secret, any ML-KEM-1024 secret but the utility's.
  const tryQuantum = run("quantum", async () => {
    if (!latest) return;
    const k = await getJson<{ seed: string }>("/demo-keys/utility.json");
    const real = sealKeysFromSeed(fromHexStr(k.seed));
    const xOnly = { ...real, mlkemSecretKey: generateSealKeys().mlkemSecretKey };
    try {
      open({ chainId: CHAIN_ID, purpose: PURPOSE_READING, envelope: envelopeFromText(latest.envelope), keys: xOnly });
      setQuantum("OPENED");
    } catch (e) { setQuantum(errText(e)); }
  });

  const grant = run("grant", async () => {
    if (!home || !cfg || !latest) return;
    const day = latest.day;
    const card = await getJson("/cards/auditor.json");
    const env = await sealToAddresses({ rest: cfg.rest, chainId: CHAIN_ID, purpose: PURPOSE_AUDIT, recipients: [{ address: cfg.auditor, card: card as never }], plaintext: encodeReadings(simulateDay(home.meterId, day)) });
    const fresh = await getJson<MeterView>(`/api/meter/${home.meterId}`);
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    const msg = grantMessage(cfg.evmChainId, cfg.ledger, home.meterId, cfg.auditorEvm, day, day, expiresAt, keccak256(env), BigInt(fresh.consentNonce));
    await api("/api/grant", { householdKey: toHexStr(home.household.publicKey), meterId: home.meterId, fromDay: day, toDay: day, expiresAt, envelope: envelopeToText(env), sig: toHexStr(pqSign(home.household.secretKey, fromHexStr(msg))) });
    setAudit(undefined);
    await refresh();
  });

  const liveGrant = view?.grants.find((g) => !g.revokedTx);
  const lastGrant = view?.grants[0];

  const openAsAuditor = run("audit", async () => {
    if (!lastGrant) return;
    const live = await ledgerRead<boolean>("grantLive", [BigInt(lastGrant.grantId)]);
    if (!live) return setAudit({ grantId: lastGrant.grantId, live });
    const k = await getJson<{ seed: string }>("/demo-keys/auditor.json");
    const day = decodeReadings(open({ chainId: CHAIN_ID, purpose: PURPOSE_AUDIT, envelope: envelopeFromText(lastGrant.envelope), keys: sealKeysFromSeed(fromHexStr(k.seed)) }));
    setAudit({ grantId: lastGrant.grantId, live, day });
  });

  const revoke = run("revoke", async () => {
    if (!home || !cfg || !liveGrant) return;
    const fresh = await getJson<MeterView>(`/api/meter/${home.meterId}`);
    const msg = revokeMessage(cfg.evmChainId, cfg.ledger, BigInt(liveGrant.grantId), BigInt(fresh.consentNonce));
    await api("/api/revoke", { householdKey: toHexStr(home.household.publicKey), grantId: liveGrant.grantId, sig: toHexStr(pqSign(home.household.secretKey, fromHexStr(msg))) });
    setAudit(undefined);
    await refresh();
  });

  const tx = (hash?: string) => hash && cfg ? (
    <a className="tx" href={`/go/tx/${hash}`} target="_blank" rel="noreferrer" title={t("common.explorerHint")}>{t("common.tx")} {shortHex(hash)}</a>
  ) : null;
  const enrolled = !!home?.saved.enrolTx;
  const sealedDays = new Set(view?.readings.map((r) => r.day));
  const kwh = (d: DayReadings) => (d.wh.reduce((a, b) => a + b, 0) / 1000).toFixed(1);

  return (
    <>
      <header className="top">
        <a className="brand" href="/" aria-label="Tirai">
          <svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="3" width="28" height="3" rx="1.5" /><path d="M4 7h11c-2 8-2 15 0 22H4z" /><path d="M28 7H17c2 8 2 15 0 22h11z" /></svg>
          Tirai
        </a>
        <nav>
          <a href="#try">{t("nav.try")}</a>
          <a href="#how">{t("nav.how")}</a>
          <a href="#limits">{t("nav.limits")}</a>
          <button type="button" className="lang" onClick={() => setLang(lang === "en" ? "ms" : "en")}>{t("lang.switch")}</button>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-text">
            <h1>{t("hero.title")}</h1>
            <p className="lede">{t("hero.lede")}</p>
            <p className="note">{t("hero.note")}</p>
          </div>
          <div className="hero-chart">
            <DayChart day={sample} drawn={heroDrawn} label={heroDrawn ? t("hero.drawn") : t("hero.open")} awayLabel={t("hero.away")} asleepLabel={t("hero.asleep")} />
            <button type="button" className="btn btn-curtain" aria-pressed={heroDrawn} onClick={() => setHeroDrawn(!heroDrawn)}>
              {heroDrawn ? t("hero.toggleOpen") : t("hero.toggleSeal")}
            </button>
          </div>
        </section>

        <section id="try" className="steps">
          <h2>{t("steps.title")}</h2>
          <p className="section-lede">{t("steps.lede")}</p>
          <p className="small muted">{t("common.explorerHint")}</p>
          {cfg?.relayStatus?.paused && <p className="error" role="status">{t("relay.paused")}</p>}
          {error && <p className="error" role="alert">{error === "relay-paused" ? t("relay.paused") : error === "daily-cap" ? t("relay.dailyCap") : t("common.error", { error })}</p>}
          <ol>
            <Step n={1} title={t("step1.title")} body={t("step1.body")} done={enrolled}>
              {enrolled ? (
                <div className="row">
                  <span className="ok">{t("step1.done")}</span>
                  <code title={home!.meterId}>{shortHex(home!.meterId)}</code>
                  {tx(home!.saved.enrolTx)}
                  <button type="button" className="btn-link" onClick={reset}>{t("step1.reset")}</button>
                </div>
              ) : (
                <button type="button" className="btn" disabled={!cfg || !!busy} onClick={install}>{busy === "install" ? t("common.waiting") : t("step1.button")}</button>
              )}
            </Step>

            <Step n={2} title={t("step2.title")} body={t("step2.body")} done={!!latest} locked={!enrolled}>
              <div className="row">
                {[today - 1, today].map((d) => (
                  <button key={d} type="button" className="btn" disabled={!enrolled || !!busy || sealedDays.has(d) || (d === today - 1 && sealedDays.has(today))} onClick={sealDay(d)}>
                    {busy === `seal-${d}` ? t("step2.sealing") : busy === "commit" ? t("step2.committing") : `${d === today ? t("step2.today") : t("step2.yesterday")} (${dayLabel(d)})`}
                  </button>
                ))}
              </div>
              {sizes && <p className="small">{t("step2.sizes", sizes)}</p>}
              <div className="lie">
                <p className="small">{t("lie.body")}</p>
                <button type="button" className="btn btn-quiet" disabled={!cfg || !!busy} onClick={makeRelayLie}>{busy === "lie" ? t("common.waiting") : t("lie.button")}</button>
                {lie && <p className={lie === "ACCEPTED" ? "error" : "refused"}>{lie === "ACCEPTED" ? t("lie.accepted") : t("lie.refused", { reason: lie })}</p>}
              </div>
              {view?.readings.map((r) => (
                <div key={r.tx} className="row small"><span>{t("common.day")} {dayLabel(r.day)}</span><code>{shortHex(r.envelopeHash)}</code>{tx(r.tx)}</div>
              ))}
              {latest && <DayChart compact day={simulateDay(home!.meterId, latest.day)} drawn label={t("hero.sealedLabel")} />}
            </Step>

            <Step n={3} title={t("step3.title")} body={t("step3.body")} done={!!opened} locked={!latest}>
              <div className="row">
                <button type="button" className="btn" disabled={!latest || !!busy} onClick={openAsUtility}>{busy === "open" ? t("common.waiting") : t("step3.button")}</button>
                <button type="button" className="btn btn-quiet" disabled={!latest || !!busy} onClick={tryTamper}>{t("step3.tamper")}</button>
              </div>
              <p className="small muted">{t("step3.keyNote")}</p>
              {tamper && <p className="refused">{t("step3.tampered", { code: tamper })}</p>}
              {opened && (
                <>
                  <ul className="checks">
                    <li className={opened.hashOk ? "pass" : "fail"}>{opened.hashOk ? t("step3.hashOk") : t("step3.hashBad")}</li>
                    <li className={opened.sigOk ? "pass" : "fail"}>{opened.sigOk ? t("step3.sigOk") : t("step3.sigBad")}</li>
                  </ul>
                  <DayChart compact day={opened.day} drawn={false} label={`${dayLabel(opened.day.day)} · ${t("common.kwh", { kwh: kwh(opened.day) })}`} awayLabel={t("hero.away")} asleepLabel={t("hero.asleep")} />
                </>
              )}
            </Step>

            <Step n={4} title={t("step4.title")} body={t("step4.body")} done={!!spy} locked={!latest}>
              {latest && (
                <dl className="spy">
                  <dt>{t("step4.ledger")}</dt>
                  <dd><code>readings({shortHex(latest.meterId)}, {latest.day}) = {shortHex(latest.envelopeHash, 10)}</code></dd>
                  <dt>{t("step4.envelope")}</dt>
                  <dd><code className="cipher">{latest.envelope.slice(0, 220)}…</code>
                    <span className="small muted"> {summary(latest.envelope)}</span></dd>
                </dl>
              )}
              <button type="button" className="btn" disabled={!latest || !!busy} onClick={trySpy}>{t("step4.button")}</button>
              {spy && <p className="refused">{t("step4.refused", { code: spy })}</p>}
              <div className="lie">
                <p className="small">{t("quantum.body")}</p>
                <button type="button" className="btn btn-quiet" disabled={!latest || !!busy} onClick={tryQuantum}>{t("quantum.button")}</button>
                {quantum && <p className={quantum === "OPENED" ? "error" : "refused"}>{quantum === "OPENED" ? "OPENED" : t("quantum.refused", { code: quantum })}</p>}
              </div>
            </Step>

            <Step n={5} title={t("step5.title")} body={t("step5.body")} done={!!audit?.day} locked={!latest}>
              <p className="small muted">{t("step5.beforeGrant")} {t("step5.keyNote")}</p>
              <div className="row">
                {!liveGrant || liveGrant.expiresAt * 1000 < Date.now() ? (
                  <button type="button" className="btn" disabled={!latest || !!busy} onClick={grant}>{busy === "grant" ? t("common.waiting") : t("step5.grant")}</button>
                ) : (
                  <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={revoke}>{busy === "revoke" ? t("common.waiting") : t("step5.revoke")}</button>
                )}
                <button type="button" className="btn" disabled={!lastGrant || !!busy} onClick={openAsAuditor}>{busy === "audit" ? t("common.waiting") : t("step5.open")}</button>
              </div>
              {view?.grants.map((g) => (
                <div key={g.tx} className="row small">
                  <span>#{g.grantId} {dayLabel(g.fromDay)}</span>
                  {!g.revokedTx && <span>{t("step5.live", { time: new Date(g.expiresAt * 1000).toISOString().slice(11, 16) })}</span>}
                  {tx(g.tx)} {g.revokedTx && <>{t("step5.revoke")}: {tx(g.revokedTx)}</>}
                </div>
              ))}
              {audit && !audit.live && <p className="refused">{t("step5.ended")}</p>}
              {audit?.day && <DayChart compact day={audit.day} drawn={false} label={`${dayLabel(audit.day.day)} · ${t("common.kwh", { kwh: kwh(audit.day) })}`} awayLabel={t("hero.away")} asleepLabel={t("hero.asleep")} />}
            </Step>
          </ol>
        </section>

        <section id="how" className="how">
          <h2>{t("how.title")}</h2>
          <div className="how-grid">
            {["keys", "seal", "ledger", "consent"].map((k) => (
              <div key={k}><h3>{t(`how.${k}.title`)}</h3><p>{t(`how.${k}.body`)}</p></div>
            ))}
          </div>
        </section>

        <section id="limits" className="limits">
          <h2>{t("limits.title")}</h2>
          <ul>{list("limits.items").map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      </main>

      <footer>
        <p>{t("footer.built")}</p>
        <p>
          <a href="/video/tirai.mp4">{t("footer.video")}</a> · <a href="https://github.com/aimanmalib/tirai">{t("nav.code")}</a>
          {cfg && <> · <a href={`${cfg.explorerAddress ?? "https://explore.qore.network/address/"}${cfg.ledger}${cfg.explorerQuery ?? "?network=testnet"}`}>{t("footer.ledger")}: <code>{shortHex(cfg.ledger)}</code></a></>}
        </p>
        <p><a href="https://github.com/aimanmalib/tirai#hostile-calls-against-the-live-contract">{t("footer.hostile")}</a></p>
      </footer>
    </>
  );
}

function summary(text: string): string {
  try {
    const p = parseEnvelope(envelopeFromText(text)) as unknown as { recipients?: unknown[]; entries?: unknown[] };
    const n = (p.recipients ?? p.entries ?? []).length;
    return `${envelopeFromText(text).length} B · ${n} ML-KEM-1024 recipient${n === 1 ? "" : "s"}`;
  } catch {
    return "";
  }
}

function Step(p: { n: number; title: string; body: string; done?: boolean; locked?: boolean; children: ReactNode }) {
  return (
    <li className={`step${p.done ? " is-done" : ""}${p.locked ? " is-locked" : ""}`}>
      <div className="step-n" aria-hidden="true">{p.n}</div>
      <div className="step-body">
        <h3>{p.title}</h3>
        <p>{p.body}</p>
        {p.children}
      </div>
    </li>
  );
}
