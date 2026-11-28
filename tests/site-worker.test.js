import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import worker from "../site/ivedue-worker.js";

test("site worker serves concise student-first /, /demo.js, /privacy and executes demo cleanly", async () => {
  const homeRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/"));
  assert.equal(homeRes.status, 200);
  assert.match(homeRes.headers.get("content-type"), /text\/html/);
  assert.match(homeRes.headers.get("content-security-policy"), /script-src 'self'/);
  const html = await homeRes.text();
  assert.match(html, /Never miss an Ivey deadline again/);
  assert.doesNotMatch(html, /mXSS|RFC 5988|canvas-string-ids/i);

  const demoRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/demo.js"));
  assert.equal(demoRes.status, 200);
  const demoJs = await demoRes.text();

  // Execute DEMO_JS inside jsdom against HOME_HTML to guarantee 0 runtime errors
  const dom = new JSDOM(html, { url: "https://ivedue.hangchicken.com/", runScripts: "outside-only" });
  dom.window.matchMedia = () => ({ matches: false });
  dom.window.eval(demoJs);
  assert.equal(dom.window.document.querySelectorAll(".d-card").length, 4);
  assert.equal(dom.window.document.getElementById("demo-urgent-pill").textContent, "3 due soon");

  const privRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/privacy"));
  assert.equal(privRes.status, 200);
  assert.match(await privRes.text(), /Privacy Policy/);

  const notFound = await worker.fetch(new Request("https://ivedue.hangchicken.com/nope"));
  assert.equal(notFound.status, 404);
});
