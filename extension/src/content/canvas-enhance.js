/**
 * IveDue Content Script for https://learn.ivey.ca/*
 *
 * Strictly read-only & non-destructive:
 * - No innerHTML anywhere (document.createElement + textContent only)
 * - No external network requests (reads synced data cached in chrome.storage.local)
 * - Dark mode, Global Nav declutter & labels, and Breakout Rooms smart 2h-gap assistant
 */
(function () {
  "use strict";

  if (window.__IVEDUE_ENHANCE_LOADED__) return;
  window.__IVEDUE_ENHANCE_LOADED__ = true;

  var STORAGE_KEYS = {
    CANVAS_DARK_MODE: "prefs.canvasDarkMode",
    CANVAS_SIDEBAR_DECLUTTER: "prefs.canvasSidebarDeclutter",
    CANVAS_BREAKOUT_HELPER: "prefs.canvasBreakoutHelper",
    FAVORITE_ROOMS: "prefs.favoriteRooms",
    DISPLAY_TIME_ZONE: "prefs.displayTimeZone",
    ENABLED_COURSE_IDS: "prefs.enabledCourseIds",
    COURSE_OVERRIDES: "prefs.courseOverrides",
    CATALOG_COURSES: "catalog.courses",
    TERM_DUES: "term.dues",
    TERM_ROOM_BOOKINGS: "term.roomBookings"
  };

  var DEFAULT_TIME_ZONE = "America/Toronto";
  var CORE_NAV_RE = /^(account|dashboard|courses|groups|calendar|inbox|breakout\s*rooms?)$/i;
  var LABELS_MAP = [
    { re: /breakout\s*room/i, label: "Breakout" },
    { re: /^account$/i, label: "Account" },
    { re: /^dashboard$/i, label: "Dashboard" },
    { re: /^courses$/i, label: "Courses" },
    { re: /^groups$/i, label: "Groups" },
    { re: /^calendar$/i, label: "Calendar" },
    { re: /^inbox$/i, label: "Inbox" },
    { re: /^history$/i, label: "History" },
    { re: /^help$/i, label: "Help" },
    { re: /^studio$/i, label: "Studio" },
    { re: /^commons$/i, label: "Commons" }
  ];

  var state = {
    canvasDarkMode: "auto",
    sidebarDeclutter: true,
    breakoutHelper: true,
    favoriteRooms: ["1231", "1237"],
    timeZone: DEFAULT_TIME_ZONE,
    courses: [],
    enabledCourseIds: null,
    courseOverrides: {},
    dues: [],
    roomBookings: []
  };

  var uiState = {
    sidebarExpanded: false,
    breakoutCollapsed: false,
    selectedDateKey: null,
    selectedHour: 13,
    selectedDuration: 2,
    roomInput: "1231",
    noteInput: "",
    floorFilter: "all",
    highlight2h: true,
    statusText: ""
  };

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = String(v);
        else node.setAttribute(k, v === true ? "" : String(v));
      }
    }
    if (children) {
      for (var i = 0; i < children.length; i += 1) {
        var ch = children[i];
        if (ch == null || ch === false) continue;
        node.appendChild(typeof ch === "string" ? document.createTextNode(ch) : ch);
      }
    }
    return node;
  }

  function resolveTimeZone(pref) {
    var tz = pref || DEFAULT_TIME_ZONE;
    if (tz === "system") {
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIME_ZONE;
      } catch (_e) {
        tz = DEFAULT_TIME_ZONE;
      }
    }
    try {
      new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
      return tz;
    } catch (_e2) {
      return DEFAULT_TIME_ZONE;
    }
  }

  function getPartsInTz(dateOrIso, timeZone) {
    var d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
    if (Number.isNaN(d.getTime())) return null;
    var tz = resolveTimeZone(timeZone);
    var parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(d);
    var map = {};
    for (var i = 0; i < parts.length; i += 1) {
      if (parts[i].type !== "literal") map[parts[i].type] = parts[i].value;
    }
    var y = Number(map.year);
    var m = Number(map.month);
    var day = Number(map.day);
    var hour = Number(map.hour) % 24;
    var minute = Number(map.minute);
    return {
      year: y,
      month: m,
      day: day,
      hour: hour,
      minute: minute,
      dateKey:
        String(y).padStart(4, "0") +
        "-" +
        String(m).padStart(2, "0") +
        "-" +
        String(day).padStart(2, "0")
    };
  }

  function addDays(dateKey, delta) {
    var p = String(dateKey).split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + delta));
    return (
      String(d.getUTCFullYear()).padStart(4, "0") +
      "-" +
      String(d.getUTCMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getUTCDate()).padStart(2, "0")
    );
  }

  function fmtDateLabel(dateKey) {
    var p = String(dateKey).split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric"
    }).format(new Date(Date.UTC(p[0], p[1] - 1, p[2])));
  }

  function fmtMin(min) {
    var h = Math.floor(min / 60);
    var m = min % 60;
    var h12 = h % 12 === 0 ? 12 : h % 12;
    var suf = h < 12 ? "AM" : "PM";
    return m === 0 ? h12 + " " + suf : h12 + ":" + String(m).padStart(2, "0") + " " + suf;
  }

  function localDateHourToIso(dateKey, hour, timeZone) {
    var p = String(dateKey || "").split("-").map(Number);
    if (!p[0] || !p[1] || !p[2]) return null;
    var guess = Date.UTC(p[0], p[1] - 1, p[2], hour, 0, 0);
    for (var i = 0; i < 2; i += 1) {
      var shown = getPartsInTz(new Date(guess), timeZone);
      if (!shown) break;
      var shownUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute, 0);
      var wantedUtc = Date.UTC(p[0], p[1] - 1, p[2], hour, 0, 0);
      guess += wantedUtc - shownUtc;
    }
    return new Date(guess).toISOString();
  }

  function resolveEnabledCourseSet() {
    var courses = state.courses || [];
    if (!courses.length) return null;
    if (Array.isArray(state.enabledCourseIds)) {
      return new Set(state.enabledCourseIds.map(String));
    }
    var out = new Set();
    var ov = state.courseOverrides || {};
    for (var i = 0; i < courses.length; i += 1) {
      var c = courses[i];
      if (!c || c.id == null) continue;
      var cid = String(c.id);
      if (c.accessRestricted) continue;
      if (Object.prototype.hasOwnProperty.call(ov, cid)) {
        if (ov[cid]) out.add(cid);
      } else if (c.defaultEnabled) {
        out.add(cid);
      }
    }
    return out;
  }

  function isRoutineBlock(item) {
    if (!item) return false;
    if (item.isRoomBooking) return true;
    if (item.source === "calendar_event") {
      if (/\b(assignment|quiz|submission|deliverable|exam|midterm|final|case\s+due|deadline)\b/i.test(item.title || "")) {
        return false;
      }
      return true;
    }
    return false;
  }

  function computeDayGaps(dateKey) {
    var enabled = resolveEnabledCourseSet();
    var tz = resolveTimeZone(state.timeZone);
    var dayStart = 7 * 60;
    var dayEnd = 21 * 60;
    var busy = [];

    for (var i = 0; i < (state.dues || []).length; i += 1) {
      var it = state.dues[i];
      if (!it || !it.dueAt) continue;
      if (enabled && it.courseId && !enabled.has(String(it.courseId))) continue;
      if (it.source !== "calendar_event" && !isRoutineBlock(it)) continue;
      var sP = getPartsInTz(it.dueAt, tz);
      if (!sP || sP.dateKey !== dateKey) continue;
      var sMin = sP.hour * 60 + sP.minute;
      var eMin = sMin + 60;
      if (it.endAt) {
        var eP = getPartsInTz(it.endAt, tz);
        if (eP && eP.dateKey === dateKey && eP.hour * 60 + eP.minute > sMin) {
          eMin = eP.hour * 60 + eP.minute;
        }
      }
      var cs = Math.max(dayStart, sMin);
      var ce = Math.min(dayEnd, eMin);
      if (ce <= cs) continue;
      busy.push({
        label: (it.courseCode ? it.courseCode + " " : "") + fmtMin(sMin) + "–" + fmtMin(eMin),
        clippedStart: cs,
        clippedEnd: ce
      });
    }

    busy.sort(function (a, b) {
      return a.clippedStart - b.clippedStart || a.clippedEnd - b.clippedEnd;
    });

    var merged = [];
    for (var j = 0; j < busy.length; j += 1) {
      var prev = merged[merged.length - 1];
      if (!prev || busy[j].clippedStart > prev.end) {
        merged.push({ start: busy[j].clippedStart, end: busy[j].clippedEnd });
      } else if (busy[j].clippedEnd > prev.end) {
        prev.end = busy[j].clippedEnd;
      }
    }

    var gaps = [];
    var cur = dayStart;
    for (var k = 0; k < merged.length; k += 1) {
      if (merged[k].start - cur >= 60) {
        gaps.push({
          startHour: Math.ceil(cur / 60),
          endHour: Math.floor(merged[k].start / 60),
          canFit2h: merged[k].start - cur >= 120,
          label: fmtMin(cur) + " – " + fmtMin(merged[k].start)
        });
      }
      if (merged[k].end > cur) cur = merged[k].end;
    }
    if (dayEnd - cur >= 60) {
      gaps.push({
        startHour: Math.ceil(cur / 60),
        endHour: Math.floor(dayEnd / 60),
        canFit2h: dayEnd - cur >= 120,
        label: fmtMin(cur) + " – " + fmtMin(dayEnd)
      });
    }
    return { busy: busy, gaps: gaps };
  }

  // ---- Feature 1: Dark Mode ----
  var systemDarkQuery =
    typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function applyDarkMode() {
    var rootEl = document.documentElement;
    if (!rootEl) return;
    var mode = state.canvasDarkMode || "auto";
    var darkOn = mode === "on" || (mode === "auto" && Boolean(systemDarkQuery && systemDarkQuery.matches));
    rootEl.setAttribute("data-ivedue-dark", darkOn ? "on" : "off");
  }

  if (systemDarkQuery && typeof systemDarkQuery.addEventListener === "function") {
    systemDarkQuery.addEventListener("change", applyDarkMode);
  }

  // ---- Feature 2: Canvas Left Global Navigation Declutter & Short Labels ----
  function resolveShortLabel(rawText, href) {
    var t = String(rawText || "").replace(/\s+/g, " ").trim();
    if (/external_tools\/735|breakout-rooms-735/i.test(href || "")) return "Breakout";
    for (var i = 0; i < LABELS_MAP.length; i += 1) {
      if (LABELS_MAP[i].re.test(t)) return LABELS_MAP[i].label;
    }
    return t.split(/\s+/)[0].slice(0, 10) || "";
  }

  function applySidebarDeclutter() {
    var rootEl = document.documentElement;
    if (!rootEl) return;
    rootEl.setAttribute("data-ivedue-sidebar", state.sidebarDeclutter ? "on" : "off");
    rootEl.setAttribute("data-ivedue-sidebar-expanded", uiState.sidebarExpanded ? "on" : "off");

    var menu = document.getElementById("menu");
    if (!menu) return;

    var moreSet = new Set();
    var matchedMore = menu.querySelectorAll("#ivedue-sidebar-more-li, .ivedue-sidebar-more-li, [data-ivedue-more]");
    for (var m1 = 0; m1 < matchedMore.length; m1 += 1) moreSet.add(matchedMore[m1]);
    var matchedMoreBtns = menu.querySelectorAll(".ivedue-sidebar-more-btn, [data-ivedue-more-btn]");
    for (var m2 = 0; m2 < matchedMoreBtns.length; m2 += 1) {
      var parentLi = matchedMoreBtns[m2].closest("li");
      if (parentLi && parentLi.parentElement === menu) moreSet.add(parentLi);
    }
    var existingMores = Array.from(moreSet);
    var existingMore = existingMores[0] || null;
    for (var m3 = 1; m3 < existingMores.length; m3 += 1) {
      existingMores[m3].remove();
    }

    if (!state.sidebarDeclutter) {
      for (var m4 = 0; m4 < existingMores.length; m4 += 1) existingMores[m4].remove();
      var allLis = menu.querySelectorAll("li.ivedue-nav-secondary");
      for (var r = 0; r < allLis.length; r += 1) allLis[r].classList.remove("ivedue-nav-secondary");
      return;
    }

    var secondaryCount = 0;
    var items = menu.children;
    for (var i = 0; i < items.length; i += 1) {
      var li = items[i];
      if (
        !li ||
        li.tagName !== "LI" ||
        li === existingMore ||
        li.id === "ivedue-sidebar-more-li" ||
        li.classList.contains("ivedue-sidebar-more-li") ||
        li.hasAttribute("data-ivedue-more") ||
        li.querySelector(".ivedue-sidebar-more-btn, [data-ivedue-more-btn]")
      ) {
        continue;
      }
      li.setAttribute("data-ivedue-nav-seen", "1");
      var link = li.querySelector("a, button");
      if (!link) continue;

      var textEl = link.querySelector(".menu-item__text");
      var rawText =
        (textEl && textEl.textContent) ||
        link.getAttribute("aria-label") ||
        link.getAttribute("title") ||
        link.textContent ||
        "";
      var href = link.getAttribute("href") || "";
      var shortLbl = resolveShortLabel(rawText, href);

      if (!textEl && shortLbl && !link.querySelector(".ivedue-nav-lbl")) {
        link.appendChild(el("span", { class: "ivedue-nav-lbl", text: shortLbl }));
      } else if (textEl && shortLbl === "Breakout" && /breakout/i.test(textEl.textContent)) {
        textEl.textContent = "Breakout";
      }

      var isCore =
        CORE_NAV_RE.test(String(rawText).trim()) ||
        /external_tools\/735|breakout-rooms-735/i.test(href) ||
        li.classList.contains("ic-app-header__menu-list-item--active");
      if (isCore) {
        li.classList.remove("ivedue-nav-secondary");
      } else {
        li.classList.add("ivedue-nav-secondary");
        secondaryCount += 1;
      }
    }

    if (secondaryCount > 0) {
      if (!existingMore) {
        existingMore = el("li", {
          id: "ivedue-sidebar-more-li",
          class: "ivedue-sidebar-more-li",
          "data-ivedue-more": "1"
        }, [
          el("button", {
            class: "ivedue-sidebar-more-btn",
            type: "button",
            "data-ivedue-more-btn": "1"
          })
        ]);
        existingMore.firstChild.addEventListener("click", function () {
          uiState.sidebarExpanded = !uiState.sidebarExpanded;
          applySidebarDeclutter();
        });
        menu.appendChild(existingMore);
      } else {
        existingMore.id = "ivedue-sidebar-more-li";
        existingMore.setAttribute("data-ivedue-more", "1");
      }
      var btn = existingMore.querySelector(".ivedue-sidebar-more-btn, [data-ivedue-more-btn]") || existingMore.firstChild;
      btn.setAttribute("data-ivedue-more-btn", "1");
      btn.textContent = uiState.sidebarExpanded ? "Less" : "More (" + secondaryCount + ")";
      btn.setAttribute("aria-expanded", uiState.sidebarExpanded ? "true" : "false");
    } else if (existingMore) {
      existingMore.remove();
    }
  }

  // ---- Feature 3: Breakout Rooms Smart Assistant ----
  function isBreakoutRoomsPage() {
    var href = String(window.location.href || "");
    if (/\/accounts\/\d+\/external_tools\/735\b|breakout-rooms-735/i.test(href)) return true;
    var h1 = document.querySelector("h1, h2, .ic-Dashboard-header__title");
    return Boolean(h1 && /breakout\s+rooms/i.test(h1.textContent || ""));
  }

  function enhanceSameOriginGrid(schedule) {
    var tables = Array.from(document.querySelectorAll("table"));
    var iframes = document.querySelectorAll("iframe");
    for (var f = 0; f < iframes.length; f += 1) {
      try {
        var doc = iframes[f].contentDocument;
        if (doc) tables = tables.concat(Array.from(doc.querySelectorAll("table")));
      } catch (_crossOrigin) {
        // Cross-origin external LTI iframe — safe to ignore and still run schedule bar above!
      }
    }

    var roomTable = null;
    for (var t = 0; t < tables.length; t += 1) {
      var cellTexts = [];
      var headerCells = tables[t].querySelectorAll("th, thead td");
      for (var hc = 0; hc < headerCells.length; hc += 1) {
        cellTexts.push(String(headerCells[hc].textContent || "").trim());
      }
      var hdr = cellTexts.join(" ");
      if (/\b(?:6am|9am|12pm|1pm)\b/i.test(hdr) && /\b(?:2pm|3pm|5pm|9pm)\b/i.test(hdr)) {
        roomTable = tables[t];
        break;
      }
    }
    if (!roomTable) return false;

    var rows = roomTable.querySelectorAll("tr");
    var busyHours = new Set();
    for (var b = 0; b < schedule.busy.length; b += 1) {
      for (var hr = Math.floor(schedule.busy[b].clippedStart / 60); hr < Math.ceil(schedule.busy[b].clippedEnd / 60); hr += 1) {
        busyHours.add(hr);
      }
    }

    var favSet = new Set((state.favoriteRooms || []).map(String));
    for (var r = 0; r < rows.length; r += 1) {
      var row = rows[r];
      var cells = row.children;
      if (!cells || cells.length < 4) continue;
      var firstText = String(cells[0].textContent || "").trim();

      // Header row styling for busy class hours
      if (/am|pm/i.test(row.textContent || "") && r === 0) {
        for (var c = 1; c < cells.length; c += 1) {
          var m = String(cells[c].textContent || "").trim().match(/^(\d{1,2})\s*(am|pm)$/i);
          if (!m) continue;
          var h24 = Number(m[1]) % 12 + (m[2].toLowerCase() === "pm" ? 12 : 0);
          cells[c].classList.toggle("ivedue-grid-col-busy", busyHours.has(h24));
        }
        continue;
      }

      if (!/^\d{3,4}/.test(firstText)) continue;
      var roomCode = firstText.match(/\d{3,4}/)[0];
      var showRow = true;
      if (uiState.floorFilter === "01" && !roomCode.startsWith("01")) showRow = false;
      else if (uiState.floorFilter === "12" && !roomCode.startsWith("12")) showRow = false;
      else if (uiState.floorFilter === "fav" && !favSet.has(roomCode)) showRow = false;

      row.style.display = showRow ? "" : "none";

      for (var ci = 1; ci < cells.length; ci += 1) {
        cells[ci].classList.remove("ivedue-grid-dim", "ivedue-grid-2h-hot");
      }

      if (uiState.highlight2h && showRow) {
        for (var ci2 = 1; ci2 < cells.length - 1; ci2 += 1) {
          var aAvail = /avail|free/i.test(cells[ci2].getAttribute("title") || cells[ci2].className || "") ||
            cells[ci2].dataset?.available === "true";
          var bAvail = /avail|free/i.test(cells[ci2 + 1].getAttribute("title") || cells[ci2 + 1].className || "") ||
            cells[ci2 + 1].dataset?.available === "true";
          if (aAvail && bAvail) {
            cells[ci2].classList.add("ivedue-grid-2h-hot");
            cells[ci2 + 1].classList.add("ivedue-grid-2h-hot");
          }
        }
      }
    }
    return true;
  }

  function sendMessage(msg) {
    return new Promise(function (resolve) {
      if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.sendMessage) {
        resolve({ ok: false });
        return;
      }
      try {
        chrome.runtime.sendMessage(msg, function (res) {
          if (chrome.runtime && chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(res || { ok: false });
        });
      } catch (_e) {
        resolve({ ok: false });
      }
    });
  }

  function copyTextWithFallback(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return execCopyFallback(text);
      });
    }
    return Promise.resolve(execCopyFallback(text));
  }

  function execCopyFallback(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = typeof document.execCommand === "function" && document.execCommand("copy");
      ta.remove();
      return Boolean(ok);
    } catch (_err) {
      return false;
    }
  }

  function renderBreakoutAssistant() {
    var existing = document.getElementById("ivedue-bo-bar");
    if (!state.breakoutHelper || !isBreakoutRoomsPage()) {
      if (existing) existing.remove();
      return;
    }

    var mountTarget =
      document.getElementById("content") ||
      document.getElementById("tool_content") ||
      document.querySelector("main") ||
      document.body;
    if (!mountTarget) return;

    var tz = resolveTimeZone(state.timeZone);
    var todayKey = getPartsInTz(new Date(), tz).dateKey;
    if (!uiState.selectedDateKey) uiState.selectedDateKey = todayKey;

    var schedule = computeDayGaps(uiState.selectedDateKey);
    var hasSameOriginGrid = enhanceSameOriginGrid(schedule);

    var dayChips = [];
    for (var d = 0; d < 7; d += 1) {
      var dk = addDays(todayKey, d);
      (function (targetDk) {
        dayChips.push(
          el("button", {
            class: "ivedue-bo-chip" + (uiState.selectedDateKey === targetDk ? " is-active" : ""),
            type: "button",
            text: d === 0 ? "Today" : d === 1 ? "Tomorrow" : fmtDateLabel(targetDk)
          })
        );
        dayChips[dayChips.length - 1].addEventListener("click", function () {
          uiState.selectedDateKey = targetDk;
          renderBreakoutAssistant();
        });
      })(dk);
    }

    var gapChips = [];
    for (var g = 0; g < schedule.gaps.length; g += 1) {
      (function (gap) {
        gapChips.push(
          el("button", {
            class: "ivedue-bo-chip" + (gap.canFit2h ? " is-good" : ""),
            type: "button",
            text: (gap.canFit2h ? "2h+ Free: " : "Free: ") + gap.label
          })
        );
        gapChips[gapChips.length - 1].addEventListener("click", function () {
          uiState.selectedHour = Math.max(6, Math.min(20, gap.startHour));
          uiState.selectedDuration = gap.canFit2h ? 2 : 1;
          renderBreakoutAssistant();
        });
      })(schedule.gaps[g]);
    }

    var favChips = [];
    var favs = state.favoriteRooms || [];
    for (var fi = 0; fi < favs.length; fi += 1) {
      (function (room) {
        favChips.push(
          el("button", {
            class: "ivedue-bo-chip" + (uiState.roomInput === room ? " is-active" : ""),
            type: "button",
            text: "★ " + room
          })
        );
        favChips[favChips.length - 1].addEventListener("click", function () {
          uiState.roomInput = room;
          renderBreakoutAssistant();
        });
      })(favs[fi]);
    }

    var roomInp = el("input", {
      class: "ivedue-bo-input ivedue-bo-input--sm",
      type: "text",
      value: uiState.roomInput,
      placeholder: "Room #",
      "aria-label": "Breakout room number"
    });
    roomInp.addEventListener("input", function (ev) {
      uiState.roomInput = ev.target.value;
    });

    var hourOpts = [];
    for (var hr = 6; hr <= 21; hr += 1) {
      hourOpts.push(
        el("option", {
          value: String(hr),
          selected: uiState.selectedHour === hr ? "selected" : null,
          text: fmtMin(hr * 60)
        })
      );
    }
    var hourSel = el("select", { class: "ivedue-bo-select", "aria-label": "Start time" }, hourOpts);
    hourSel.addEventListener("change", function (ev) {
      uiState.selectedHour = Number(ev.target.value);
    });

    var durSel = el("select", { class: "ivedue-bo-select", "aria-label": "Duration" }, [
      el("option", { value: "1", selected: uiState.selectedDuration === 1 ? "selected" : null, text: "1 hr" }),
      el("option", { value: "2", selected: uiState.selectedDuration === 2 ? "selected" : null, text: "2 hrs" })
    ]);
    durSel.addEventListener("change", function (ev) {
      uiState.selectedDuration = Number(ev.target.value);
    });

    var noteInp = el("input", {
      class: "ivedue-bo-input ivedue-bo-input--note",
      type: "text",
      value: uiState.noteInput,
      placeholder: "Case prep note (optional)",
      "aria-label": "Booking note"
    });
    noteInp.addEventListener("input", function (ev) {
      uiState.noteInput = ev.target.value;
    });

    var saveBtn = el("button", { class: "ivedue-bo-btn ivedue-bo-btn--primary", type: "button", text: "Save to IveDue" });
    saveBtn.addEventListener("click", function () {
      var cleanRoom = String(uiState.roomInput || "").trim();
      if (!cleanRoom) {
        uiState.statusText = "Enter a room # first.";
        renderBreakoutAssistant();
        return;
      }
      var startAt = localDateHourToIso(uiState.selectedDateKey, uiState.selectedHour, tz);
      var endAt = localDateHourToIso(uiState.selectedDateKey, uiState.selectedHour + uiState.selectedDuration, tz);
      sendMessage({
        type: "saveRoomBooking",
        booking: {
          room: cleanRoom,
          dateKey: uiState.selectedDateKey,
          startHour: uiState.selectedHour,
          durationHours: uiState.selectedDuration,
          startAt: startAt,
          endAt: endAt,
          note: uiState.noteInput
        }
      }).then(function (res) {
        if (res && res.ok) {
          uiState.statusText = "Saved Room " + cleanRoom + " to IveDue Agenda.";
          if (res.state && Array.isArray(res.state[STORAGE_KEYS.TERM_ROOM_BOOKINGS])) {
            state.roomBookings = res.state[STORAGE_KEYS.TERM_ROOM_BOOKINGS];
          }
        } else {
          uiState.statusText = "Couldn’t save — refresh IveDue and try again.";
        }
        renderBreakoutAssistant();
      });
    });

    var copyBtn = el("button", { class: "ivedue-bo-btn", type: "button", text: "Copy for team" });
    copyBtn.addEventListener("click", function () {
      var cleanRoom = String(uiState.roomInput || "").trim() || "TBD";
      var msg =
        "Breakout Room " +
        cleanRoom +
        " · " +
        fmtDateLabel(uiState.selectedDateKey) +
        " · " +
        fmtMin(uiState.selectedHour * 60) +
        " – " +
        fmtMin((uiState.selectedHour + uiState.selectedDuration) * 60) +
        " (" +
        uiState.selectedDuration +
        "h)";
      copyTextWithFallback(msg).then(function (ok) {
        uiState.statusText = ok ? "Copied ✓" : "Copy blocked by browser — select text manually.";
        renderBreakoutAssistant();
      });
    });

    var trimmedRoom = String(uiState.roomInput || "").trim();
    var isPinned = trimmedRoom && (state.favoriteRooms || []).indexOf(trimmedRoom) >= 0;
    var pinBtn = el("button", { class: "ivedue-bo-btn", type: "button", text: isPinned ? "★ Pinned" : "★ Pin room" });
    pinBtn.addEventListener("click", function () {
      var cleanRoom = String(uiState.roomInput || "").trim();
      if (!cleanRoom) {
        uiState.statusText = "Enter a room # first.";
        renderBreakoutAssistant();
        return;
      }
      var nextFavs = (state.favoriteRooms || []).slice();
      var idx = nextFavs.indexOf(cleanRoom);
      if (idx >= 0) nextFavs.splice(idx, 1);
      else nextFavs.unshift(cleanRoom);
      state.favoriteRooms = nextFavs;
      uiState.statusText = (idx >= 0 ? "Unpinned Room " : "Pinned Room ") + cleanRoom;
      sendMessage({ type: "updatePrefs", prefs: { favoriteRooms: nextFavs }, resync: false });
      renderBreakoutAssistant();
    });

    var toggleBtn = el("button", {
      class: "ivedue-bo-btn",
      type: "button",
      text: uiState.breakoutCollapsed ? "Show" : "Hide"
    });
    toggleBtn.addEventListener("click", function () {
      uiState.breakoutCollapsed = !uiState.breakoutCollapsed;
      renderBreakoutAssistant();
    });

    var busySummary = schedule.busy.length
      ? schedule.busy.map(function (b) { return b.label; }).join(" · ")
      : "No classes synced on this day";

    var dayBookings = (state.roomBookings || []).filter(function (b) {
      return b && b.dateKey === uiState.selectedDateKey;
    });

    var floorRow = null;
    if (hasSameOriginGrid) {
      var floors = [
        ["all", "All floors"],
        ["01", "01xx"],
        ["12", "12xx"],
        ["fav", "★ Favorites"]
      ];
      floorRow = el("div", { class: "ivedue-bo-row" }, [
        el("span", { class: "ivedue-bo-lbl", text: "Room grid" }),
        el(
          "div",
          { class: "ivedue-bo-chips" },
          floors.map(function (f) {
            var fb = el("button", {
              class: "ivedue-bo-chip" + (uiState.floorFilter === f[0] ? " is-active" : ""),
              type: "button",
              text: f[1]
            });
            fb.addEventListener("click", function () {
              uiState.floorFilter = f[0];
              renderBreakoutAssistant();
            });
            return fb;
          })
        )
      ]);
    }

    var savedRow = dayBookings.length
      ? el("div", { class: "ivedue-bo-row" }, [
          el("span", { class: "ivedue-bo-lbl", text: "Logged" }),
          el(
            "div",
            { class: "ivedue-bo-saved" },
            dayBookings.map(function (b) {
              return el("span", {
                class: "ivedue-bo-pill",
                text: "Room " + b.room + " · " + fmtMin(b.startHour * 60) + "–" + fmtMin((b.startHour + b.durationHours) * 60)
              });
            })
          )
        ])
      : null;

    var headEl = el("div", { class: "ivedue-bo-head" }, [
      el("div", { class: "ivedue-bo-brand" }, [
        el("span", { text: "IveDue · Breakout Assistant" }),
        el("span", { class: "ivedue-bo-pill", text: fmtDateLabel(uiState.selectedDateKey) })
      ]),
      el("div", { class: "ivedue-bo-head-right" }, [
        el("span", { class: "ivedue-bo-busy", text: "Busy: " + busySummary }),
        toggleBtn
      ])
    ]);

    var barChildren = uiState.breakoutCollapsed
      ? [headEl]
      : [
          headEl,
          el("div", { class: "ivedue-bo-sub", text: "Book in the grid below, then log here to sync to IveDue." }),
          el("div", { class: "ivedue-bo-row" }, [
            el("span", { class: "ivedue-bo-lbl", text: "Day" }),
            el("div", { class: "ivedue-bo-chips" }, dayChips)
          ]),
          el("div", { class: "ivedue-bo-row" }, [
            el("span", { class: "ivedue-bo-lbl", text: "Free gaps" }),
            el(
              "div",
              { class: "ivedue-bo-chips" },
              gapChips.length ? gapChips : [el("span", { class: "ivedue-bo-busy", text: "No 60+ min gaps found." })]
            )
          ]),
          el("div", { class: "ivedue-bo-row" }, [
            el("span", { class: "ivedue-bo-lbl", text: "Favorites" }),
            el("div", { class: "ivedue-bo-chips" }, favChips.concat([pinBtn]))
          ]),
          floorRow,
          savedRow,
          el("div", { class: "ivedue-bo-form" }, [
            el("span", { class: "ivedue-bo-lbl", text: "Quick log" }),
            roomInp,
            hourSel,
            durSel,
            noteInp,
            saveBtn,
            copyBtn,
            uiState.statusText ? el("span", { class: "ivedue-bo-status", text: uiState.statusText }) : null
          ])
        ];

    var bar = el("section", { id: "ivedue-bo-bar", class: "ivedue-bo-bar", "aria-label": "IveDue Breakout Rooms Assistant" }, barChildren);

    if (existing) existing.replaceWith(bar);
    else mountTarget.insertBefore(bar, mountTarget.firstChild);
  }

  function applyStorageSnapshot(raw) {
    if (!raw || typeof raw !== "object") return;
    if (raw[STORAGE_KEYS.CANVAS_DARK_MODE] !== undefined) {
      state.canvasDarkMode = raw[STORAGE_KEYS.CANVAS_DARK_MODE] || "auto";
    }
    if (typeof raw[STORAGE_KEYS.CANVAS_SIDEBAR_DECLUTTER] === "boolean") {
      state.sidebarDeclutter = raw[STORAGE_KEYS.CANVAS_SIDEBAR_DECLUTTER];
    }
    if (typeof raw[STORAGE_KEYS.CANVAS_BREAKOUT_HELPER] === "boolean") {
      state.breakoutHelper = raw[STORAGE_KEYS.CANVAS_BREAKOUT_HELPER];
    }
    if (Array.isArray(raw[STORAGE_KEYS.FAVORITE_ROOMS]) && raw[STORAGE_KEYS.FAVORITE_ROOMS].length) {
      state.favoriteRooms = raw[STORAGE_KEYS.FAVORITE_ROOMS].map(String);
    }
    if (raw[STORAGE_KEYS.DISPLAY_TIME_ZONE] !== undefined) {
      state.timeZone = raw[STORAGE_KEYS.DISPLAY_TIME_ZONE] || DEFAULT_TIME_ZONE;
    }
    if (Array.isArray(raw[STORAGE_KEYS.CATALOG_COURSES])) state.courses = raw[STORAGE_KEYS.CATALOG_COURSES];
    if (raw[STORAGE_KEYS.ENABLED_COURSE_IDS] !== undefined) state.enabledCourseIds = raw[STORAGE_KEYS.ENABLED_COURSE_IDS];
    if (raw[STORAGE_KEYS.COURSE_OVERRIDES]) state.courseOverrides = raw[STORAGE_KEYS.COURSE_OVERRIDES];
    if (Array.isArray(raw[STORAGE_KEYS.TERM_DUES])) state.dues = raw[STORAGE_KEYS.TERM_DUES];
    if (Array.isArray(raw[STORAGE_KEYS.TERM_ROOM_BOOKINGS])) state.roomBookings = raw[STORAGE_KEYS.TERM_ROOM_BOOKINGS];
  }

  function applyAllDomEnhancements() {
    applyDarkMode();
    applySidebarDeclutter();
    renderBreakoutAssistant();
  }

  // Boot: read storage immediately (prevents flash on document_start), then apply DOM enhancements when ready.
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    var keys = Object.keys(STORAGE_KEYS).map(function (k) { return STORAGE_KEYS[k]; });
    chrome.storage.local.get(keys, function (raw) {
      applyStorageSnapshot(raw);
      applyDarkMode();
      if (document.readyState !== "loading") {
        applyAllDomEnhancements();
      }
    });

    if (chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== "local") return;
        var patch = {};
        for (var key in changes) {
          if (Object.prototype.hasOwnProperty.call(changes, key)) {
            patch[key] = changes[key].newValue;
          }
        }
        applyStorageSnapshot(patch);
        applyAllDomEnhancements();
      });
    }
  } else {
    applyDarkMode();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyAllDomEnhancements);
  } else {
    applyAllDomEnhancements();
  }

  // Re-apply cleanly if Canvas renders navigation or tool container asynchronously
  var domWatchTimer = null;
  if (typeof MutationObserver === "function" && document.documentElement) {
    var obs = new MutationObserver(function () {
      if (domWatchTimer) return;
      domWatchTimer = setTimeout(function () {
        domWatchTimer = null;
        if (!document.getElementById("ivedue-bo-bar") && state.breakoutHelper && isBreakoutRoomsPage()) {
          renderBreakoutAssistant();
        }
        var menu = document.getElementById("menu");
        if (menu && state.sidebarDeclutter) {
          var moreCount = menu.querySelectorAll(".ivedue-sidebar-more-li, .ivedue-sidebar-more-btn, [data-ivedue-more]").length;
          var unseenLis = menu.querySelectorAll("li:not([data-ivedue-nav-seen]):not([data-ivedue-more])").length;
          if (moreCount > 2 || (menu.children.length > 6 && (moreCount === 0 || unseenLis > 0))) {
            applySidebarDeclutter();
          }
        }
      }, 250);
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
