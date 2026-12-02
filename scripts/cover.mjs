// The cover image (1920x1080): name, tagline and two real screenshots of the live site.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
const b64 = (p) => readFileSync(p).toString("base64");
const fam = b64("node_modules/@fontsource/familjen-grotesk/files/familjen-grotesk-latin-700-normal.woff2");
const atk = b64("node_modules/@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff2");
const open = b64("video/assets/hero-open.png");
const shut = b64("video/assets/hero-drawn.png");
const html = `<!doctype html><html><head><style>
@font-face{font-family:F;font-weight:700;src:url(data:font/woff2;base64,${fam})}
@font-face{font-family:A;src:url(data:font/woff2;base64,${atk})}
*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;background:#eef1ec;color:#1c2b2a;font-family:A;position:relative;overflow:hidden}
.l{position:absolute;left:110px;top:150px;width:760px}
.mark{width:110px;height:110px}
h1{font:700 190px/0.9 F;letter-spacing:-0.04em;margin:30px 0 34px}
p{font-size:50px;line-height:1.22}
.sub{font-size:30px;color:#55625f;margin-top:40px;line-height:1.4}
.w{position:absolute;right:-40px;width:1060px;border-radius:18px;overflow:hidden;box-shadow:0 30px 70px rgba(28,43,42,.25);border:2px solid #1c2b2a}
.w img{display:block;width:2642px;margin-left:-1295px;margin-top:-405px}
.a{top:90px;height:430px}.b{top:560px;height:430px}
</style></head><body>
<div class="l"><svg class="mark" viewBox="0 0 32 32"><rect x="3" y="4" width="26" height="3" rx="1.5" fill="#1c2b2a"/><path d="M5 8h10c-2 7-2 14 0 20H5z" fill="#7a1f3d"/><path d="M27 8H17c2 7 2 14 0 20h10z" fill="#7a1f3d"/><rect x="14.5" y="20" width="3" height="8" fill="#d99a12"/></svg>
<h1>Tirai</h1><p>Smart meter readings sealed in your browser so only your utility can open them.</p>
<p class="sub">ML-KEM-1024 + ML-DSA-87 on QoreChain · Encrypted Apps · tirai.sasateguh.com</p></div>
<div class="w a"><img src="data:image/png;base64,${open}"></div>
<div class="w b"><img src="data:image/png;base64,${shut}"></div>
</body></html>`;
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 1920, height: 1080 } });
await pg.setContent(html);
await pg.waitForTimeout(500);
await pg.screenshot({ path: "docs/images/tirai-cover.png" });
await br.close();
console.log("docs/images/tirai-cover.png");
