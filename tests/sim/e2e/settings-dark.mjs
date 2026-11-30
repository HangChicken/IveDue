// Settings: scheduled dark + Dim tone, then the Learn calendar in Dim.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = process.argv[2];
const OUT = path.join(HERE, "shots");
fs.mkdirSync(OUT, { recursive: true });
const { browser, close } = await launch({ profile: path.join(HERE, "profile-settings") });
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: path.join(REPO, "extension") });
  const page = await openPage(browser, "about:blank");
  await page.setViewport(1280, 900);
  await page.goto(`chrome-extension://${id}/index.html`, 2500);
  await page.eval(`chrome.storage.local.set({ "prefs.canvasDarkMode": "schedule", "prefs.canvasDarkFrom": "00:00", "prefs.canvasDarkTo": "23:59", "prefs.canvasDarkTone": "dim" })`);
  await page.goto(`chrome-extension://${id}/index.html#settings`, 2500);
  await page.eval(`[...document.querySelectorAll('button, a')].find(b => /settings/i.test(b.textContent))?.click()`);
  await sleep(1200);
  const y = await page.eval(`(() => { const t = [...document.querySelectorAll('strong')].find(s => s.textContent === 'Dark mode'); t?.scrollIntoView({ block: 'start' }); return !!t; })()`);
  await sleep(400);
  console.log("dark row found", y, await page.eval(`[...document.querySelectorAll('.td-switch-row-text strong')].map(s => s.textContent).join(' | ')`));
  await page.shot(path.join(OUT, "settings-dark.png"));
  await page.goto("https://learn.ivey.ca/calendar", 3500);
  console.log(await page.eval(`document.documentElement.getAttribute('data-ivedue-dark') + ' ' + document.documentElement.getAttribute('data-ivedue-tone')`));
  await page.shot(path.join(OUT, "calendar-dim.png"));
} finally { close(); }
