// IveDue — one rule for "is dark mode on right now", shared by the Learn and Breakout tool scripts.
// mode: "off" | "auto" (follow system) | "schedule" (from..to, local time, may cross midnight) | "on"
(function (root) {
  "use strict";
  function minutes(hhmm, fallback) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return fallback;
    return Number(m[1]) * 60 + Number(m[2]);
  }
  root.__ivedueDarkOn = function (mode, from, to, now, systemDark) {
    if (mode === "on") return true;
    if (mode === "off") return false;
    if (mode === "schedule") {
      var start = minutes(from, 19 * 60);
      var end = minutes(to, 7 * 60);
      var t = now.getHours() * 60 + now.getMinutes();
      if (start === end) return true;
      return start < end ? t >= start && t < end : t >= start || t < end;
    }
    return Boolean(systemDark);
  };

  // Canvas and Ivey's tools mix old pages with widgets whose class names are generated, so a selector
  // list always misses some. After paint, mark anything still near-white (or with near-black text);
  // the dark stylesheets restyle [data-ivedue-surface|ink|line].
  var queue = [];
  var scheduled = false;
  function luminance(color) {
    var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(color || "");
    if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return null;
    return (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255;
  }
  function sweepNode(node, skip) {
    if (node.nodeType !== 1 || node.matches(skip)) return;
    var cs = root.getComputedStyle(node);
    var bg = luminance(cs.backgroundColor);
    if (bg !== null && bg > 0.82 && cs.backgroundImage === "none") node.setAttribute("data-ivedue-surface", "");
    var fg = luminance(cs.color);
    if (fg !== null && fg < 0.35) node.setAttribute("data-ivedue-ink", "");
    var line = luminance(cs.borderTopColor);
    if (line !== null && line > 0.7 && cs.borderTopStyle !== "none" && parseFloat(cs.borderTopWidth) > 0) node.setAttribute("data-ivedue-line", "");
  }
  function run() {
    scheduled = false;
    var jobs = queue.splice(0);
    if (root.document.documentElement.getAttribute("data-ivedue-dark") !== "on") return;
    for (var i = 0; i < jobs.length; i += 1) {
      var r = jobs[i].root;
      if (!r.isConnected) continue;
      sweepNode(r, jobs[i].skip);
      var all = r.getElementsByTagName("*");
      for (var j = 0; j < all.length; j += 1) sweepNode(all[j], jobs[i].skip);
    }
  }
  root.__ivedueQueueSweep = function (node, skip) {
    queue.push({ root: node, skip: skip || "img,video,canvas,iframe,svg,picture" });
    if (scheduled) return;
    scheduled = true;
    if (root.requestIdleCallback) root.requestIdleCallback(run, { timeout: 500 });
    else root.setTimeout(run, 200);
  };
})(typeof window !== "undefined" ? window : globalThis);
