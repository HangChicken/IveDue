// A4 print poster from real UI captures (simulator) + the QR code in store/poster-qr.png.
//   node tests/sim/server.mjs &   then   node store/build-poster.mjs
// Writes store/out/poster-a4.pdf (vector text, for printing) and poster-a4.png (preview, ~290 dpi).
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "../tests/sim/e2e/cdp.mjs";
import { markSvg } from "./icon-grid.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, "..");
const RAW = path.join(HERE, "raw");
const OUT = path.join(HERE, "out");
const url = (f) => "file://" + f;
const FONT = (f) => url(path.join(REPO, "site/public/fonts", f));
fs.mkdirSync(RAW, { recursive: true });

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 0; }
@font-face { font-family: Px; src: url("${FONT("departure-mono.woff2")}"); }
@font-face { font-family: Gm; src: url("${FONT("geist-mono-latin.woff2")}"); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 210mm; height: 297mm; }
body { position: relative; overflow: hidden; background: #0b1210; color: #eceee9; font-family: Gm, ui-monospace, monospace;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
  background-image: radial-gradient(circle at 15% 8%, #173a31 0, transparent 50%), linear-gradient(#ffffff07 1px, transparent 1px), linear-gradient(90deg, #ffffff07 1px, transparent 1px);
  background-size: auto, 6mm 6mm, 6mm 6mm; }
.top { position: absolute; left: 16mm; right: 16mm; top: 15mm; display: flex; justify-content: space-between; align-items: center; }
.brand { display: flex; align-items: center; gap: 3mm; font: 22px Px; color: #eceee9; }
.tag { padding: 1.2mm 2.4mm; background: #6fc4ab; color: #082b23; font: 11px Px; letter-spacing: .04em; }
h1 { position: absolute; left: 16mm; right: 16mm; top: 36mm; font: 52px/1.2 Px; color: #fff; }
h1 em { font-style: normal; color: #6fc4ab; }
.sub { position: absolute; left: 16mm; width: 150mm; top: 76mm; font: 500 15px/1.55 Gm; color: #b9c7c0; }
.shot { position: absolute; border: 1px solid #2f3431; border-radius: 3mm; overflow: hidden; background: #121413; box-shadow: 0 8mm 20mm rgba(0,0,0,.55), 0 0 0 1.6mm #ffffff08; }
.shot img { display: block; width: 100%; }
.rooms { left: 16mm; top: 98mm; width: 128mm; transform: rotate(-1.5deg); }
.pop { right: 14mm; top: 92mm; width: 64mm; height: 84mm; } /* trimmed so it ends above the QR */
.feats { position: absolute; left: 16mm; top: 194mm; width: 120mm; display: grid; gap: 4.5mm; list-style: none; padding: 0; }
.feats li { display: grid; grid-template-columns: 7mm 1fr; font: 500 13.5px/1.45 Gm; color: #eceee9; }
.feats b { font: 13px Px; color: #6fc4ab; }
.qr { position: absolute; right: 16mm; top: 188mm; width: 54mm; display: grid; gap: 3mm; justify-items: center; text-align: center; }
.qr .box { width: 54mm; height: 54mm; padding: 3mm; background: #fff; border-radius: 2mm; }
.qr img { width: 100%; height: 100%; image-rendering: pixelated; display: block; }
.qr .scan { font: 13px Px; color: #6fc4ab; }
.qr .site { font: 500 11.5px Gm; color: #eceee9; }
.rule { position: absolute; left: 16mm; right: 16mm; top: 262mm; border-top: 1px solid #2f3431; }
.foot { position: absolute; left: 16mm; right: 16mm; top: 267mm; display: grid; gap: 2mm; font: 500 10.5px/1.5 Gm; color: #8b968f; }
.foot .px { font: 10px Px; letter-spacing: .05em; color: #7f8a84; }
</style></head><body>
<div class="top"><div class="brand">${markSvg(30)}<span>IveDue</span></div><span class="tag">FREE CHROME EXTENSION · FOR IVEY LEARN</span></div>
<h1>Your Ivey week,<br><em>one click away.</em></h1>
<p class="sub">Deadlines, session prep, course files and Breakout Rooms, in one place instead of five tabs.</p>
<div class="shot rooms"><img src="${url(path.join(RAW, "poster-breakout.png"))}"></div>
<div class="shot pop"><img src="${url(path.join(RAW, "poster-popup.png"))}"></div>
<ul class="feats">
  <li><b>01</b><span>Today’s classes, free gaps and what’s due, from the toolbar.</span></li>
  <li><b>02</b><span>Two weeks of free Breakout Rooms. Book 2 hours in one confirm, cancel just as fast.</span></li>
  <li><b>03</b><span>Every course file as one ZIP, sorted by course and session.</span></li>
  <li><b>04</b><span>Grades with your course outline weights, and Learn in dark mode.</span></li>
</ul>
<div class="qr"><div class="box"><img src="${url(path.join(HERE, "poster-qr.png"))}"></div><span class="scan">SCAN TO INSTALL</span><span class="site">ivedue.hangchicken.com</span></div>
<div class="rule"></div>
<div class="foot"><span>Runs in your browser. No account, no server, nothing leaves it.</span>
<span>An independent student project. Not affiliated with Ivey Business School or Western University.</span>
<span class="px">MADE AT IVEY · BY STEVE JIN</span></div>
</body></html>`;

const ext = path.join(HERE, ".ext");
fs.rmSync(ext, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), ext, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
mf.host_permissions.push("https://apps2.ivey.ca/*");
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf, null, 2));

const { browser, close } = await launch({ profile: path.join(HERE, ".profile") });
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: ext });
  const p = await openPage(browser, "about:blank");
  const view = (w, h, scale) => p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  const grab = async (file) => fs.writeFileSync(file, Buffer.from((await p.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  await p.dark(true);
  await view(1280, 800, 1);
  await p.goto("https://learn.ivey.ca/", 7000);
  await p.eval(`chrome.storage.local.set({ 'prefs.favoriteRooms': ['1231'], 'prefs.canvasDarkMode': 'on' })`).catch(() => {});

  // Captured at 3x / 2x so the UI stays sharp at print size.
  await view(380, 590, 3);
  await p.goto(`chrome-extension://${id}/popup.html`, 1800);
  await grab(path.join(RAW, "poster-popup.png"));
  await view(1100, 700, 2);
  await p.goto("https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735", 5000);
  const tool = (e) => p.frameEval("apps2.ivey.ca", e);
  await tool(`document.querySelectorAll('#ivedue-rooms .ivedue-day')[1].click()`); await sleep(1600);
  await tool(`document.querySelector('.ivedue-slot.is-best, .ivedue-slot')?.click()`); await sleep(1300);
  await tool(`[...document.querySelectorAll('.ivedue-pick-actions button')].find(b => b.textContent.startsWith('Book'))?.click()`); await sleep(600);
  await tool(`scrollTo(0, 0)`); await p.eval(`scrollTo(0, 0)`); await sleep(400);
  await grab(path.join(RAW, "poster-breakout.png"));

  const f = path.join(HERE, ".poster.html");
  fs.writeFileSync(f, html);
  await view(794, 1123, 3);
  await p.goto(url(f), 1500);
  await grab(path.join(OUT, "poster-a4.png"));
  const pdf = await p.send("Page.printToPDF", { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  fs.writeFileSync(path.join(OUT, "poster-a4.pdf"), Buffer.from(pdf.data, "base64"));
  fs.rmSync(f, { force: true });
  console.log("store/out/poster-a4.pdf\nstore/out/poster-a4.png");
} finally { close(); }
