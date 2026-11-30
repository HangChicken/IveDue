// Load the real extension, open a Learn page, print state + console errors, take screenshots.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep } from "./cdp.mjs";

const SCRATCH = path.dirname(new URL(import.meta.url).pathname);
const [REPO, url, name, ...flags] = process.argv.slice(2);
const OUT = path.join(SCRATCH, "shots");
fs.mkdirSync(OUT, { recursive: true });
const ext = path.join(SCRATCH, "ext-probe");
fs.rmSync(ext, { recursive: true, force: true });
fs.cpSync(path.join(REPO, "extension"), ext, { recursive: true });
if (flags.includes("--connected")) {
  const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
  mf.host_permissions.push("https://apps2.ivey.ca/*");
  fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf, null, 2));
}
const { browser, close } = await launch({ profile: path.join(SCRATCH, "profile-probe") });
try {
  await browser.send("Extensions.loadUnpacked", { path: ext });
  const page = await openPage(browser, "about:blank");
  const logs = [];
  browser.on((m) => {
    if (m.method === "Runtime.exceptionThrown") logs.push("EXC " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") logs.push("ERR " + m.params.args.map((a) => a.value || a.description).join(" "));
  });
  const w = Number((flags.find((f) => f.startsWith("--w=")) || "--w=1440").slice(4));
  await page.setViewport(w, 900);
  await page.dark(!flags.includes("--light"));
  if (!flags.includes("--nosync")) await page.goto("https://learn.ivey.ca/", 5000);
  await page.goto(url, 6000);
  for (const f of flags.filter((x) => x.startsWith("--click="))) {
    await page.eval(`document.querySelector(${JSON.stringify(f.slice(8))})?.click()`);
    await sleep(800);
  }
  console.log(JSON.stringify(await page.eval(`({
    html: [...document.documentElement.attributes].map(a => a.name + '=' + a.value).join(' '),
    more: document.querySelector('.ivedue-sidebar-more-btn')?.innerText,
    secondary: document.querySelectorAll('#menu li.ivedue-nav-secondary').length,
    bar: document.getElementById('ivedue-bo-bar')?.innerText?.slice(0, 120),
    surfaces: document.querySelectorAll('[data-ivedue-surface]').length,
    prefetch: !!document.getElementById('ivedue-prefetch')
  })`)));
  logs.forEach((l) => console.log(l));
  await page.shot(path.join(OUT, name + ".png"));
} finally {
  close();
}
