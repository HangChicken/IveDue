// Scenario: connected Breakout Rooms finder end to end against the simulator.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";

const SCRATCH = path.dirname(new URL(import.meta.url).pathname);
const REPO = process.argv[2];
const MODE = process.argv[3] || "connected"; // connected | prompt
const OUT = path.join(SCRATCH, "shots");
fs.mkdirSync(OUT, { recursive: true });

// Test copy: "connected" pre-grants apps2 so the dynamic scripts register on install.
const ext = path.join(SCRATCH, "ext-" + MODE);
fs.rmSync(ext, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), ext, { recursive: true });
if (MODE === "connected") {
  const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
  mf.host_permissions.push("https://apps2.ivey.ca/*");
  fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf, null, 2));
}

const dark = process.argv.includes("--dark");
const { browser, close } = await launch({ profile: path.join(SCRATCH, "profile-" + MODE), dark });
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: ext });
  console.log("extension", id);
  const page = await openPage(browser, "about:blank");
  await page.setViewport(1440, 900);
  if (dark) await page.dark(true);
  // let the first sync populate term.dues from the simulator API
  await page.goto("https://learn.ivey.ca/", 6000);
  await page.goto("https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735", 5000);
  await page.shot(path.join(OUT, `${MODE}${dark ? "-dark" : ""}-1.png`));
  if (MODE === "prompt") {
    console.log(await page.eval(`document.getElementById('ivedue-bo-bar')?.innerText`));
    process.exit(0);
  }
  const info = await page.frameEval("apps2.ivey.ca", `(() => {
    const p = document.getElementById('ivedue-rooms');
    return { panel: !!p, days: p ? [...p.querySelectorAll('.ivedue-day')].map(b => b.innerText.replace(/\\n/g,' ')) : [], text: p ? p.innerText.slice(0, 400) : document.body.innerText.slice(0,300) };
  })()`);
  console.log(JSON.stringify(info, null, 1));

  // pick tomorrow (2nd day), then the first slot
  await page.frameEval("apps2.ivey.ca", `document.querySelectorAll('#ivedue-rooms .ivedue-day')[1].click()`);
  await sleep(1500);
  const afterDay = await page.frameEval("apps2.ivey.ca", `({ fst: document.getElementById('fst').value, firstHour: document.querySelector('#selectRoom td[data-h]')?.dataset.h, slots: [...document.querySelectorAll('.ivedue-slot')].map(b=>b.innerText.replace(/\\n/g,' ')) })`);
  console.log("after day click", JSON.stringify(afterDay));
  await page.frameEval("apps2.ivey.ca", `document.querySelector('.ivedue-slot')?.click()`);
  await sleep(1200);
  const picks = await page.frameEval("apps2.ivey.ca", `[...document.querySelectorAll('td.ivedue-pick')].map(td => td.dataset.n + '@' + td.dataset.h)`);
  console.log("highlighted", picks.join(", "));
  await page.shot(path.join(OUT, `${MODE}${dark ? "-dark" : ""}-2-picked.png`));

  const alts = await page.frameEval("apps2.ivey.ca", `document.querySelectorAll('td.ivedue-alt').length`);
  const star = await page.frameEval("apps2.ivey.ca", `[...document.querySelectorAll('.ivedue-star')].filter(b => !b.closest('.roomOptionContainer')).length`);
  console.log("alternate cells outlined", alts, "| stray header stars", star);
  // switch to the second room, then Book -> Confirm
  await page.frameEval("apps2.ivey.ca", `document.querySelectorAll('.ivedue-room')[1]?.click()`);
  await sleep(300);
  const chosen = await page.frameEval("apps2.ivey.ca", `document.querySelector('.ivedue-room.is-on')?.textContent + ' / pick cells: ' + [...document.querySelectorAll('td.ivedue-pick')].map(td => td.dataset.n + '@' + td.dataset.h).join(',')`);
  console.log("switched to", chosen);
  await page.frameEval("apps2.ivey.ca", `[...document.querySelectorAll('.ivedue-pick-actions button')].find(b => b.textContent.startsWith('Book'))?.click()`);
  await sleep(300);
  console.log("confirm prompt:", await page.frameEval("apps2.ivey.ca", `document.querySelector('.ivedue-confirm-q')?.textContent`));
  await page.shot(path.join(OUT, `${MODE}${dark ? "-dark" : ""}-3-confirm.png`));
  await page.frameEval("apps2.ivey.ca", `[...document.querySelectorAll('.ivedue-pick-actions button')].find(b => b.textContent === 'Confirm')?.click()`);
  await sleep(4000);
  const after = await page.frameEval("apps2.ivey.ca", `({ status: document.querySelector('.ivedue-rooms-head .ivedue-muted')?.innerText, success: document.getElementById('successContainer').innerText, dayline: document.querySelector('.ivedue-dayline')?.innerText })`);
  console.log("after booking", JSON.stringify(after));
  await page.shot(path.join(OUT, `${MODE}${dark ? "-dark" : ""}-4-booked.png`));

  // bookings reached the extension?
  const sw = (await browser.send("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker" && t.url.includes(id));
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId: sw.targetId, flatten: true });
  const r = await browser.send("Runtime.evaluate", { expression: `chrome.storage.local.get('term.roomBookings').then(x => JSON.stringify(x['term.roomBookings']))`, awaitPromise: true, returnByValue: true }, sessionId);
  console.log("stored bookings", r.result.value);
} finally {
  close();
}
