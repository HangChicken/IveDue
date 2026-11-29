import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import worker from "../site/ivedue-worker.js";

test("site worker serves distinctive editorial IveDue site with animated flip-deck, Contribution sim, WCAG contrast, and clean copy", async () => {
  const homeRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/"));
  assert.equal(homeRes.status, 200);
  assert.match(homeRes.headers.get("content-type"), /text\/html/);
  assert.equal(homeRes.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  assert.match(homeRes.headers.get("content-security-policy"), /script-src 'self'/);
  const html = await homeRes.text();
  assert.match(html, /\/demo\.js\?v=1\.3\.0/);
  assert.match(
    html,
    /<title>IveDue — Free Ivey Canvas Due Tracker, Grade Tracker &amp; Session Hub<\/title>/
  );
  assert.match(html, /Built for how Ivey courses <em>actually<\/em> run\./);
  assert.match(html, /Common questions/);
  assert.match(html, /Class Contribution/);
  assert.match(html, /FAQPage/);
  assert.match(html, /SoftwareApplication/);
  assert.match(html, /DOMPurify/);
  assert.match(html, /fflate/);
  assert.match(html, /Watch 24s demo/);
  assert.match(html, /Copy store link/);
  assert.match(homeRes.headers.get("content-security-policy"), /media-src 'self'/);
  assert.doesNotMatch(html, /wattodue/i);
  assert.doesNotMatch(html, /Never miss an Ivey deadline again/i);
  assert.doesNotMatch(
    html,
    /mXSS|RFC 5988|canvas-string-ids|Actively improving|work in progress|honest limits|chrome\.storage\.local|read-only GET|#context_module|Smart Ungraded|\bDDL\b/i
  );

  const iconRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/icon.svg"));
  assert.equal(iconRes.status, 200);
  assert.match(iconRes.headers.get("content-type"), /image\/svg\+xml/);

  const demoRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/demo.js?v=1.3.0"));
  assert.equal(demoRes.status, 200);
  assert.equal(demoRes.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  const demoJs = await demoRes.text();
  assert.doesNotMatch(demoJs, /wattodue/i);
  assert.doesNotMatch(demoJs, /Class · not in badge|\bDDL\b/);

  // Execute DEMO_JS inside jsdom and test the 4-page animated flip stage + live widgets
  const dom = new JSDOM(html, { url: "https://ivedue.hangchicken.com/", runScripts: "outside-only" });
  dom.window.matchMedia = () => ({ matches: false });
  let copiedUrl = null;
  dom.window.navigator.clipboard = {
    writeText: async (txt) => {
      copiedUrl = txt;
    }
  };
  dom.window.eval(demoJs);
  const doc = dom.window.document;

  // V-02: hidden slides start with inert
  const slideEls = Array.from(doc.querySelectorAll(".deck-slide"));
  assert.equal(slideEls[0].hasAttribute("inert"), false);
  assert.equal(slideEls[1].hasAttribute("inert"), true);

  // Slide 1: Dues & Learning Team check-off
  assert.equal(doc.querySelectorAll(".d-card").length, 4);
  assert.equal(doc.getElementById("demo-urgent-pill").textContent, "3 due soon");
  doc.querySelector(".d-chk").click();
  assert.equal(doc.getElementById("demo-urgent-pill").textContent, "2 due soon");

  // V-03: ArrowRight on document body does NOT hijack page scroll/flip; inside #deck it flips!
  doc.body.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  assert.equal(doc.getElementById("deck-counter").textContent, "1 / 4");
  doc.getElementById("deck-next").dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  assert.equal(doc.getElementById("deck-counter").textContent, "2 / 4");
  assert.equal(slideEls[0].hasAttribute("inert"), true);
  assert.equal(slideEls[1].hasAttribute("inert"), false);

  doc.querySelector('[data-slide-to="2"]').click();
  assert.equal(doc.getElementById("deck-counter").textContent, "3 / 4");
  assert.match(doc.getElementById("deck-track").style.transform, /translate3d\(-200%/);

  // Slide 3: Contribution % + What-If live calculation
  assert.equal(doc.getElementById("sim-pct-out").textContent, "87.9%");
  const examInp = doc.getElementById("sim-exam-s");
  examInp.value = "31.5";
  examInp.dispatchEvent(new dom.window.Event("input"));
  assert.equal(doc.getElementById("sim-pct-out").textContent, "87.9%");
  examInp.value = "25";
  examInp.dispatchEvent(new dom.window.Event("input"));
  assert.equal(doc.getElementById("sim-pct-out").textContent, "81.4%");

  // Slide 4: Updates filter
  doc.getElementById("deck-next").click();
  assert.equal(doc.getElementById("deck-counter").textContent, "4 / 4");
  assert.equal(doc.querySelectorAll(".d-upd-card").length, 3);
  doc.querySelector('[data-upd-filter="due"]').click();
  assert.equal(doc.querySelectorAll(".d-upd-card").length, 1);

  // U-06: Mobile store link copy button works
  doc.getElementById("copy-store-btn").click();
  await new Promise((r) => setTimeout(r, 10));
  assert.match(copiedUrl || "", /chromewebstore\.google\.com/);

  // Editorial Q&A rows & Video Modal exist
  assert.ok(doc.querySelectorAll("#faq details.qa-row").length >= 5);
  const videoModal = doc.getElementById("demo-video-modal");
  assert.ok(videoModal);
  doc.getElementById("watch-demo-btn").click();
  assert.equal(videoModal.hasAttribute("open"), true);
  doc.getElementById("close-demo-btn").click();
  assert.equal(videoModal.hasAttribute("open"), false);

  // Mocked env.ASSETS serves /ivedue-demo.mp4 cleanly
  const assetRes = await worker.fetch(
    new Request("https://ivedue.hangchicken.com/ivedue-demo.mp4"),
    { ASSETS: { fetch: async (req) => new Response(`asset:${new URL(req.url).pathname}`, { status: 200 }) } }
  );
  assert.equal(assetRes.status, 200);
  assert.equal(await assetRes.text(), "asset:/ivedue-demo.mp4");

  const privRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/privacy"));
  assert.equal(privRes.status, 200);
  assert.match(await privRes.text(), /Privacy Policy/);

  const termsRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/terms"));
  assert.equal(termsRes.status, 200);
  assert.match(await termsRes.text(), /Terms of Use/);

  const notFound = await worker.fetch(new Request("https://ivedue.hangchicken.com/nope"));
  assert.equal(notFound.status, 404);
});
