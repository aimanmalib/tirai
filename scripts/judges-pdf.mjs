// docs/tirai-judges.pdf: a two-page judge pack built from facts already in the README (links, steps, addresses, tests).
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
const b64 = (p) => readFileSync(p).toString("base64");
const fam = b64("node_modules/@fontsource/familjen-grotesk/files/familjen-grotesk-latin-700-normal.woff2");
const atk = b64("node_modules/@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff2");
const shot = b64("docs/images/relay-lie-mobile.png");
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const chain = JSON.parse(readFileSync("config/chain.json", "utf8"));
const tx = (h, label) => `<a href="${chain.explorerTx}${h}${chain.explorerQuery}"><code>${label}</code></a>`;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:F;font-weight:700;src:url(data:font/woff2;base64,${fam})}
@font-face{font-family:A;src:url(data:font/woff2;base64,${atk})}
@page{size:A4;margin:16mm}
body{font:10.5pt/1.45 A;color:#1c2b2a}
h1{font:700 30pt/1 F;margin:0 0 4mm;letter-spacing:-.02em} h2{font:700 13pt/1.2 F;margin:6mm 0 2mm;color:#7a1f3d}
p,li{margin:0 0 1.6mm} ol,ul{padding-left:5mm;margin:0} code{font-size:8.5pt;word-break:break-all}
table{border-collapse:collapse;width:100%;font-size:8.5pt} td{border-top:1px solid #c4cdc3;padding:1.2mm 1.5mm;vertical-align:top}
.lede{font-size:12pt} .row{display:flex;gap:6mm;align-items:flex-start} .row img{width:42mm;border:1px solid #1c2b2a;border-radius:3mm}
a{color:#7a1f3d}
</style></head><body>
<h1>Tirai</h1>
<p class="lede">Smart meter readings sealed in your browser so only your utility can open them. Build Before Q-Day, Encrypted Apps track. Version ${version}.</p>
<p>Live demo, no wallet: <a href="https://tirai.sasateguh.com">tirai.sasateguh.com</a> · Demo video (89 s): <a href="https://tirai.sasateguh.com/video/tirai.mp4">tirai.sasateguh.com/video/tirai.mp4</a> · Code: <a href="https://github.com/aimanmalib/tirai">github.com/aimanmalib/tirai</a></p>
<h2>Judges in 2 minutes</h2>
<ol><li>Open the site. Press <b>Install the meter</b>, then <b>Seal yesterday</b>: two real testnet transactions, about 10 seconds each.</li>
<li>Press <b>Open with the utility key</b>: the day opens in your browser, its hash matches the ledger and the meter's ML-DSA-87 signature verifies.</li>
<li>Press <b>Make the relay lie</b>: the browser refuses to seal to a tampered recipient card (CARD_INVALID). Under step 4, <b>Break X25519</b> shows the envelope stays closed with the utility's X25519 key alone.</li></ol>
<h2>Track requirements</h2>
<table>
<tr><td><b>ML-KEM-1024 encryption</b></td><td>Every day of readings and every audit copy is a QoreSeal envelope: ML-KEM-1024 + X25519, sealed in the browser.</td></tr>
<tr><td><b>Registered recipient keys</b></td><td>Utility and auditor registered ML-KEM-1024 keys with MsgRegisterKEMKey; the browser reads them from the chain before sealing.</td></tr>
<tr><td><b>ML-DSA key binding</b></td><td>Recipient cards signed with both secp256k1 and ML-DSA-87 keys, checked against the chain. TiraiLedger binds meter and household keys with the utility's ML-DSA-87 signature (pqcKeyStatus + pqcVerify).</td></tr>
<tr><td><b>Client-side encryption and decryption</b></td><td>Sealing, opening, signing and verifying run in the visitor's browser. The relay only sees public keys, signatures and envelopes.</td></tr>
</table>
<h2>On chain (qorechain-diana)</h2>
<table>
<tr><td>TiraiLedger</td><td><a href="${chain.explorerAddress}${chain.ledger.address}${chain.explorerQuery}"><code>${chain.ledger.address}</code></a> (qor17zl463dywnd44jqwannulv25uhfymy9exus4jx)</td></tr>
<tr><td>Relay</td><td><code>qor178y7v6tm4fltndzm60ld0c88w99xgszl7s2y5f</code></td></tr>
<tr><td>Utility</td><td><code>qor1zde7r3vz8ml578j63grvg0henwgp7ulkat7l54</code>, ML-KEM-1024 key tx ${tx("F7955EF065E8DEE816620AEB807E03490456D9E608E73B24115CFAFE358A0B92", "F7955EF0…0B92")}</td></tr>
<tr><td>Auditor</td><td><code>qor1q6u6znuz48yr8ltp4p7v9f3j2zwh2m7hrpu4cf</code>, ML-KEM-1024 key tx ${tx("ADA11398859FC3FF4F6E6A94688907CC7520F15053C9A7EB4BF9B07ADEF4281E", "ADA11398…281E")}</td></tr>
</table>
<p>Every link opens the QoreChain explorer on the testnet; the full list of transactions is in the README.</p>
<div class="row"><div>
<h2>Check it without trusting the site</h2>
<p><code>pnpm install --frozen-lockfile &amp;&amp; pnpm verify</code> needs no key: it checks both accounts' keys and cards on chain, then every sealed day and grant against the hashes and ML-DSA-87 signatures the chain holds.</p>
<h2>Tests</h2>
<p>34 Foundry tests (31 unit, 3 fuzz) and 4 invariants; 26 vitest tests; Playwright in Chromium and WebKit (iPhone 13), including the full demo path with real testnet transactions. CI runs gitleaks and the Sisir contract lint. <b>1,040 hostile calls against the live contract, 0 accepted</b> (forged, replayed, classical-only; simulated with eth_call, <code>pnpm hostile</code>); 60 more every hour in CI.</p>
<h2>Limits</h2>
<p>The demo publishes the utility's and auditor's decryption seeds so you can play them; their account keys are not published. Readings are simulated in the browser. Once an auditor has opened a day, the chain cannot take that back. Testnet only.</p>
<p>Solo builder in Malaysia, built with AI coding agents (AI_USAGE.md in the repo).</p>
</div><img src="data:image/png;base64,${shot}" alt=""></div>
</body></html>`;
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent(html);
await p.pdf({ path: "docs/tirai-judges.pdf", format: "A4", printBackground: true });
await b.close();
console.log("docs/tirai-judges.pdf");
