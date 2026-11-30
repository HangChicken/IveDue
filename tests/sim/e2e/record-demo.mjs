// Records the product demo from the simulator: real extension UI, burned-in captions, ~40 s.
//   node tests/sim/server.mjs &   then   node tests/sim/e2e/record-demo.mjs "$PWD"
// Output: tests/sim/e2e/demo/frames + concat.txt -> encode with ffmpeg (see README).
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = process.argv[2];
const OUT = path.join(HERE, "demo");
const W = 1280, H = 720;
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "frames"), { recursive: true });

const ext = path.join(HERE, "ext-demo");
fs.rmSync(ext, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), ext, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
mf.host_permissions.push("https://apps2.ivey.ca/*"); // pre-connected for filming
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf, null, 2));

// Caption overlay injected into whatever page is on screen.
const CAPTION = (title, sub = "") => `(() => {
  let c = document.getElementById('ivd-cap');
  if (!c) {
    const st = document.createElement('style');
    st.textContent = '#ivd-cap{position:fixed;left:40px;bottom:36px;z-index:2147483647;max-width:560px;padding:16px 22px 18px;background:#0d5245;color:#fff;font:600 26px/1.25 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:-0.01em;box-shadow:0 12px 40px rgba(0,0,0,.45);transition:opacity .25s, transform .25s}#ivd-cap small{display:block;margin-top:6px;font:500 16px/1.35 ui-monospace,"SF Mono",Menlo,monospace;color:#bfe3cf}#ivd-cap .k{display:inline-block;margin-bottom:8px;padding:2px 6px;background:#bfe3cf;color:#082b23;font:700 12px/1 ui-monospace,Menlo,monospace;letter-spacing:.08em}';
    (document.head||document.documentElement).appendChild(st);
    c = document.createElement('div'); c.id = 'ivd-cap'; document.documentElement.appendChild(c);
  }
  c.style.opacity = 0; c.style.transform = 'translateY(8px)';
  c.innerHTML = '<span class="k">IVEDUE</span><br>' + ${JSON.stringify(title)} + (${JSON.stringify(sub)} ? '<small>' + ${JSON.stringify(sub)} + '</small>' : '');
  requestAnimationFrame(() => { c.style.opacity = 1; c.style.transform = 'none'; });
})()`;

const POPUP_STAGE = `(() => {
  const st = document.createElement('style');
  st.textContent = 'html{width:auto!important;min-height:100vh;background:radial-gradient(circle at 30% 20%,#173a31,#0b1210 60%)!important}body.td-popup{width:380px!important;zoom:1.2;margin:8px 0 0 640px!important;border:1px solid #2f3431;border-radius:14px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.55)}';
  document.head.appendChild(st);
})()`;

