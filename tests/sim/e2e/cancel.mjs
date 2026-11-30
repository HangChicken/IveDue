// Book 2 h in the finder, then cancel it from the popup: IveDue runs the tool's own Delete for both hours.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = process.argv[2];
const OUT = path.join(HERE, "shots");
fs.mkdirSync(OUT, { recursive: true });
const ext = path.join(HERE, "ext-cancel");
fs.rmSync(ext, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), ext, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
mf.host_permissions.push("https://apps2.ivey.ca/*");
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf, null, 2));
const BO = "https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735";
const { browser, close } = await launch({ profile: path.join(HERE, "profile-cancel") });
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: ext });
  const page = await openPage(browser, "about:blank");
  await page.setViewport(1280, 800);
  await page.goto("https://learn.ivey.ca/", 6000);
  await page.goto(BO, 5000);
  const tool = (e) => page.frameEval("apps2.ivey.ca", e);
  await tool(`document.querySelectorAll('#ivedue-rooms .ivedue-day')[1].click()`); await sleep(1500);
  await tool(`document.querySelector('.ivedue-slot')?.click()`); await sleep(1200);
  await tool(`[...document.querySelectorAll('.ivedue-pick-actions button')].find(b => b.textContent.startsWith('Book')).click()`); await sleep(500);
  await tool(`[...document.querySelectorAll('.ivedue-pick-actions button')].find(b => b.textContent === 'Confirm').click()`); await sleep(4000);
  const stored = () => page.eval(`chrome.storage.local.get('term.roomBookings').then(x => JSON.stringify((x['term.roomBookings']||[]).map(b => b.room + ' ' + b.dateKey + ' ' + b.startHour + '+' + b.durationHours)))`);
  await page.goto(`chrome-extension://${id}/index.html#teams`, 1500);
  console.log("booked:", await stored());
  // Teams & Rooms: Cancel -> Yes, cancel
  await page.eval(`[...document.querySelectorAll('.td-booking-row button')].find(b => b.textContent === 'Cancel').click()`); await sleep(300);
  await page.eval(`[...document.querySelectorAll('.td-booking-row button')].find(b => b.textContent === 'Yes, cancel').click()`);
  await sleep(12000); // new Breakout tab -> My Bookings -> Delete x2 (reload between) -> sync
  const tabs = (await browser.send("Target.getTargets")).targetInfos.filter((t) => t.type === "page").map((t) => t.url.slice(0, 70));
  console.log("tabs:", tabs);
  await page.goto(`chrome-extension://${id}/index.html#teams`, 1500);
  console.log("after cancel:", await stored());
} finally { close(); }
