/**
 * Tiny DOM builder. Text is ALWAYS set via textContent — this module never touches innerHTML.
 * The only HTML that reaches the page is a DOMPurify DocumentFragment from sanitize.js.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * h("button", { class: "x", attrs: { "aria-label": "Refresh" }, on: { click } }, child, "text")
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  applyProps(el, props);
  append(el, children);
  return el;
}

// Raw-HTML sinks are never settable through h(); text goes through `text`, markup only via sanitize.js.
const FORBIDDEN_PROPS = new Set(["innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc", "innerText", "outerText"]);

function applyProps(el, props) {
  if (!props) return;
  for (const [key, value] of Object.entries(props)) {
    if (FORBIDDEN_PROPS.has(key)) throw new Error(`h(): property "${key}" is not allowed`);
    if (value == null || value === false) continue;
    if (key === "class") el.className = Array.isArray(value) ? value.filter(Boolean).join(" ") : value;
    else if (key === "text") el.textContent = String(value);
    else if (key === "attrs") {
      for (const [a, v] of Object.entries(value)) {
        if (v == null || v === false) continue;
        el.setAttribute(a, v === true ? "" : String(v));
      }
    } else if (key === "dataset") {
      for (const [a, v] of Object.entries(value)) if (v != null) el.dataset[a] = String(v);
    } else if (key === "on") {
      for (const [evt, fn] of Object.entries(value)) if (typeof fn === "function") el.addEventListener(evt, fn);
    } else if (key === "style") {
      for (const [prop, v] of Object.entries(value)) el.style.setProperty(prop, String(v));
    } else {
      el[key] = value;
    }
  }
}

export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === "") continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/**
 * External link that always opens safely. Only https: URLs are accepted, plus mailto:
 * when `allowMailto` is set (mailto links open the mail client, no new tab).
 */
export function extLink(href, props = {}, ...children) {
  const { allowMailto = false, ...rest } = props || {};
  props = rest;
  let safe = "";
  let isMail = false;
  try {
    const u = new URL(String(href || ""));
    if (u.protocol === "https:") safe = u.href;
    else if (allowMailto && u.protocol === "mailto:") {
      safe = u.href;
      isMail = true;
    }
  } catch {
    safe = "";
  }
  if (isMail) {
    return h("a", { ...props, attrs: { ...(props.attrs || {}), href: safe, target: "_blank", rel: "noopener noreferrer" } }, ...children);
  }
  if (!safe) return h("span", { ...props, class: [props.class, "is-disabled"].filter(Boolean).join(" ") }, ...children);
  return h(
    "a",
    { ...props, attrs: { ...(props.attrs || {}), href: safe, target: "_blank", rel: "noopener noreferrer" } },
    ...children
  );
}

