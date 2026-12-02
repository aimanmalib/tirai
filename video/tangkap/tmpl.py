"""Writes video/index.tmpl from the capture log: one scene per narration line, each a real screenshot of the live site
with a slow zoom to the element the line talks about. Timings come from video/filem.json `suara`."""
import base64, json, pathlib

R = pathlib.Path(__file__).resolve().parents[2]
log = json.loads((R / "video/tangkap/log.json").read_text())["scenes"]
filem = json.loads((R / "video/filem.json").read_text())
mula = {s["id"]: s["mula"] for s in filem["suara"]}
T = filem["tempoh"]

def font(name, f):
    b = base64.b64encode((R / "node_modules/@fontsource" / name / "files" / f).read_bytes()).decode()
    return b
fam = font("familjen-grotesk", "familjen-grotesk-latin-700-normal.woff2")
atk = font("atkinson-hyperlegible", "atkinson-hyperlegible-latin-400-normal.woff2")

# (scene id, start, end, [(image, from, zoom target scene key, scale)])
order = ["hook", "idea", "install", "seal", "open", "spy", "audit", "close"]
bounds = {k: (0 if i == 0 else mula[k] - 0.3, (mula[order[i + 1]] - 0.3) if i + 1 < len(order) else T) for i, k in enumerate(order)}
shots = {
    "hook": [("hero-open", 0, 1.35)],
    "idea": [("hero-drawn", 0, 1.3)],
    "install": [("how", 0, 1.25), ("install", "install a meter", 1.45)],
    "seal": [("seal", 0, 1.4)],
    "open": [("open", 0, 1.5), ("tamper", "Change", 1.5)],
    "spy": [("spy", 0, 1.3)],
    "audit": [("audit", 0, 1.3), ("revoked", "withdraw", 1.6)],
}
def word_at(line, word):
    """Seconds into a narration line where `word` starts (ElevenLabs character timings)."""
    al = json.loads((R / f"video/work/suara/{line}.json").read_text())["al"]
    text = "".join(al["characters"])
    return al["character_start_times_seconds"][text.index(word)]

for k, imgs in shots.items():
    shots[k] = [(n, o if isinstance(o, (int, float)) else round(word_at(k, o) - 0.15, 2), sc) for n, o, sc in imgs]
scenes, js = [], []
for k in order[:-1]:
    a, b = bounds[k]
    imgs = shots[k]
    for i, (name, off, sc) in enumerate(imgs):
        s0 = a + (off if off == 0 else (mula[k] + off - a))
        s1 = b if i + 1 == len(imgs) else a + (mula[k] + imgs[i + 1][1] - a)
        box = log[name]["box"] or {"x": 960, "y": 540, "width": 0, "height": 0}
        cx, cy = box["x"] + box["width"] / 2, box["y"] + min(box["height"], 700) / 2
        cx, cy = max(300, min(1620, cx)), max(200, min(880, cy))
        sid = f"s-{name}"
        scenes.append(f'<div id="{sid}" class="clip scene shot" data-start="{s0:.2f}" data-duration="{s1 - s0:.2f}" data-track-index="1" data-track-kind="graphics">'
                      f'<img id="i-{name}" src="assets/{name}.png" alt="" /></div>')
        js.append(f'tl.fromTo("#i-{name}", {{ scale: 1 }}, {{ scale: {sc}, transformOrigin: "{cx:.0f}px {cy:.0f}px", duration: {max(1.2, s1 - s0 - 0.4):.2f}, ease: "power1.inOut" }}, {s0 + 0.2:.2f});')
a, b = bounds["close"]
tmpl = (R / "video/tangkap/index.tmpl.in").read_text()
out = (tmpl.replace("@FAM@", fam).replace("@ATK@", atk).replace("@SCENES@", "\n      ".join(scenes))
       .replace("@JS@", "\n      ".join(js)).replace("@CLOSE0@", f"{a:.2f}").replace("@CLOSED@", f"{b - a:.2f}")
       .replace("@CLOSEJS@", f"{a + 0.2:.2f}"))
(R / "video/index.tmpl").write_text(out)
print("video/index.tmpl", len(out), "bytes;", len(scenes), "picture scenes")
