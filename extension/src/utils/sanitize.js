/**
 * UI-layer HTML sanitization for Canvas `descriptionRawHtml` (AGENTS.md v1.1 §2.5).
 *
 * Pipeline (render time only — the Service Worker has no DOM):
 *   1. DOMPurify strict allowlist → DocumentFragment (never a string re-parsed via innerHTML,
 *      which avoids mutation-XSS round trips).
 *   2. Post-pass on the sanitized fragment:
 *      - every `a[href]` is absolutized with `new URL(href, "https://learn.ivey.ca/")`
 *        (handles `/courses/..`, `courses/..` with NO leading slash, `../`, `?x`, `//host`);
 *        only `https:` and `mailto:` survive, anything else loses its href (text is kept);
 *      - every surviving link gets `target="_blank" rel="noopener noreferrer"`;
 *      - `<img>` from `learn.ivey.ca` is kept (lazy, no-referrer); any other remote image is
 *        replaced by a plain link (no tracking pixels); non-https images are dropped.
 *   3. `extractedLinks` is derived from the sanitized DOM, never from raw HTML.
 *
 * `createSanitizer(win)` takes a Window so Node tests can inject a jsdom window.
 */

import createDOMPurify from "../../vendor/purify.es.mjs";

export const CANVAS_BASE_URL = "https://learn.ivey.ca/";
export const CANVAS_HOST = "learn.ivey.ca";

export const ALLOWED_TAGS = Object.freeze([
  "a", "abbr", "b", "blockquote", "br", "caption", "code", "col", "colgroup", "dd", "del",
  "div", "dl", "dt", "em", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr",
  "i", "img", "ins", "kbd", "li", "mark", "ol", "p", "pre", "q", "s", "small", "span",
  "strike", "strong", "sub", "sup", "table", "tbody", "td", "tfoot", "th", "thead", "tr",
  "u", "ul"
]);

export const ALLOWED_ATTR = Object.freeze([
  "href", "src", "alt", "title", "colspan", "rowspan", "scope", "start", "reversed"
]);

export const FORBID_TAGS = Object.freeze([
  "style", "iframe", "frame", "frameset", "form", "input", "button", "select", "textarea",
  "object", "embed", "applet", "svg", "math", "base", "meta", "link", "script", "noscript",
  "template", "video", "audio", "source", "track", "canvas", "portal"
]);

export const FORBID_ATTR = Object.freeze([
  "style", "class", "id", "name", "srcset", "formaction", "action", "background", "ping",
  "target", "rel", "xlink:href"
]);

const PURIFY_CONFIG = Object.freeze({
  ALLOWED_TAGS: [...ALLOWED_TAGS],
  ALLOWED_ATTR: [...ALLOWED_ATTR],
  FORBID_TAGS: [...FORBID_TAGS],
  FORBID_ATTR: [...FORBID_ATTR],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  ALLOW_UNKNOWN_PROTOCOLS: false,
  ALLOW_SELF_CLOSE_IN_ATTR: false,
  SAFE_FOR_TEMPLATES: false,
  WHOLE_DOCUMENT: false,
  KEEP_CONTENT: true,
  SANITIZE_DOM: true,
  SANITIZE_NAMED_PROPS: true,
  RETURN_DOM_FRAGMENT: true
});

const TEXT_ONLY_CONFIG = Object.freeze({
  ALLOWED_TAGS: [],
  ALLOWED_ATTR: [],
  KEEP_CONTENT: true,
  RETURN_DOM_FRAGMENT: true
});

/**
 * Resolve any Canvas-ish URL against https://learn.ivey.ca/ and enforce the protocol allowlist.
 * Returns "" when the URL is unusable or not `https:` / `mailto:` (or `https:` only for images).
 */
export function toSafeUrl(rawUrl, { allowMailto = true, base = CANVAS_BASE_URL } = {}) {
  if (typeof rawUrl !== "string") return "";
  // Strip ASCII control chars & whitespace that browsers ignore inside schemes (java\tscript:)
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!cleaned) return "";
  let parsed;
  try {
    parsed = new URL(cleaned, base);
  } catch {
    return "";
  }
  if (parsed.protocol === "https:") {
    if (!parsed.hostname) return "";
    if (parsed.username || parsed.password) return "";
    return parsed.href;
  }
  if (allowMailto && parsed.protocol === "mailto:") return parsed.href;
  return "";
}

// Same-origin image paths that must never be auto-requested with the user's cookies.
const SESSION_SENSITIVE_IMG_PATH = /^\/(?:login|logout|api)(?:\/|$|\?)|\/(?:logout|login|masquerade)(?:\/|$)/i;