const { browser, close } = await launch({ profile: path.join(HERE, "profile-demo"), width: W, height: H + 120 });
const frames = [];
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: ext });
  const page = await openPage(browser, "about:blank");
  await page.setViewport(W, H);
  await page.dark(true);

  // ---- setup off camera: first sync, read the course outline, pin a room ----
  await page.goto("https://learn.ivey.ca/", 7000);
  await page.goto("https://learn.ivey.ca/courses/6888/external_tools/763", 9000);
  const ext0 = `chrome-extension://${id}`;
  await page.goto(`${ext0}/index.html#dues`, 1500);
  await page.eval(`chrome.storage.local.set({ 'prefs.favoriteRooms': ['1231'], 'prefs.canvasDarkMode': 'on' })`);

  // ---- start recording ----
  browser.on((m) => {
    if (m.method === "Page.screencastFrame" && m.sessionId === page.sessionId) {
      const f = path.join(OUT, "frames", `f${String(frames.length).padStart(5, "0")}.jpg`);
      fs.writeFileSync(f, Buffer.from(m.params.data, "base64"));
      frames.push({ f, t: m.params.metadata.timestamp });
      page.send("Page.screencastFrameAck", { sessionId: m.params.sessionId }).catch(() => {});
    }
  });
  const nav = async (url, settle = 900) => { await page.send("Page.navigate", { url }); await sleep(settle); };
  const cap = (t, s) => page.eval(CAPTION(t, s)).catch(() => {});
  const click = (sel) => page.eval(`document.querySelector(${JSON.stringify(sel)})?.click()`);
  const tool = (expr) => page.frameEval("apps2.ivey.ca", expr);
  await page.send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });

  // 1. Popup: today
  await nav(`${ext0}/popup.html`, 700);
  await page.eval(POPUP_STAGE);
  await cap("Your Ivey day, one click away", "Classes, rooms and free gaps — from the toolbar on any tab");
  await sleep(3200);
  await cap("Everything due this week", "Check things off, even group work a teammate already submitted");
  await sleep(900);
  await click(".td-due-row .td-due-ck");
  await sleep(1800);

  // 2. Session prep
  await nav(`${ext0}/index.html#dues`, 900);
  await cap("Each session links to its prep", "Prep and post work listed inline, no digging through Modules");
  await page.eval(`(() => { const c = [...document.querySelectorAll('.td-card')].find(c => /Session \\d+/.test(c.textContent) && c.querySelector('.td-card-main')); c?.querySelector('.td-card-main').click(); setTimeout(() => document.querySelector('.td-card .td-drawer')?.closest('.td-card')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150); })()`);
  await sleep(2600);

  // 3. Course files
  await nav(`${ext0}/index.html#files`, 900);
  await cap("Every course file. One ZIP.", "Search slides, sheets and PDFs across courses");
  for (let i = 0; i < 4; i += 1) {
    await page.eval(`[...document.querySelectorAll('.td-file-row input[type=checkbox]')].filter(x => !x.checked)[1]?.click()`);
    await sleep(350);
  }
  await sleep(1600);

  // 4. Breakout Rooms
  await nav("https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735", 3200);
  await cap("Two weeks of free rooms", "Right inside Breakout Rooms, around your own classes");
  await sleep(1400);
  await tool(`document.querySelectorAll('#ivedue-rooms .ivedue-day')[1].click()`);
  await sleep(1500);
  await tool(`document.querySelector('.ivedue-slot.is-best, .ivedue-slot')?.click()`);
  await sleep(1300);
  await tool(`document.querySelectorAll('.ivedue-room')[1]?.click()`);
  await sleep(800);
  await cap("Book 2 hours with one confirm", "Never in the background. The tool’s own rules still apply");
  await tool(`[...document.querySelectorAll('.ivedue-pick-actions button')].find(b => b.textContent.startsWith('Book'))?.click()`);
  await sleep(1100);
  await tool(`[...document.querySelectorAll('.ivedue-pick-actions button')].find(b => b.textContent === 'Confirm')?.click()`);
  await sleep(2200);

  // 5. Grades
  await nav(`${ext0}/index.html#grades`, 900);
  await cap("Grades that count Class Contribution", "Weights read from your course outline. Target and what-if too");
  await page.eval(`[...document.querySelectorAll('button, summary')].find(b => /9084/.test(b.textContent))?.click()`);
  await sleep(2800);

  // 6. Updates
  await nav(`${ext0}/index.html#updates`, 900);
  await cap("One feed for what changed", "Grades, feedback, due-date changes, announcements, Inbox");
  await sleep(2600);

  // 7. Learn: dark mode + sidebar
  await nav("https://learn.ivey.ca/calendar", 1600);
  await cap("Learn, in dark mode", "Always, with your system, or on a schedule. Tidier sidebar too");
  await sleep(1200);
  await click(".ivedue-sidebar-more-btn");
  await sleep(1600);

  // 8. End card
  await page.eval(`(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-content:center;gap:14px;text-align:center;background:#0b1210;color:#eceee9;font:700 64px/1.05 ui-monospace,Menlo,monospace;letter-spacing:-0.02em';
    d.innerHTML = '<div>IveDue</div><div style="font:500 22px/1.4 ui-monospace,Menlo,monospace;color:#bfe3cf">Free for Chrome · ivedue.hangchicken.com</div><div style="font:500 14px ui-monospace,Menlo,monospace;color:#7f8a84">Independent student project. Not affiliated with Ivey.</div>';
    document.documentElement.appendChild(d);
  })()`);
  await sleep(2600);
  await page.send("Page.stopScreencast");
} finally {
  close();
}

// ffmpeg concat with real frame durations (screencast only sends frames when something changes)
const lines = [];
for (let i = 0; i < frames.length; i += 1) {
  const dur = i + 1 < frames.length ? Math.max(0.001, frames[i + 1].t - frames[i].t) : 0.5;
  lines.push(`file '${frames[i].f}'`, `duration ${dur.toFixed(3)}`);
}
lines.push(`file '${frames[frames.length - 1].f}'`);
fs.writeFileSync(path.join(OUT, "concat.txt"), lines.join("\n"));
console.log(`frames: ${frames.length}, seconds: ${(frames[frames.length - 1].t - frames[0].t).toFixed(1)}`);
