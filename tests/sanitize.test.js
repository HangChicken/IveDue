/**
 * UI-layer DOMPurify sanitization tests (AGENTS.md v1.1 §2.5, no-leading-slash relative link support).
 * Runs the real vendored extension/vendor/purify.es.mjs inside a jsdom window.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";

import { createSanitizer, toSafeUrl } from "../extension/src/utils/sanitize.js";

const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>", {
  url: "chrome-extension://abcdefghijklmnop/index.html"
});
const { sanitizeDescription, toPlainText } = createSanitizer(dom.window);

function render(html) {
  const out = sanitizeDescription(html);
  const host = dom.window.document.createElement("div");
  host.appendChild(out.fragment);
  return { ...out, host, html: host.innerHTML };
}

describe("toSafeUrl", () => {
  test("absolutizes leading-slash, no-leading-slash, dot and query-relative paths", () => {
    assert.equal(toSafeUrl("/courses/1001/files/1"), "https://learn.ivey.ca/courses/1001/files/1");
    assert.equal(toSafeUrl("courses/1001/pages/7001"), "https://learn.ivey.ca/courses/1001/pages/7001");
    assert.equal(toSafeUrl("./courses/1"), "https://learn.ivey.ca/courses/1");
    assert.equal(toSafeUrl("../../courses/1"), "https://learn.ivey.ca/courses/1");
    assert.equal(toSafeUrl("?module_item_id=5"), "https://learn.ivey.ca/?module_item_id=5");
    assert.equal(toSafeUrl("//example.com/x"), "https://example.com/x");
  });

  test("only https: and mailto: are allowed", () => {
    assert.equal(toSafeUrl("mailto:prof@ivey.ca"), "mailto:prof@ivey.ca");
    assert.equal(toSafeUrl("mailto:prof@ivey.ca", { allowMailto: false }), "");
    for (const bad of [
      "javascript:alert(1)",
      " JaVaScRiPt:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      "data:text/html;base64,PHNjcmlwdD4=",
      "vbscript:msgbox(1)",
      "http://example.com/",
      "ftp://example.com/",
      "file:///etc/passwd",
      "chrome-extension://abc/index.html",
      "https://user:pass@learn.ivey.ca/",
      "",
      null
    ]) {
      assert.equal(toSafeUrl(bad), "", `should reject ${JSON.stringify(bad)}`);
    }
  });
});

describe("sanitizeDescription — XSS vectors", () => {
  const vectors = [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "<img src=\"/courses/1/files/2/preview\" onerror=\"alert(1)\" onload=\"alert(2)\">",
    "<a href=\"javascript:alert(1)\">x</a>",
    "<a href=\"java&#x09;script:alert(1)\">x</a>",
    "<a href=\"&#106;avascript:alert(1)\">x</a>",
    "<a href=\"data:text/html,<script>alert(1)</script>\">x</a>",
    "<iframe srcdoc=\"<script>alert(1)</script>\"></iframe>",
    "<object data=\"javascript:alert(1)\"></object>",
    "<embed src=\"javascript:alert(1)\">",
    "<form action=\"https://evil.example/\"><button formaction=\"javascript:alert(1)\">go</button></form>",
    "<svg><a xlink:href=\"javascript:alert(1)\"><text>x</text></a><script>alert(1)</script></svg>",
    "<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>",
    "<style>body{display:none}</style><p>hi</p>",
    "<base href=\"https://evil.example/\">",
    "<meta http-equiv=\"refresh\" content=\"0;url=https://evil.example\">",
    "<link rel=stylesheet href=\"https://evil.example/x.css\">",
    "<div onclick=\"alert(1)\" onmouseover=\"alert(2)\">x</div>",
    "<p style=\"position:fixed;inset:0;background:red\">overlay</p>",
    "<noscript><p title=\"</noscript><img src=x onerror=alert(1)>\"></noscript>",
    "<template><script>alert(1)</script></template>",
    "<details open ontoggle=alert(1)>",
    "<a href=\"https://ok.example\" target=\"_self\" rel=\"opener\">x</a>",
    "<input autofocus onfocus=alert(1)>",
    "<video><source onerror=\"alert(1)\"></video>"
  ];

  for (const v of vectors) {
    test(`neutralizes: ${v.slice(0, 60)}`, () => {
      const { host, html } = render(v);
      assert.equal(host.querySelector("script,iframe,object,embed,form,input,button,svg,math,style,base,meta,link,template,video,source,noscript"), null);
      for (const el of host.querySelectorAll("*")) {
        for (const attr of Array.from(el.attributes)) {
          assert.ok(!/^on/i.test(attr.name), `event handler ${attr.name} survived in ${html}`);
          assert.notEqual(attr.name, "style", `style attr survived in ${html}`);
          assert.notEqual(attr.name, "srcdoc");
          assert.notEqual(attr.name, "formaction");
        }
      }
      for (const a of host.querySelectorAll("a[href]")) {
        const proto = new URL(a.getAttribute("href")).protocol;
        assert.ok(proto === "https:" || proto === "mailto:", `bad href protocol in ${html}`);
      }
      assert.doesNotMatch(html, /javascript:/i);
      assert.doesNotMatch(html, /onerror|onload|onclick|onfocus|ontoggle/i);
    });
  }

  test("drops data-* attributes (e.g. Canvas data-api-endpoint)", () => {
    const { host } = render('<a href="/courses/1" data-api-endpoint="https://ivey.instructure.com/api/v1/x" data-api-returntype="Page">p</a>');
    const a = host.querySelector("a");
    assert.equal(a.getAttributeNames().filter((n) => n.startsWith("data-")).length, 0);
  });

  test("keeps standard formatting tags and their text", () => {
    const { host } = render("<h3>Prep</h3><p><strong>Read</strong> <em>the case</em></p><ul><li>Q1</li></ul><table><tr><td colspan=\"2\">x</td></tr></table><font color=red>kept text</font>");
    assert.ok(host.querySelector("h3"));
    assert.ok(host.querySelector("strong"));
    assert.ok(host.querySelector("em"));
    assert.ok(host.querySelector("ul > li"));
    assert.equal(host.querySelector("td").getAttribute("colspan"), "2");
    assert.equal(host.querySelector("font"), null);
    assert.match(host.textContent, /kept text/);
  });
});

describe("sanitizeDescription — links", () => {
  test("forces target=_blank rel=noopener noreferrer on every link", () => {
    const { host } = render('<a href="https://hbsp.harvard.edu/x">a</a><a href="/courses/1/files/2">b</a><a href="mailto:x@ivey.ca">c</a>');
    const anchors = host.querySelectorAll("a");
    assert.equal(anchors.length, 3);
    for (const a of anchors) {
      assert.equal(a.getAttribute("target"), "_blank");
      assert.equal(a.getAttribute("rel"), "noopener noreferrer");
    }
  });

  test("absolutizes relative Canvas links with and without leading slash", () => {
    const { host, links } = render('<a href="/courses/1001/files/123">f</a> <a href="courses/1001/pages/7001">p</a>');
    const hrefs = Array.from(host.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    assert.deepEqual(hrefs, [
      "https://learn.ivey.ca/courses/1001/files/123",
      "https://learn.ivey.ca/courses/1001/pages/7001"
    ]);
    assert.deepEqual(links.map((l) => l.kind), ["file", "page"]);
  });

  test("unsafe links keep their text but lose href", () => {
    const { host, links } = render('<a href="http://insecure.example/">insecure</a><a href="javascript:void(0)">js</a>');
    assert.equal(host.querySelectorAll("a[href]").length, 0);
    assert.match(host.textContent, /insecure/);
    assert.equal(links.length, 0);
  });

  test("extractedLinks are deduplicated and come from sanitized DOM", () => {
    const { links } = render('<a href="/courses/1/assignments/2">A</a><a href="https://learn.ivey.ca/courses/1/assignments/2">A again</a><a href="https://example.com/r">Ext</a>');
    assert.deepEqual(links, [
      { href: "https://learn.ivey.ca/courses/1/assignments/2", text: "A", kind: "assignment", host: "learn.ivey.ca" },
      { href: "https://example.com/r", text: "Ext", kind: "external", host: "example.com" }
    ]);
  });
});

describe("sanitizeDescription — images", () => {
  test("keeps learn.ivey.ca images (absolutized, lazy, no-referrer)", () => {
    const { host } = render('<img src="/courses/1/files/9/preview" alt="Exhibit 1">');
    const img = host.querySelector("img");
    assert.equal(img.getAttribute("src"), "https://learn.ivey.ca/courses/1/files/9/preview");
    assert.equal(img.getAttribute("loading"), "lazy");
    assert.equal(img.getAttribute("referrerpolicy"), "no-referrer");
  });

  test("remote images become plain links (no tracking pixels)", () => {
    const { host, links } = render('<p><img src="https://tracker.example/p.gif" alt="logo"></p>');
    assert.equal(host.querySelector("img"), null);
    const a = host.querySelector("a");
    assert.equal(a.getAttribute("href"), "https://tracker.example/p.gif");
    assert.equal(a.getAttribute("rel"), "noopener noreferrer");
    assert.match(a.textContent, /Image: logo/);
    assert.equal(links.length, 1);
  });

  test("remote image inside a link does not create nested anchors", () => {
    const { host } = render('<a href="https://example.com/"><img src="https://cdn.example/i.png" alt="banner"></a>');
    assert.equal(host.querySelectorAll("a").length, 1);
    assert.equal(host.querySelector("a a"), null);
    assert.match(host.textContent, /Image: banner/);
  });

  test("non-https images are dropped", () => {
    const { host } = render('<img src="http://example.com/a.png"><img src="data:image/png;base64,AAAA" alt="inline">');
    assert.equal(host.querySelector("img"), null);
  });
});

describe("sanitizeDescription — Handoff #006/#007 fixes", () => {
  test("mailto links survive and are extracted as kind=email (P1-1)", () => {
    const { host, links } = render('<p>Questions: <a href="mailto:prof@ivey.ca">prof@ivey.ca</a></p>');
    assert.equal(host.querySelector("a").getAttribute("href"), "mailto:prof@ivey.ca");
    assert.deepEqual(links, [{ href: "mailto:prof@ivey.ca", text: "prof@ivey.ca", kind: "email", host: "" }]);
  });

  test("off-Canvas links expose their real host; Canvas links don't (P2-7③)", () => {
    const { host } = render('<a href="https://learn.ivey.ca.evil.example/x">learn.ivey.ca</a><a href="/courses/1">ok</a>');
    const [ext, canvas] = host.querySelectorAll("a");
    assert.equal(ext.getAttribute("data-td-host"), "learn.ivey.ca.evil.example");
    assert.equal(canvas.hasAttribute("data-td-host"), false);
  });

  test("same-origin session-sensitive image paths are never requested (P2-5)", () => {
    for (const src of ["/logout", "/login/saml", "https://learn.ivey.ca/api/v1/users/self", "/courses/1/masquerade"]) {
      const { host } = render(`<img src="${src}" alt="x">`);
      assert.equal(host.querySelector("img"), null, src);
    }
    assert.ok(render('<img src="/courses/1/files/2/preview">').host.querySelector("img"));
  });
});

describe("sanitizeDescription — synthetic Canvas planner fixture", () => {
  test("planner calendar_event description: no-leading-slash link resolves to learn.ivey.ca", async () => {
    const raw = JSON.parse(await readFile(new URL("./fixtures/planner-items-1001.json", import.meta.url), "utf8"));
    const withDesc = raw.filter((p) => typeof p?.plannable?.description === "string" && p.plannable.description.includes("href"));
    assert.ok(withDesc.length > 0, "fixture should contain linked descriptions");
    for (const p of withDesc) {
      const { host, links } = render(p.plannable.description);
      assert.ok(links.length > 0);
      for (const a of host.querySelectorAll("a[href]")) {
        const u = new URL(a.getAttribute("href"));
        assert.equal(u.protocol, "https:");
        assert.equal(u.hostname, "learn.ivey.ca");
        assert.ok(u.pathname.startsWith("/courses/"));
      }
    }
  });

  test("empty / null descriptions are flagged isEmpty", () => {
    assert.equal(render("").isEmpty, true);
    assert.equal(render(null).isEmpty, true);
    assert.equal(render("<p>   </p><script>x</script>").isEmpty, true);
    assert.equal(render("<p>Read case</p>").isEmpty, false);
  });
});

describe("toPlainText", () => {
  test("strips markup from lockExplanation", () => {
    assert.equal(
      toPlainText('This assignment is locked until <b>Dec 1</b>.<script>alert(1)</script><img src=x onerror=alert(1)>'),
      "This assignment is locked until Dec 1."
    );
    assert.equal(toPlainText(null), "");
  });
});
