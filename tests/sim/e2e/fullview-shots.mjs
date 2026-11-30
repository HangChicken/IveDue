// Screenshot every Full view tab (light) after a sync against the simulator. Usage: node … "$PWD" [--dark]
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = process.argv[2];
const dark = process.argv.includes("--dark");
const OUT = path.join(HERE, "shots");
fs.mkdirSync(OUT, { recursive: true });
const { browser, close } = await launch({ profile: path.join(HERE, "profile-fullview") });
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: path.join(REPO, "extension") });
  const page = await openPage(browser, "about:blank");
  await page.setViewport(1440, 900);
  await page.dark(dark);
  await page.goto("https://learn.ivey.ca/", 6000);
  for (const tab of ["dues", "dues/calendar", "files", "teams", "grades", "updates", "settings"]) {
    await page.goto(`chrome-extension://${id}/index.html#${tab}`, 2500);
    await page.shot(path.join(OUT, `full-${tab.replace("/", "-")}${dark ? "-dark" : ""}.png`));
    console.log(tab, (await page.eval(`document.body.innerText.length`)));
  }
  await page.setViewport(400, 600);
  await page.goto(`chrome-extension://${id}/popup.html`, 2500);
  await page.shot(path.join(OUT, `popup${dark ? "-dark" : ""}.png`));
} finally { close(); }
