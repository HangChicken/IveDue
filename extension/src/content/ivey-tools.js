// IveDue — Ivey's own tool pages inside Learn (apps2.ivey.ca/lti/*: Breakout Rooms, Course Outline,
// Session Summary). Registered only after the user connects. Follows IveDue's dark setting, and on a
// Course Outline reads the "% of Grade" table so Grades can count Class Contribution. Reads only.
(function () {
  "use strict";
  if (window.__IVEDUE_IVEY_TOOLS__) return;
  window.__IVEDUE_IVEY_TOOLS__ = true;

  /** Course number like "9084-2" (section) from the outline heading or page text. */
  function outlineCode(root) {
    const heads = Array.from(root.querySelectorAll("h1, h2, h3, title")).map((n) => n.textContent || "");
    for (const t of heads.concat([root.body ? root.body.textContent.slice(0, 2000) : ""])) {
      const m = /\b(\d{4})[‐-](\d)\b/.exec(t); // outlines use U+2010 or "-"
      if (m) return m[1] + "-" + m[2];
    }
    return null;
  }

  /** Rows of the first table that has a "% of Grade" (or weight) column and adds up to ~100%. */
  function parseOutline(root) {
    for (const table of root.querySelectorAll("table")) {
      const rows = Array.from(table.rows || []);
      if (rows.length < 2) continue;
      const head = Array.from(rows[0].cells).map((c) => (c.textContent || "").trim());
      const pct = head.findIndex((t) => /%|weight/i.test(t));
      if (pct < 1) continue;
      const type = head.findIndex((t) => /^type$/i.test(t));
      const desc = head.findIndex((t) => /description/i.test(t));
      const components = [];
      for (const row of rows.slice(1)) {
        const cells = Array.from(row.cells).map((c) => (c.textContent || "").replace(/\s+/g, " ").trim());
        const m = /(\d+(?:\.\d+)?)\s*%/.exec(cells[pct] || "");
        if (!m || /^total/i.test(cells[0] || "")) continue;
        components.push({
          name: cells[0] || "",
          description: desc >= 0 ? cells[desc] || "" : "",
          type: type >= 0 ? cells[type] || "" : "",
          percent: Number(m[1])
        });
      }
      const sum = components.reduce((n, c) => n + c.percent, 0);
      if (components.length && sum >= 95 && sum <= 105) {
        const contribution = components
          .filter((c) => /contribution|participation/i.test(c.name + " " + c.description + " " + c.type))
          .reduce((n, c) => n + c.percent, 0);
        return { components, contribution };
      }
    }
    return null;
  }

  window.__IVEDUE_OUTLINE_TEST__ = { parseOutline, outlineCode };

  if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) return;

  const DARK_KEYS = ["prefs.canvasDarkMode", "prefs.canvasDarkFrom", "prefs.canvasDarkTo", "prefs.canvasDarkTone"];
  const prefs = {};
  const SKIP = "img,video,canvas,iframe,svg,picture,#ivedue-rooms,#ivedue-rooms *,#selectRoom td";

  function applyTheme() {
    const system = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const mode = prefs["prefs.canvasDarkMode"] || "auto";
    const on = typeof window.__ivedueDarkOn === "function"
      ? window.__ivedueDarkOn(mode, prefs["prefs.canvasDarkFrom"], prefs["prefs.canvasDarkTo"], new Date(), system)
      : mode === "on" || (mode === "auto" && system);
    document.documentElement.setAttribute("data-ivedue-dark", on ? "on" : "off");
    document.documentElement.setAttribute("data-ivedue-tone", prefs["prefs.canvasDarkTone"] === "dim" ? "dim" : "dark");
    if (on && document.body && typeof window.__ivedueQueueSweep === "function") window.__ivedueQueueSweep(document.body, SKIP);
  }

  chrome.storage.local.get(DARK_KEYS, (raw) => {
    Object.assign(prefs, raw || {});
    applyTheme();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !DARK_KEYS.some((k) => k in changes)) return;
    for (const k of DARK_KEYS) if (k in changes) prefs[k] = changes[k].newValue;
    applyTheme();
  });
  new MutationObserver((records) => {
    if (document.documentElement.getAttribute("data-ivedue-dark") !== "on" || typeof window.__ivedueQueueSweep !== "function") return;
    for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) window.__ivedueQueueSweep(n, SKIP);
  }).observe(document.documentElement, { childList: true, subtree: true });

  if (/\/lti\/CourseOutline\//i.test(location.pathname)) {
    const parsed = parseOutline(document);
    const code = outlineCode(document);
    if (parsed && code) {
      const msg = { type: "saveOutlineWeights", courseCode: code, components: parsed.components, contribution: parsed.contribution };
      // Right after install the course list may not have synced yet; try a few more times.
      const send = (left) =>
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) return;
          if (res && res.error === "No matching course" && left > 0) setTimeout(() => send(left - 1), 5000);
        });
      send(3);
    }
  }
})();
