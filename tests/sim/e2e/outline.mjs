// Course Outline: connected extension reads weights into Grades; tool page is darkened.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = process.argv[2];
const OUT = path.join(HERE, "shots");
fs.mkdirSync(OUT, { recursive: true });
const ext = path.join(HERE, "ext-outline");
fs.rmSync(ext, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), ext, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
mf.host_permissions.push("https://apps2.ivey.ca/*");
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf, null, 2));
const { browser, close } = await launch({ profile: path.join(HERE, "profile-outline") });
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: ext });
  const page = await openPage(browser, "about:blank");
  await page.setViewport(1280, 800);
  await page.dark(true);
  await page.goto("https://learn.ivey.ca/", 6000);
  await page.goto("https://learn.ivey.ca/courses/6888/external_tools/763", 15000);
  console.log("tool frame:", await page.frameEval("apps2.ivey.ca", `document.documentElement.getAttribute('data-ivedue-dark') + ' surfaces=' + document.querySelectorAll('[data-ivedue-surface]').length`));
  await page.shot(path.join(OUT, "outline-dark.png"));
  await page.goto(`chrome-extension://${id}/index.html#grades`, 2500);
  console.log("allocations:", await page.eval(`chrome.storage.local.get('prefs.gradeAllocations').then(x => JSON.stringify(x['prefs.gradeAllocations']))`));
} finally { close(); }
