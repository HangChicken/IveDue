import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import worker from "../site/ivedue-worker.js";

test("site worker serves the mono + pixel IveDue site with flip deck, clean copy and working demo widgets", async () => {
  const homeRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/"));
  assert.equal(homeRes.status, 200);
  assert.match(homeRes.headers.get("content-type"), /text\/html/);
  assert.equal(homeRes.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  const csp = homeRes.headers.get("content-security-policy");
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /media-src 'self'/);
  assert.match(csp, /font-src 'self'/);
  const html = await homeRes.text();
  assert.match(html, /\/demo\.js\?v=1\.4\.0/);
  assert.match(html, /<title>IveDue — Ivey deadlines, session prep and course files in one list<\/title>/);
  assert.match(html, /<h1><span class="sr-only">Every Ivey deadline in one list<\/span>/);
  assert.match(html, /class="pxw"/);
  assert.match(html, /Common questions/);
  assert.match(html, /Class Contribution/);
  assert.match(html, /FAQPage/);
  assert.match(html, /SoftwareApplication/);
  assert.match(html, /DOMPurify/);
  assert.match(html, /fflate/);
  assert.match(html, /Watch 24s demo/);
  assert.match(html, /Copy store link/);
  assert.match(html, /closedby="any"/);
  assert.doesNotMatch(html, /wattodue/i);
  assert.doesNotMatch(html, /learn\.ivey\.ca/i);
  assert.doesNotMatch(html, /London|rollover|Winter|term switching/i);
  assert.doesNotMatch(html, /seamless|effortless|amazing|supercharge/i);
  assert.doesNotMatch(
    html,
    /mXSS|RFC 5988|canvas-string-ids|Actively improving|work in progress|honest limits|chrome\.storage\.local|read-only GET|#context_module|Smart Ungraded|\bDDL\b/i
  );

  const iconRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/icon.svg"));
  assert.equal(iconRes.status, 200);
  assert.match(iconRes.headers.get("content-type"), /image\/svg\+xml/);

  const demoRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/demo.js?v=1.4.0"));
  assert.equal(demoRes.status, 200);
  assert.equal(demoRes.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  const demoJs = await demoRes.text();
  assert.doesNotMatch(demoJs, /wattodue/i);
  assert.doesNotMatch(demoJs, /Class · not in badge|\bDDL\b/);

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

  // Visible copy: no exclamation marks, no raw host name
  const visible = doc.body.textContent;
  assert.doesNotMatch(visible, /!/);

  // Hidden slides start inert
  const slideEls = Array.from(doc.querySelectorAll(".deck-slide"));
  assert.equal(slideEls.length, 4);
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

  // View 3: course files ZIP selection updates the summary and tree
  assert.match(doc.getElementById("zip-summary").textContent, /^3 files · 14\.2 MB$/);
  assert.match(doc.getElementById("zip-tree").textContent, /9084-2 IEF\//);
  doc.querySelector("#zip-files input").click();
  assert.equal(doc.getElementById("zip-summary").textContent, "2 files · 12.1 MB");
  assert.doesNotMatch(doc.getElementById("zip-tree").textContent, /Teletech/);

  // View 4: breakout room gaps (2h+ by default, 1h+ on toggle)
  doc.getElementById("deck-next").click();
  assert.equal(doc.getElementById("deck-counter").textContent, "4 / 4");
  assert.equal(doc.querySelectorAll(".gap-row").length, 2);
  assert.equal(doc.querySelectorAll("#gap-bar .g-cell").length, 25);
  doc.querySelector('[data-gap-min="60"]').click();
  assert.equal(doc.querySelectorAll(".gap-row").length, 3);

  // U-06: Mobile store link copy button works
  doc.getElementById("copy-store-btn").click();
  await new Promise((r) => setTimeout(r, 10));
  assert.match(copiedUrl || "", /chromewebstore\.google\.com/);

  // Editorial Q&A rows & Video Modal exist
  assert.ok(doc.querySelectorAll("#faq details.qa-row").length >= 5);
  assert.match(doc.querySelector("#faq").textContent, /new term starts/);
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
  const fontRes = await worker.fetch(
    new Request("https://ivedue.hangchicken.com/fonts/geist-mono-latin.woff2"),
    { ASSETS: { fetch: async (req) => new Response(`asset:${new URL(req.url).pathname}`, { status: 200 }) } }
  );
  assert.equal(await fontRes.text(), "asset:/fonts/geist-mono-latin.woff2");

  const privRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/privacy"));
  assert.equal(privRes.status, 200);
  const privHtml = await privRes.text();
  assert.match(privHtml, /Privacy Policy/);
  assert.equal((privHtml.match(/learn\.ivey\.ca/g) || []).length, 1);

  const termsRes = await worker.fetch(new Request("https://ivedue.hangchicken.com/terms"));
  assert.equal(termsRes.status, 200);
  assert.match(await termsRes.text(), /Terms of Use/);

  const notFound = await worker.fetch(new Request("https://ivedue.hangchicken.com/nope"));
  assert.equal(notFound.status, 404);
});
