// Store and social images from real UI captures (store/raw) in the site's mono + pixel style.
//   node store/capture-ui.mjs   (needs the simulator)   then   node store/build-images.mjs
import fs from "node:fs";
import path from "node:path";
import { launch, openPage } from "../tests/sim/e2e/cdp.mjs";
import { markSvg } from "./icon-grid.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, "..");
const OUT = path.join(HERE, "out");
const RAW = (f) => "file://" + path.join(HERE, "raw", f);
const FONT = (f) => "file://" + path.join(REPO, "site/public/fonts", f);

const css = `
@font-face { font-family: Px; src: url("${FONT("departure-mono.woff2")}"); }
@font-face { font-family: Gm; src: url("${FONT("geist-mono-latin.woff2")}"); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
body { width: var(--w); height: var(--h); overflow: hidden; background: #0b1210; color: #eceee9; font-family: Gm, ui-monospace, monospace;
  background-image: radial-gradient(circle at 18% 12%, #173a31 0, transparent 55%), linear-gradient(#ffffff06 1px, transparent 1px), linear-gradient(90deg, #ffffff06 1px, transparent 1px);
  background-size: auto, 22px 22px, 22px 22px; }
.brand { display: flex; align-items: center; gap: 12px; font: 22px Px; letter-spacing: 0; color: #eceee9; }
h1 { font: 44px/1.25 Px; letter-spacing: 0; color: #fff; }
h1 em { font-style: normal; color: #6fc4ab; }
p.sub { font: 500 19px/1.55 Gm; color: #b9c7c0; }
.tag { justify-self: start; display: inline-block; padding: 4px 8px; background: #6fc4ab; color: #082b23; font: 11px Px; letter-spacing: 0.04em; }
.shot { border: 1px solid #2f3431; border-radius: 12px; overflow: hidden; box-shadow: 0 30px 80px rgba(0,0,0,.55), 0 0 0 6px #ffffff08; background: #121413; }
.shot img { display: block; width: 100%; }
.foot { font: 11px Px; color: #7f8a84; letter-spacing: 0.04em; }
`;
const page = (w, h, body) => `<!doctype html><html><head><meta charset="utf-8"><style>:root{--w:${w}px;--h:${h}px}${css}</style></head><body>${body}</body></html>`;
const brand = (size = 30) => `<div class="brand">${markSvg(size)}<span>IveDue</span></div>`;

// 1280x800 screenshot: headline left (or top), real UI right
function screenshot({ tag, title, sub, img, layout = "right", imgWidth = 760 }) {
  if (layout === "popup") {
    return page(1280, 800, `
      <div style="position:absolute;left:84px;top:96px;width:560px;display:grid;gap:26px">${brand()}<span class="tag">${tag}</span><h1>${title}</h1><p class="sub">${sub}</p></div>
      <div class="shot" style="position:absolute;right:120px;top:70px;width:456px"><img src="${RAW(img)}"></div>
      <div class="foot" style="position:absolute;left:84px;bottom:56px">FREE FOR CHROME · IVEDUE.HANGCHICKEN.COM</div>`);
  }
  return page(1280, 800, `
    <div style="position:absolute;left:72px;top:64px;width:1136px;display:flex;justify-content:space-between;align-items:center">${brand()}<span class="tag">${tag}</span></div>
    <div style="position:absolute;left:72px;top:132px;width:1136px;display:grid;gap:14px"><h1>${title}</h1><p class="sub">${sub}</p></div>
    <div class="shot" style="position:absolute;left:72px;right:72px;top:318px"><img src="${RAW(img)}"></div>`);
}

