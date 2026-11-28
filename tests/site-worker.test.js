import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import worker from "../site/ivedue-worker.js";

test("site worker serves polished Omnibox-ready /, /demo.js, /icon.svg, /privacy, /terms with zero WatToDue mention", async () => {
  const homeRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/"));
  assert.equal(homeRes.status, 200);
  assert.match(homeRes.headers.get("content-type"), /text\/html/);
  assert.match(homeRes.headers.get("content-security-policy"), /script-src 'self'/);
  const html = await homeRes.text();
  assert.match(
    html,
    /<title>IveDue — Free Ivey Canvas Due Tracker, Grade Tracker &amp; Session Hub<\/title>/
  );
  assert.match(html, /Never miss an Ivey deadline again/);
  assert.match(html, /FAQPage/);
  assert.match(html, /SoftwareApplication/);
  assert.match(html, /DOMPurify/);
  assert.doesNotMatch(html, /wattodue/i);
  assert.doesNotMatch(html, /mXSS|RFC 5988|canvas-string-ids/i);

  const iconRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/icon.svg"));
  assert.equal(iconRes.status, 200);
  assert.match(iconRes.headers.get("content-type"), /image\/svg\+xml/);

  const demoRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/demo.js"));
  assert.equal(demoRes.status, 200);
  const demoJs = await demoRes.text();
  assert.doesNotMatch(demoJs, /wattodue/i);

  // Execute DEMO_JS inside jsdom against HOME_HTML and exercise all 4 workspace views + tour tabs
  const dom = new JSDOM(html, { url: "https://ivedue.hangchicken.com/", runScripts: "outside-only" });
  dom.window.matchMedia = () => ({ matches: false });
  dom.window.eval(demoJs);
  const doc = dom.window.document;
  assert.equal(doc.querySelectorAll(".d-card").length, 4);
  assert.equal(doc.getElementById("demo-urgent-pill").textContent, "3 due soon");

  // Check off Missing group item -> updates urgent pill
  doc.querySelector(".d-chk").click();
  assert.equal(doc.getElementById("demo-urgent-pill").textContent, "2 due soon");

  // Switch hero workspace tabs: session -> grades -> updates
  doc.querySelector('[data-hero-tab="session"]').click();
  assert.match(doc.getElementById("demo-body").textContent, /SESSION #10 COURSEWORK/);

  doc.querySelector('[data-hero-tab="grades"]').click();
  assert.match(doc.getElementById("demo-body").textContent, /Smart Ungraded/);

  doc.querySelector('[data-hero-tab="updates"]').click();
  assert.equal(doc.querySelectorAll(".d-upd-card").length, 3);

  // Switch tour tab
  doc.querySelector('[data-tour-tab="t-grades"]').click();
  assert.equal(doc.querySelector('[data-tour-panel="t-grades"]').hidden, false);
  assert.equal(doc.querySelector('[data-tour-panel="t-dues"]').hidden, true);

  // FAQ section exists with collapsible <details>
  assert.ok(doc.querySelectorAll("#faq details.faq-item").length >= 5);

  const privRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/privacy"));
  assert.equal(privRes.status, 200);
  assert.match(await privRes.text(), /Privacy Policy/);

  const termsRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/terms"));
  assert.equal(termsRes.status, 200);
  assert.match(await termsRes.text(), /Terms of Use/);

  const notFound = await worker.fetch(new Request("https://ivedue.hangchicken.com/nope"));
  assert.equal(notFound.status, 404);
});
