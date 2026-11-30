// Screenshot the popup (rendered as a page at popup size) after a sync against the simulator.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = process.argv[2];
const OUT = path.join(HERE, "shots");
fs.mkdirSync(OUT, { recursive: true });
const { browser, close } = await launch({ profile: path.join(HERE, "profile-popup") });
try {
  const { id } = await browser.send("Extensions.loadUnpacked", { path: path.join(REPO, "extension") });
  const page = await openPage(browser, "about:blank");
  await page.goto("https://learn.ivey.ca/", 6000);
  for (const [w, scheme] of [[400, "light"], [400, "dark"]]) {
    await page.setViewport(w, 600);
    await page.dark(scheme === "dark");
    await page.goto(`chrome-extension://${id}/popup.html`, 2500);
    await page.shot(path.join(OUT, `popup-${scheme}.png`));
  }
  console.log(await page.eval(`document.body.innerText.slice(0, 600)`));
} finally { close(); }
