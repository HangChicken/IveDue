// Seconds until every day in the Breakout panel has a count; first visit, then a reload.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = process.argv[2];
const ext = path.join(HERE, "ext-speed");
fs.rmSync(ext, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), ext, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
mf.host_permissions.push("https://apps2.ivey.ca/*");
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf, null, 2));
const URL_ = "https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735";
const { browser, close } = await launch({ profile: path.join(HERE, "profile-speed") });
try {
  await browser.send("Extensions.loadUnpacked", { path: ext });
  const page = await openPage(browser, "about:blank");
  await page.goto("https://learn.ivey.ca/", 6000);
  for (const label of ["first visit", "second visit"]) {
    const t0 = Date.now();
    await page.send("Page.navigate", { url: URL_ });
    let firstAll = null;
    for (let i = 0; i < 120; i += 1) {
      await sleep(250);
      let metas;
      try { metas = await page.frameEval("apps2.ivey.ca", `[...document.querySelectorAll('.ivedue-day-meta')].map(m => m.textContent)`); } catch { continue; }
      if (metas.length && metas.every((m) => m !== "…")) { firstAll = (Date.now() - t0) / 1000; break; }
    }
    console.log(label, "all days shown after", firstAll, "s");
  }
} finally { close(); }