const jobs = [
  ["screenshot-1-today.png", 1280, 800, screenshot({ layout: "popup", tag: "TODAY", title: "Your Ivey day,<br><em>one click away.</em>", sub: "Classes, rooms and free gaps, then everything due this week. From the toolbar on any tab.", img: "popup.png" })],
  ["screenshot-2-rooms.png", 1280, 800, screenshot({ tag: "BREAKOUT ROOMS", title: "Two weeks of free rooms. <em>Book 2 hours in one confirm.</em>", sub: "Inside Breakout Rooms, around your own classes. Cancel from IveDue just as fast.", img: "breakout.png" })],
  ["screenshot-3-files.png", 1280, 800, screenshot({ tag: "COURSE FILES", title: "Every course file. <em>One ZIP.</em>", sub: "Search slides, sheets and PDFs across courses, sorted by course and session.", img: "files.png" })],
  ["screenshot-4-grades.png", 1280, 800, screenshot({ tag: "GRADES", title: "Grades that count <em>Class Contribution.</em>", sub: "Weights read from your course outline, plus what-if and target scores.", img: "grades.png" })],
  ["screenshot-5-dark.png", 1280, 800, screenshot({ tag: "LEARN", title: "Learn, in dark mode. <em>On a schedule if you like.</em>", sub: "Calendar, new dashboard and Ivey's own tool pages, with a tidier sidebar.", img: "calendar.png" })],
  ["promo-small-440x280.png", 440, 280, page(440, 280, `
    <div style="position:absolute;inset:0;display:grid;align-content:center;gap:18px;padding:0 36px">${brand(34)}
      <h1 style="font-size:22px;line-height:1.5">Your Ivey week,<br><em>one click away.</em></h1>
      <div class="foot">DEADLINES · SESSION PREP · FILES · ROOMS</div></div>`)],
  ["promo-marquee-1400x560.png", 1400, 560, page(1400, 560, `
    <div style="position:absolute;left:84px;top:96px;width:600px;display:grid;gap:24px">${brand(34)}<h1>Your Ivey week,<br><em>one click away.</em></h1>
      <p class="sub">Deadlines, session prep, course files and breakout rooms from Learn, in one Chrome extension.</p></div>
    <div class="shot" style="position:absolute;left:740px;top:70px;width:600px;transform:rotate(-1.5deg)"><img src="${RAW("breakout.png")}"></div>
    <div class="shot" style="position:absolute;left:1040px;top:150px;width:300px"><img src="${RAW("popup.png")}"></div>`)],
  // LinkedIn personal banner: the profile photo covers the lower left, so content sits right.
  ["linkedin-1584x396.png", 1584, 396, page(1584, 396, `
    <div style="position:absolute;left:560px;top:74px;width:640px;display:grid;gap:18px">${brand(30)}<h1 style="font-size:33px">Your Ivey week, <em>one click away.</em></h1>
      <p class="sub" style="font-size:17px">Deadlines · session prep · course files · breakout rooms<br>Free for Chrome · ivedue.hangchicken.com</p></div>
    <div class="shot" style="position:absolute;left:1250px;top:44px;width:260px"><img src="${RAW("popup.png")}"></div>`)],
  ["og-1200x630.png", 1200, 630, page(1200, 630, `
    <div style="position:absolute;left:80px;top:110px;width:560px;display:grid;gap:26px">${brand(34)}<h1>Your Ivey week,<br><em>one click away.</em></h1>
      <p class="sub">Free Chrome extension for Ivey students.</p></div>
    <div class="shot" style="position:absolute;right:90px;top:60px;width:380px"><img src="${RAW("popup.png")}"></div>`)]
];

const { browser, close } = await launch({ profile: path.join(HERE, ".profile") });
try {
  const p = await openPage(browser, "about:blank");
  for (const [file, w, h, html] of jobs) {
    const f = path.join(HERE, ".compose.html");
    fs.writeFileSync(f, html);
    await p.setViewport(w, h);
    await p.goto("file://" + f, 900);
    await p.shot(path.join(OUT, file), { x: 0, y: 0, width: w, height: h });
  }
  fs.rmSync(path.join(HERE, ".compose.html"), { force: true });
  console.log(jobs.map((j) => j[0]).join("\n"));
} finally { close(); }