function classifyLink(href) {
  if (href.startsWith("mailto:")) return "email";
  let u;
  try {
    u = new URL(href);
  } catch {
    return "external";
  }
  if (u.hostname !== CANVAS_HOST) return "external";
  if (/\/files\//.test(u.pathname)) return "file";
  if (/\/pages\//.test(u.pathname)) return "page";
  if (/\/assignments\//.test(u.pathname)) return "assignment";
  if (/\/(quizzes|external_tools)\//.test(u.pathname)) return "tool";
  if (/\/modules/.test(u.pathname)) return "module";
  return "canvas";
}

function imageLabel(alt, src) {
  const a = (alt || "").trim();
  if (a) return `Image: ${a}`;
  try {
    const last = new URL(src).pathname.split("/").filter(Boolean).pop();
    return last ? `Image: ${decodeURIComponent(last)}` : "Image";
  } catch {
    return "Image";
  }
}

function setLinkAttrs(a, href) {
  a.setAttribute("href", href);
  a.setAttribute("target", "_blank");
  a.setAttribute("rel", "noopener noreferrer");
  a.setAttribute("referrerpolicy", "no-referrer");
}

export function createSanitizer(win = globalThis.window) {
  if (!win || !win.document) {
    throw new Error("createSanitizer requires a Window with a document");
  }
  const purify = createDOMPurify(win);
  if (!purify.isSupported) {
    throw new Error("DOMPurify is not supported in this environment");
  }
  const doc = win.document;

  /**
   * Sanitize raw Canvas HTML.
   * @returns {{ fragment: DocumentFragment, links: Array<{href:string,text:string,kind:string}>, isEmpty: boolean }}
   */
  function sanitizeDescription(rawHtml) {
    const html = typeof rawHtml === "string" ? rawHtml : "";
    const fragment = html ? purify.sanitize(html, PURIFY_CONFIG) : doc.createDocumentFragment();

    // --- Links: absolutize + protocol allowlist + target/rel ---
    for (const a of Array.from(fragment.querySelectorAll("a"))) {
      const raw = a.getAttribute("href");
      const safe = raw == null ? "" : toSafeUrl(raw);
      if (!safe) {
        a.removeAttribute("href");
        if (raw != null) a.setAttribute("title", "Link removed (unsupported or insecure address)");
        continue;
      }
      setLinkAttrs(a, safe);
      // Show the real destination for off-Canvas links ("learn.ivey.ca" text pointing elsewhere).
      if (safe.startsWith("https:")) {
        const host = new URL(safe).hostname;
        if (host !== CANVAS_HOST) a.setAttribute("data-td-host", host);
      }
    }

    // --- Images: keep learn.ivey.ca only; others become links; non-https dropped ---
    for (const img of Array.from(fragment.querySelectorAll("img"))) {
      const src = toSafeUrl(img.getAttribute("src") || "", { allowMailto: false });
      const alt = img.getAttribute("alt") || "";
      if (!src) {
        if (alt.trim()) img.replaceWith(doc.createTextNode(`[${imageLabel(alt, "")}]`));
        else img.remove();
        continue;
      }
      const srcUrl = new URL(src);
      const host = srcUrl.hostname;
      if (host === CANVAS_HOST && SESSION_SENSITIVE_IMG_PATH.test(srcUrl.pathname)) {
        img.replaceWith(doc.createTextNode(`[${imageLabel(alt, "")}]`));
        continue;
      }
      if (host === CANVAS_HOST) {
        img.setAttribute("src", src);
        img.setAttribute("loading", "lazy");
        img.setAttribute("decoding", "async");
        img.setAttribute("referrerpolicy", "no-referrer");
        continue;
      }
      if (img.closest("a")) {
        // Avoid nested anchors: parent link already leads somewhere.
        img.replaceWith(doc.createTextNode(`[${imageLabel(alt, src)}]`));
        continue;
      }
      const link = doc.createElement("a");
      setLinkAttrs(link, src);
      link.setAttribute("data-td-remote-image", "");
      link.setAttribute("data-td-host", host);
      link.textContent = imageLabel(alt, src);
      img.replaceWith(link);
    }

    // --- extractedLinks from the sanitized DOM ---
    const seen = new Set();
    const links = [];
    for (const a of Array.from(fragment.querySelectorAll("a[href]"))) {
      const href = a.getAttribute("href");
      if (!href || seen.has(href)) continue;
      seen.add(href);
      const text = (a.textContent || "").replace(/\s+/g, " ").trim() || href;
      let host = "";
      if (href.startsWith("https:")) host = new URL(href).hostname;
      links.push({ href, text, kind: classifyLink(href), host });
    }

    const isEmpty =
      !(fragment.textContent || "").trim() && !fragment.querySelector("img");

    return { fragment, links, isEmpty };
  }

  /** Strip all markup and return plain text (for lockExplanation etc.). */
  function toPlainText(rawHtml) {
    if (typeof rawHtml !== "string" || !rawHtml) return "";
    const frag = purify.sanitize(rawHtml, TEXT_ONLY_CONFIG);
    return (frag.textContent || "").replace(/\s+/g, " ").trim();
  }

  return { sanitizeDescription, toPlainText, purify };
}

let defaultSanitizer = null;

/** Lazily-created sanitizer bound to the extension page's own window. */
export function getSanitizer() {
  if (!defaultSanitizer) defaultSanitizer = createSanitizer(globalThis.window);
  return defaultSanitizer;
}
