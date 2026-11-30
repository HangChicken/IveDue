// Renders extension icons from the pixel grid (Chrome via CDP, transparent background).
import fs from "node:fs";
import path from "node:path";
import { launch, openPage } from "../tests/sim/e2e/cdp.mjs";
import { markSvg } from "./icon-grid.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, "..");
const { browser, close } = await launch({ profile: path.join(HERE, ".profile") });
try {
  const page = await openPage(browser, "about:blank");
  await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  const jobs = [
    { file: "icon16.png", size: 16, pad: 0 },
    { file: "icon32.png", size: 32, pad: 0 },
    { file: "icon48.png", size: 48, pad: 0 },
    { file: "icon128.png", size: 128, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><g transform="translate(16 16)">${markSvg(96)}</g></svg>` }
  ];
  for (const j of jobs) {
    const svg = j.svg || markSvg(j.size, j.pad);
    await page.setViewport(j.size, j.size);
    await page.goto("data:text/html," + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`), 300);
    await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } }); // reset by navigation
    for (const dir of [path.join(REPO, "extension/icons"), path.join(HERE, "out")]) {
      await page.shot(path.join(dir, j.file), { x: 0, y: 0, width: j.size, height: j.size });
    }
  }
  // Large previews for the listing / social
  await page.setViewport(512, 512);
  await page.goto("data:text/html," + encodeURIComponent(`<html><body style="margin:0;background:transparent">${markSvg(512)}</body></html>`), 300);
  await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  await page.shot(path.join(HERE, "out", "mark-512.png"), { x: 0, y: 0, width: 512, height: 512 });
} finally { close(); }