// Original minimal line icons (24×24 grid, 1.75 stroke). Paths only — no external assets.
const ICON_PATHS = {
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  refresh: ["M20 11a8 8 0 0 0-14.5-4.5L4 8", "M4 4v4h4", "M4 13a8 8 0 0 0 14.5 4.5L20 16", "M20 20v-4h-4"],
  external: ["M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
  chevronDown: ["M6 9l6 6 6-6"],
  chevronRight: ["M9 6l6 6-6 6"],
  chevronLeft: ["M15 6l-6 6 6 6"],
  list: ["M9 6h11", "M9 12h11", "M9 18h11", "M4.5 6h.01", "M4.5 12h.01", "M4.5 18h.01"],
  calendar: ["M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z", "M4 10h16", "M8 3v4", "M16 3v4"],
  settings: ["M4 7h10", "M18 7h2", "M4 17h4", "M12 17h8", "M16 5v4", "M10 15v4"],
  alert: ["M12 4l9 16H3z", "M12 10v4", "M12 17h.01"],
  lock: ["M6 11h12v9H6z", "M8.5 11V8a3.5 3.5 0 0 1 7 0v3"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 7v5l3 2"],
  users: ["M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M2.5 20a6.5 6.5 0 0 1 13 0", "M16 4.5a3.5 3.5 0 0 1 0 6.5", "M18 14.5a6.5 6.5 0 0 1 3.5 5.5"],
  megaphone: ["M4 10v4h3l7 4V6L7 10z", "M17.5 9.5a3.5 3.5 0 0 1 0 5"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
  inbox: ["M4 13l2.5-7h11L20 13v6H4z", "M4 13h5l1 2h4l1-2h5"],
  sparkle: ["M12 4l1.8 4.6L18.5 10l-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.4z"],
  logIn: ["M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4", "M10 8l4 4-4 4", "M14 12H4"],
  undo: ["M9 14L4 9l5-5", "M4 9h10a6 6 0 0 1 0 12h-3"],
  mail: ["M4 6h16v12H4z", "M4 7l8 6 8-6"],
  history: ["M4 12a8 8 0 1 0 2.4-5.7L4 8.5", "M4 4v4.5h4.5", "M12 8v4l3 2"],
  mapPin: ["M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z", "M12 11h.01"],
  barChart: ["M4 20h16", "M8 16v-5", "M12 16V7", "M16 16v-8"],
  search: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M20 20l-4.2-4.2"],
  download: ["M12 4v11", "M7.5 11.5L12 16l4.5-4.5", "M4 20h16"],
  eye: ["M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
  eyeOff: ["M3 3l18 18", "M10.6 10.6a2 2 0 0 0 2.8 2.8", "M9.9 5.2A10.5 10.5 0 0 1 12 5c6.2 0 10 7 10 7a17.5 17.5 0 0 1-4 4.9", "M6.3 6.3C3.8 8.1 2 12 2 12s3.8 7 10 7a10.4 10.4 0 0 0 5.4-1.5"],
  helpCircle: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M9.5 9.2a2.5 2.5 0 0 1 4.8.8c0 1.6-2.3 2.1-2.3 3.5", "M12 17h.01"],
  folder: ["M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
  file: ["M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z", "M14 3v5h5"],
  copy: ["M9 9h10v11H9z", "M5 15H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1"],
  door: ["M6 21V4h11v17", "M3 21h18", "M13.5 12.5h.01"],
  star: ["M12 3l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8L6.6 19.6l1-6L3.3 9.4l6-.9z"],
  target: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M12 12h.01"],
  messageSquare: ["M4 5h16v11H8l-4 4z"],
  arrowRight: ["M5 12h14", "M13 6l6 6-6 6"],
  x: ["M6 6l12 12", "M18 6L6 18"]
};

export function icon(name, { size = 16, label = null, className = "" } = {}) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", `td-icon ${className}`.trim());
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else {
    svg.setAttribute("aria-hidden", "true");
  }
  for (const d of ICON_PATHS[name] || []) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

/** Original geometric brand mark (no institutional marks): rounded square + check. */
// Pixel mark, same 16x16 grid as the toolbar icon (store/icon-grid.mjs): 1 body, 3 band, 2 check.
const MARK_ROWS = [
  "0111111111111110", "1333333333333331", "1333333333333331", "1111111111111111",
  "1111111111111111", "1111111111112211", "1111111111122211", "1111111111222111",
  "1122111112221111", "1122211122211111", "1112222222111111", "1111222221111111",
  "1111122211111111", "1111111111111111", "1111111111111111", "0111111111111110"
];
const MARK_FILL = { 1: "#0d5245", 2: "#ffffff", 3: "#6fc4ab" };

export function brandMark(size = 20) {
  const svg = document.createElementNS(SVG_NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 16 16", width: String(size), height: String(size), "aria-hidden": "true", class: "td-brandmark", "shape-rendering": "crispEdges" })) svg.setAttribute(k, v);
  MARK_ROWS.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c === "0") return;
      const r = document.createElementNS(SVG_NS, "rect");
      for (const [k, v] of Object.entries({ x: String(x), y: String(y), width: "1", height: "1", fill: MARK_FILL[c] })) r.setAttribute(k, v);
      svg.append(r);
    });
  });
  return svg;
}

/** Preserve keyboard focus (and text input caret position) across full re-renders using data-focus-key. */
export function captureFocus() {
  const el = document.activeElement;
  const key = el && el.dataset ? el.dataset.focusKey || null : null;
  if (!key) return null;
  const hasSelection = typeof el.selectionStart === "number" && typeof el.selectionEnd === "number";
  return {
    key,
    start: hasSelection ? el.selectionStart : null,
    end: hasSelection ? el.selectionEnd : null
  };
}

export function restoreFocus(saved) {
  if (!saved) return;
  const key = typeof saved === "string" ? saved : saved.key;
  if (!key) return;
  const el = document.querySelector(`[data-focus-key="${CSS.escape(key)}"]`);
  if (!el || typeof el.focus !== "function") return;
  el.focus({ preventScroll: true });
  if (typeof saved === "object" && saved.start !== null && typeof el.setSelectionRange === "function") {
    try {
      el.setSelectionRange(saved.start, saved.end ?? saved.start);
    } catch {
      // Ignore input types that do not support selection ranges
    }
  }
}

/** Preserve inner scroll positions ([data-scroll-key]) across full re-renders. */
export function captureScroll() {
  const out = new Map();
  for (const el of document.querySelectorAll("[data-scroll-key]")) {
    if (el.scrollTop) out.set(el.dataset.scrollKey, el.scrollTop);
  }
  return out;
}

export function restoreScroll(map) {
  if (!map || !map.size) return;
  for (const el of document.querySelectorAll("[data-scroll-key]")) {
    const top = map.get(el.dataset.scrollKey);
    if (top) el.scrollTop = top;
  }
}
