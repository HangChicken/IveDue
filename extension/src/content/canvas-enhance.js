/**
 * IveDue content script for https://learn.ivey.ca/*
 * - Dark mode, Global Navigation "More" fold, Breakout Rooms connect prompt, hover prefetch.
 * - No innerHTML, no network requests of its own, never submits anything.
 */
(function () {
  "use strict";

  if (window.__IVEDUE_ENHANCE_LOADED__) return;
  window.__IVEDUE_ENHANCE_LOADED__ = true;

  var KEYS = {
    dark: "prefs.canvasDarkMode",
    sidebar: "prefs.canvasSidebarDeclutter",
    breakout: "prefs.canvasBreakoutHelper",
    darkFrom: "prefs.canvasDarkFrom",
    darkTo: "prefs.canvasDarkTo",
    tone: "prefs.canvasDarkTone"
  };
  var MIRROR_KEY = "ivedue:prefs"; // page-origin copy so the first paint is already dark (no white flash)
  var CORE_NAV_RE = /^(account|dashboard|courses|groups|calendar|inbox|breakout(\s*rooms?)?)$/i;
  var BREAKOUT_HREF_RE = /external_tools\/735\b|breakout-rooms-735/i;

  var prefs = { dark: "auto", darkFrom: "19:00", darkTo: "07:00", tone: "dark", sidebar: true, breakout: true };
  var ui = { sidebarExpanded: false, roomsGranted: null, roomsAsked: false, status: "" };

  try {
    var mirrored = JSON.parse(window.localStorage.getItem(MIRROR_KEY) || "null");
    if (mirrored && typeof mirrored === "object") Object.assign(prefs, mirrored);
  } catch (_e) {
    // localStorage blocked: fall back to the async read below
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    for (var k in attrs || {}) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = String(v);
      else node.setAttribute(k, v === true ? "" : String(v));
    }
    (children || []).forEach(function (ch) {
      if (ch) node.appendChild(typeof ch === "string" ? document.createTextNode(ch) : ch);
    });
    return node;
  }

  function sendMessage(msg) {
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage(msg, function (res) {
          resolve(chrome.runtime.lastError ? null : res);
        });
      } catch (_e) {
        resolve(null);
      }
    });
  }

  // ---- Dark mode ----
  var systemDark = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function darkOn() {
    if (document.querySelector('meta[name="darkreader"]')) return false; // Dark Reader already handles this site
    if (typeof window.__ivedueDarkOn === "function") {
      return window.__ivedueDarkOn(prefs.dark, prefs.darkFrom, prefs.darkTo, new Date(), systemDark && systemDark.matches);
    }
    return prefs.dark === "on" || (prefs.dark === "auto" && Boolean(systemDark && systemDark.matches));
  }

  var scheduleTimer = null;

  function applyDarkMode() {
    // Scheduled mode re-checks once a minute so it flips at the set time without a reload.
    if (prefs.dark === "schedule" && !scheduleTimer) scheduleTimer = setInterval(applyDarkMode, 60000);
    if (prefs.dark !== "schedule" && scheduleTimer) {
      clearInterval(scheduleTimer);
      scheduleTimer = null;
    }
    var on = darkOn();
    document.documentElement.setAttribute("data-ivedue-dark", on ? "on" : "off");
    document.documentElement.setAttribute("data-ivedue-tone", prefs.tone === "dim" ? "dim" : "dark");
    if (on && document.body) queueSweep(document.body);
  }

  // Canvas mixes old pages with InstUI widgets whose class names are generated, so a selector list
  // always misses some. After paint, mark anything still near-white (or with near-black text).
  var SWEEP_SKIP = "#header,#header *,img,video,canvas,iframe,svg,picture,.tox,.tox *,.ic-avatar,.ic-avatar *,.ivedue-bo-bar,.ivedue-bo-bar *,.ic-DashboardCard__header_hero";
  var sweepQueue = [];
  var sweepScheduled = false;

  function luminance(color) {
    var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(color || "");
    if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return null;
    return (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255;
  }

  function sweepNode(node) {
    if (node.nodeType !== 1 || node.matches(SWEEP_SKIP)) return;
    var cs = window.getComputedStyle(node);
    var bg = luminance(cs.backgroundColor);
    if (bg !== null && bg > 0.82 && cs.backgroundImage === "none") node.setAttribute("data-ivedue-surface", "");
    var fg = luminance(cs.color);
    if (fg !== null && fg < 0.35) node.setAttribute("data-ivedue-ink", "");
    var line = luminance(cs.borderTopColor);
    if (line !== null && line > 0.7 && cs.borderTopStyle !== "none" && parseFloat(cs.borderTopWidth) > 0) node.setAttribute("data-ivedue-line", "");
  }

  function runSweep() {
    sweepScheduled = false;
    if (document.documentElement.getAttribute("data-ivedue-dark") !== "on") return (sweepQueue = []);
    var roots = sweepQueue.splice(0);
    for (var i = 0; i < roots.length; i += 1) {
      if (!roots[i].isConnected) continue;
      sweepNode(roots[i]);
      var all = roots[i].getElementsByTagName("*");
      for (var j = 0; j < all.length; j += 1) sweepNode(all[j]);
    }
  }

  function queueSweep(root) {
    sweepQueue.push(root);
    if (sweepScheduled) return;
    sweepScheduled = true;
    if (window.requestIdleCallback) window.requestIdleCallback(runSweep, { timeout: 500 });
    else window.setTimeout(runSweep, 200);
  }
  if (systemDark && systemDark.addEventListener) systemDark.addEventListener("change", applyDarkMode);

  // ---- Global Navigation: fold secondary tools behind "More" ----
  function navText(li) {
    var t = li.querySelector(".menu-item__text");
    var link = li.querySelector("a, button");
    return String((t && t.textContent) || (link && (link.getAttribute("aria-label") || link.textContent)) || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function applySidebar() {
    var root = document.documentElement;
    root.setAttribute("data-ivedue-sidebar", prefs.sidebar ? "on" : "off");
    root.setAttribute("data-ivedue-sidebar-expanded", ui.sidebarExpanded ? "on" : "off");
    var menu = document.getElementById("menu");
    if (!menu) return;

    var more = menu.querySelector("#ivedue-sidebar-more-li");
    var count = 0;
    Array.prototype.forEach.call(menu.children, function (li) {
      if (li === more || li.tagName !== "LI") return;
      var link = li.querySelector("a, button");
      if (!link) return;
      var href = link.getAttribute("href") || "";
      var textEl = li.querySelector(".menu-item__text");
      if (textEl && BREAKOUT_HREF_RE.test(href) && /breakout\s+rooms/i.test(textEl.textContent)) textEl.textContent = "Breakout";
      var core =
        CORE_NAV_RE.test(navText(li)) ||
        BREAKOUT_HREF_RE.test(href) ||
        li.classList.contains("ic-app-header__menu-list-item--active");
      var secondary = prefs.sidebar && !core;
      li.classList.toggle("ivedue-nav-secondary", secondary);
      if (secondary) count += 1;
    });

    if (!prefs.sidebar || count === 0) {
      if (more) more.remove();
      return;
    }
    if (!more) {
      more = el("li", { id: "ivedue-sidebar-more-li", class: "ivedue-sidebar-more-li" }, [
        el("button", { class: "ivedue-sidebar-more-btn", type: "button" })
      ]);
      more.firstChild.addEventListener("click", function () {
        ui.sidebarExpanded = !ui.sidebarExpanded;
        applySidebar();
      });
    }
    if (menu.lastElementChild !== more) menu.appendChild(more);
    var btn = more.firstChild;
    var long = ui.sidebarExpanded ? "Less" : "More (" + count + ")";
    var short = ui.sidebarExpanded ? "Less" : "+" + count;
    if (btn.getAttribute("data-label") !== long) {
      btn.setAttribute("data-label", long);
      btn.textContent = "";
      btn.appendChild(el("span", { class: "ivedue-more-long", text: long }));
      btn.appendChild(el("span", { class: "ivedue-more-short", text: short, "aria-hidden": "true" }));
    }
    btn.setAttribute("aria-expanded", ui.sidebarExpanded ? "true" : "false");
    btn.setAttribute("aria-label", ui.sidebarExpanded ? "Show fewer tools" : "Show " + count + " more tools");
  }

  // ---- Breakout Rooms: one-time connect prompt (the finder itself runs inside the tool) ----
  function isBreakoutPage() {
    return BREAKOUT_HREF_RE.test(window.location.href);
  }

  function renderBreakoutPrompt() {
    var existing = document.getElementById("ivedue-bo-bar");
    var dismissed = false;
    try {
      dismissed = window.sessionStorage.getItem("ivedue:bo-dismissed") === "1";
    } catch (_e) {}
    if (!prefs.breakout || !isBreakoutPage() || ui.roomsGranted !== false || dismissed) {
      if (existing) existing.remove();
      return;
    }
    var mount = document.getElementById("content") || document.querySelector("main");
    if (!mount) return;

    var connect = el("button", { class: "ivedue-bo-btn ivedue-bo-btn--primary", type: "button", text: "Connect Breakout Rooms" });
    connect.addEventListener("click", function () {
      // No await before sendMessage: Chrome needs this click to show its permission prompt.
      sendMessage({ type: "requestRoomsAccess" }).then(function (res) {
        if (res && res.granted) {
          window.location.reload();
        } else {
          ui.status = "Not connected. You can connect later from this page.";
          renderBreakoutPrompt();
        }
      });
    });
    var later = el("button", { class: "ivedue-bo-btn", type: "button", text: "Not now" });
    later.addEventListener("click", function () {
      try {
        window.sessionStorage.setItem("ivedue:bo-dismissed", "1");
      } catch (_e) {}
      renderBreakoutPrompt();
    });

    var bar = el("section", { id: "ivedue-bo-bar", class: "ivedue-bo-bar", "aria-label": "IveDue room finder" }, [
      el("div", { class: "ivedue-bo-copy" }, [
        el("strong", { text: "See two weeks of free rooms next to your classes." }),
        el("span", {
          class: "ivedue-bo-sub",
          text: ui.status || "IveDue needs one-time access to the room booking tool. It books only when you press Book and confirm."
        })
      ]),
      el("div", { class: "ivedue-bo-actions" }, [connect, later])
    ]);
    if (existing) existing.replaceWith(bar);
    else mount.insertBefore(bar, mount.firstChild);
  }

  function refreshBreakout() {
    if (!prefs.breakout || !isBreakoutPage()) return renderBreakoutPrompt();
    if (ui.roomsAsked) return renderBreakoutPrompt();
    ui.roomsAsked = true;
    sendMessage({ type: "roomsAccess" }).then(function (res) {
      ui.roomsGranted = Boolean(res && res.granted);
      document.documentElement.setAttribute("data-ivedue-rooms", ui.roomsGranted ? "on" : "off");
      renderBreakoutPrompt();
    });
  }

  // ---- Faster navigation: prefetch list pages on hover (documents only, no page scripts run) ----
  function addPrefetchRules() {
    if (!window.HTMLScriptElement || !HTMLScriptElement.supports || !HTMLScriptElement.supports("speculationrules")) return;
    if (document.getElementById("ivedue-prefetch")) return;
    // Only index/list pages: opening a specific page or file can count as "viewed" in Canvas.
    var rules = {
      prefetch: [
        {
          where: {
            and: [
              {
                href_matches: [
                  "/",
                  "/courses",
                  "/calendar",
                  "/conversations",
                  "/groups",
                  "/grades",
                  "/courses/:id",
                  "/courses/:id/(modules|assignments|grades|announcements|files|discussion_topics|users|quizzes)",
                  "/courses/:id/assignments/syllabus"
                ]
              },
              { not: { selector_matches: "[target=_blank], [data-method], [download]" } }
            ]
          },
          eagerness: "moderate"
        }
      ]
    };
    var s = document.createElement("script");
    s.type = "speculationrules";
    s.id = "ivedue-prefetch";
    s.textContent = JSON.stringify(rules);
    (document.head || document.documentElement).appendChild(s);
  }

  function applyAll() {
    applyDarkMode();
    applySidebar();
    refreshBreakout();
  }

  function readPrefs(raw) {
    raw = raw || {};
    if (raw[KEYS.dark] !== undefined) prefs.dark = raw[KEYS.dark] || "auto";
    if (typeof raw[KEYS.sidebar] === "boolean") prefs.sidebar = raw[KEYS.sidebar];
    if (typeof raw[KEYS.breakout] === "boolean") prefs.breakout = raw[KEYS.breakout];
    if (typeof raw[KEYS.darkFrom] === "string") prefs.darkFrom = raw[KEYS.darkFrom];
    if (typeof raw[KEYS.darkTo] === "string") prefs.darkTo = raw[KEYS.darkTo];
    if (raw[KEYS.tone] === "dim" || raw[KEYS.tone] === "dark") prefs.tone = raw[KEYS.tone];
    try {
      window.localStorage.setItem(MIRROR_KEY, JSON.stringify(prefs));
    } catch (_e) {}
  }

  // Boot: mirrored prefs paint immediately; storage (prefs only, a few bytes) confirms them.
  applyDarkMode();
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(Object.keys(KEYS).map(function (k) { return KEYS[k]; }), function (raw) {
      readPrefs(raw);
      if (document.readyState === "loading") applyDarkMode();
      else applyAll();
    });
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== "local") return;
      var relevant = false;
      for (var key in KEYS) if (KEYS[key] in changes) relevant = true;
      if (!relevant) return;
      var patch = {};
      for (var k in changes) patch[k] = changes[k].newValue;
      readPrefs(patch);
      applyAll();
    });
  }

  function onReady() {
    applyAll();

    addPrefetchRules();
    if (typeof MutationObserver === "function") {
      new MutationObserver(function (records) {
        if (document.documentElement.getAttribute("data-ivedue-dark") !== "on") return;
        for (var i = 0; i < records.length; i += 1) {
          var added = records[i].addedNodes;
          for (var j = 0; j < added.length; j += 1) if (added[j].nodeType === 1) queueSweep(added[j]);
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
    // Canvas re-renders the nav after load in some views; watch only the menu, not the whole page.
    var menu = document.getElementById("menu");
    if (menu && typeof MutationObserver === "function") {
      var pending = false;
      new MutationObserver(function () {
        if (pending) return;
        pending = true;
        setTimeout(function () {
          pending = false;
          applySidebar();
        }, 100);
      }).observe(menu, { childList: true });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onReady);
  else onReady();
})();
