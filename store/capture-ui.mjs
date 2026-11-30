// Real extension UI from the simulator, as raw material for store images.
//   node tests/sim/server.mjs &  then  node store/capture-ui.mjs
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "../tests/sim/e2e/cdp.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, "..");
const RAW = path.join(HERE, "raw");
const ext = path.join(HERE, ".ext");
fs.rmSync(ext, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), ext, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
mf.host_permissions.push("https://apps2.ivey.ca/*");
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf, null, 2));
const { browser, close } = await launch({ profile: path.join(HERE, ".profile") });
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: ext });
  const E = `chrome-extension://${id}`;
  const p = await openPage(browser, "about:blank");
  await p.dark(true);
  await p.setViewport(1280, 800);
  await p.goto("https://learn.ivey.ca/", 7000);
  await p.goto("https://learn.ivey.ca/courses/6888/external_tools/763", 9000); // outline weights
  await p.eval(`chrome.storage.local.set({ 'prefs.favoriteRooms': ['1231'], 'prefs.canvasDarkMode': 'on' })`).catch(() => {});

  // popup
  await p.setViewport(380, 590);
  await p.goto(`${E}/popup.html`, 1500);
  await p.shot(path.join(RAW, "popup.png"));

  // full view pages
  await p.setViewport(1200, 720);
  await p.goto(`${E}/index.html#files`, 1500);
  for (let i = 0; i < 3; i += 1) { await p.eval(`[...document.querySelectorAll('.td-file-row input[type=checkbox]')].filter(x => !x.checked)[1]?.click()`); await sleep(300); }
  await p.shot(path.join(RAW, "files.png"));
  await p.goto(`${E}/index.html#grades`, 1500);
  await p.eval(`[...document.querySelectorAll('button, summary')].find(b => /9084/.test(b.textContent))?.click()`); await sleep(800);
  await p.shot(path.join(RAW, "grades.png"));
  await p.goto(`${E}/index.html#updates`, 1500);
  await p.shot(path.join(RAW, "updates.png"));

  // Learn: breakout finder mid-booking, dark calendar
  await p.setViewport(1200, 720);
  await p.goto("https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735", 5000);
  const tool = (e) => p.frameEval("apps2.ivey.ca", e);
  await tool(`document.querySelectorAll('#ivedue-rooms .ivedue-day')[1].click()`); await sleep(1600);
  await tool(`document.querySelector('.ivedue-slot.is-best, .ivedue-slot')?.click()`); await sleep(1300);
  await tool(`[...document.querySelectorAll('.ivedue-pick-actions button')].find(b => b.textContent.startsWith('Book'))?.click()`); await sleep(600);
  await tool(`document.querySelector('.ivedue-pick-box')?.scrollIntoView({ block: 'center' })`); await sleep(400);
  await p.shot(path.join(RAW, "breakout.png"));
  await p.goto("https://learn.ivey.ca/calendar", 2500);
  await p.shot(path.join(RAW, "calendar.png"));
  console.log(fs.readdirSync(RAW).join(" "));
} finally { close(); }
