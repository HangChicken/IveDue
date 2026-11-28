import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import worker from "../site/ivedue-worker.js";

test("site worker serves distinctive editorial IveDue site with animated flip-deck, Contribution sim, and zero WatToDue resemblance", async () => {
  const homeRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/"));
  assert.equal(homeRes.status, 200);
  assert.match(homeRes.headers.get("content-type"), /text\/html/);
  assert.match(homeRes.headers.get("content-security-policy"), /script-src 'self'/);
  const html = await homeRes.text();
  assert.match(
    html,
    /<title>IveDue — Free Ivey Canvas Due Tracker, Grade Tracker &amp; Session Hub<\/title>/
  );
  assert.match(html, /Built for how Ivey courses <em>actually<\/em> run\./);
  assert.match(html, /Actively improving/);
  assert.match(html, /Class Contribution/);
  assert.match(html, /FAQPage/);
  assert.match(html, /SoftwareApplication/);
  assert.match(html, /DOMPurify/);
  assert.doesNotMatch(html, /wattodue/i);
  assert.doesNotMatch(html, /Never miss an Ivey deadline again/i);
  assert.doesNotMatch(html, /mXSS|RFC 5988|canvas-string-ids/i);

  const iconRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/icon.svg"));
  assert.equal(iconRes.status, 200);
  assert.match(iconRes.headers.get("content-type"), /image\/svg\+xml/);

  const demoRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/demo.js"));
  assert.equal(demoRes.status, 200);
  const demoJs = await demoRes.text();
  assert.doesNotMatch(demoJs, /wattodue/i);

  // Execute DEMO_JS inside jsdom and test the 4-page animated flip stage + live widgets
  const dom = new JSDOM(html, { url: "https://ivedue.hangchicken.com/", runScripts: "outside-only" });
  dom.window.matchMedia = () => ({ matches: false });
  dom.window.eval(demoJs);
  const doc = dom.window.document;

  // Slide 1: Dues & Learning Team check-off
  assert.equal(doc.querySelectorAll(".d-card").length, 4);
  assert.equal(doc.getElementById("demo-urgent-pill").textContent, "3 due soon");
  doc.querySelector(".d-chk").click();
  assert.equal(doc.getElementById("demo-urgent-pill").textContent, "2 due soon");

  // Flip deck via Next button & chapter tabs
  assert.equal(doc.getElementById("deck-counter").textContent, "1 / 4");
  assert.match(doc.getElementById("deck-track").style.transform, /translate3d\(0%/);

  doc.getElementById("deck-next").click();
  assert.equal(doc.getElementById("deck-counter").textContent, "2 / 4");
  assert.match(doc.getElementById("deck-track").style.transform, /translate3d\(-100%/);

  doc.querySelector('[data-slide-to="2"]').click();
  assert.equal(doc.getElementById("deck-counter").textContent, "3 / 4");
  assert.match(doc.getElementById("deck-track").style.transform, /translate3d\(-200%/);

  // Slide 3: Contribution % + What-If live calculation
  assert.equal(doc.getElementById("sim-pct-out").textContent, "87.9%");
  const examInp = doc.getElementById("sim-exam-s");
  examInp.value = "31.5";
  examInp.dispatchEvent(new dom.window.Event("input"));
  assert.equal(doc.getElementById("sim-pct-out").textContent, "87.9%"); // 58.5/65 = 90%, 90*0.65 + 84*0.35 = 87.9%
  examInp.value = "25";
  examInp.dispatchEvent(new dom.window.Event("input"));
  assert.equal(doc.getElementById("sim-pct-out").textContent, "81.4%");

  // Slide 4: Updates filter
  doc.getElementById("deck-next").click();
  assert.equal(doc.getElementById("deck-counter").textContent, "4 / 4");
  assert.equal(doc.querySelectorAll(".d-upd-card").length, 3);
  doc.querySelector('[data-upd-filter="ddl"]').click();
  assert.equal(doc.querySelectorAll(".d-upd-card").length, 1);

  // Editorial Q&A rows exist
  assert.ok(doc.querySelectorAll("#faq details.qa-row").length >= 5);

  const privRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/privacy"));
  assert.equal(privRes.status, 200);
  assert.match(await privRes.text(), /Privacy Policy/);

  const termsRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/terms"));
  assert.equal(termsRes.status, 200);
  assert.match(await termsRes.text(), /Terms of Use/);

  const notFound = await worker.fetch(new Request("https://ivedue.hangchicken.com/nope"));
  assert.equal(notFound.status, 404);
});
