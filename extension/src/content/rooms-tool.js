// IveDue — Breakout Rooms panel inside the Ivey room-booking tool (apps2.ivey.ca/lti/RoomBooking/*).
// Registered only after the user grants access. Reads availability with the same GET the tool uses;
// books only after the user presses Book and Confirm, by clicking the tool's own cells. No innerHTML.
(function () {
  "use strict";
  if (window.__IVEDUE_ROOMS_TOOL__) return;
  window.__IVEDUE_ROOMS_TOOL__ = true;

  const TZ = "America/Toronto"; // the tool's grid is Toronto local time
  const KEYS = {
    dark: "prefs.canvasDarkMode",
    darkFrom: "prefs.canvasDarkFrom",
    darkTo: "prefs.canvasDarkTo",
    tone: "prefs.canvasDarkTone",
    helper: "prefs.canvasBreakoutHelper",
    favorites: "prefs.favoriteRooms",
    courses: "catalog.courses",
    enabled: "prefs.enabledCourseIds",
    overrides: "prefs.courseOverrides",
    dues: "term.dues",
    bookings: "term.roomBookings",
    pendingCancel: "rooms.pendingCancel",
    windowOnly: "rooms.windowOnly"
  };

  // Rooms with a window (list from Ivey Learn Plus, github.com/Nicholas-Chong/ivey-learn-plus; checked by Steve 2026-11-30).
  const WINDOW_ROOMS = new Set(["1231", "1237", "1239", "1321", "1323", "1325", "1381", "1383", "1387", "2101", "2104", "3101", "3104"]);
  const hasWindow = (room) => WINDOW_ROOMS.has((String(room).match(/\d{4}/) || [""])[0]);

  // ---------- pure helpers (exposed for tests) ----------
  const pad = (n) => String(n).padStart(2, "0");
  const keyFromDate = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const toolDay = (dateKey) => {
    const [y, m, d] = dateKey.split("-");
    return m + "/" + d + "/" + y;
  };
  const hourLabel = (h) => (h % 12 || 12) + (h < 12 ? " AM" : " PM");
  const rangeLabel = (h, len) => {
    const end = h + len;
    return (h < 12) === (end < 12) ? (h % 12 || 12) + "–" + hourLabel(end) : hourLabel(h) + "–" + hourLabel(end);
  };
  const dayLabel = (dateKey, opts) => {
    const [y, m, d] = dateKey.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: "UTC" }, opts)).format(new Date(Date.UTC(y, m - 1, d)));
  };

  function partsInTz(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const p = {};
    for (const x of new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(d)) p[x.type] = x.value;
    return { dateKey: p.year + "-" + p.month + "-" + p.day, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  }

  /** Parse a SelectRoom response (or the live #selectRoom) into rooms with their bookable hours. */
  function parseAvailability(root) {
    const rooms = [];
    for (const row of root.querySelectorAll("tr")) {
      const head = row.querySelector("td.headerRoomCell, th.headerRoomCell");
      if (!head) continue;
      const free = [];
      let roomName = (head.textContent || "").trim();
      for (const cell of row.querySelectorAll("td.selectRoomCell")) {
        if (cell.dataset.n) roomName = cell.dataset.n;
        if (cell.classList.contains("bookableRoom") && cell.dataset.h != null) free.push(Number(cell.dataset.h));
      }
      if (roomName) rooms.push({ room: roomName, free });
    }
    const st = root.querySelector("#st");
    const freeCells = rooms.reduce((n, r) => n + r.free.length, 0);
    return { rooms, freeCells, bookedMinutes: st ? Number(st.value) || 0 : 0 };
  }

  /** Busy hours (Toronto) for one day from synced class events of enabled courses. */
  function busyHours(dues, dateKey, enabledSet) {
    const busy = new Set();
    for (const it of dues || []) {
      if (!it || it.source !== "calendar_event" || !it.dueAt) continue;
      if (enabledSet && it.courseId && !enabledSet.has(String(it.courseId))) continue;
      const s = partsInTz(it.dueAt);
      if (!s || s.dateKey !== dateKey) continue;
      const e = it.endAt ? partsInTz(it.endAt) : null;
      const endMin = e && e.dateKey === dateKey && e.min > s.min ? e.min : s.min + 60;
      for (let h = Math.floor(s.min / 60); h * 60 < endMin; h += 1) busy.add(h);
    }
    return busy;
  }

  /** Two-hour windows where a room is bookable and you have no class, best first. */
  function bestWindows(avail, busy, favorites, minHour, windowOnly) {
    const fav = new Set(favorites || []);
    const byStart = new Map();
    for (const r of avail.rooms) {
      if (windowOnly && !hasWindow(r.room)) continue;
      const free = new Set(r.free);
      for (const h of r.free) {
        if (h < minHour || !free.has(h + 1) || busy.has(h) || busy.has(h + 1)) continue;
        if (!byStart.has(h)) byStart.set(h, []);
        byStart.get(h).push(r.room);
      }
    }
    return Array.from(byStart.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([start, rooms]) => {
        rooms.sort((a, b) => Number(fav.has(b)) - Number(fav.has(a)) || a.localeCompare(b));
        return { start, rooms, favorite: fav.has(rooms[0]) };
      });
  }

  /**
   * Pick the few windows worth showing: sensible hours, close to your classes, favourites first.
   * Returned in time order; the single best one is flagged.
   */
  function rankWindows(wins, busy, limit) {
    const busyList = Array.from(busy);
    const score = (w) => {
      let sc = 0;
      if (w.start < 8) sc += 40; // early mornings are rarely wanted
      if (w.start + 2 > 22) sc += 20;
      if (busyList.length) {
        let gap = 24;
        for (const h of busyList) {
          if (w.start >= h + 1) gap = Math.min(gap, w.start - (h + 1));
          else if (w.start + 2 <= h) gap = Math.min(gap, h - (w.start + 2));
        }
        sc += gap * 3;
      } else {
        sc += Math.abs(w.start - 13) * 2; // free day: prefer midday
      }
      if (w.favorite) sc -= 15;
      return sc;
    };
    const scored = wins.map((w) => Object.assign({}, w, { score: score(w) }));
    const top = scored.slice().sort((a, b) => a.score - b.score || a.start - b.start).slice(0, limit);
    const best = top[0];
    return top.sort((a, b) => a.start - b.start).map((w) => Object.assign(w, { best: w === best }));
  }

  /** Short label for a day button. */
  function dayMeta(a, wins, isToday) {
    if (!a) return "…";
    if (a.failed) return "—";
    if ((a.bookedMinutes || 0) >= 120) return "booked";
    if (wins.length) return wins.length + (wins.length === 1 ? " slot" : " slots");
    if (!a.freeCells) return isToday ? "none left" : "not open";
    return "1h only";
  }

  /** Parse the tool's My Bookings page into merged bookings (consecutive hours, same room). */
  function parseMyBookings(root) {
    const out = [];
    for (const group of root.querySelectorAll(".item-group")) {
      const title = group.querySelector(".ig-header-title");
      const date = new Date((title ? title.textContent : "").replace(/\s+/g, " ").trim());
      if (Number.isNaN(date.getTime())) continue;
      const dateKey = keyFromDate(date);
      const slots = [];
      for (const li of group.querySelectorAll("li")) {
        const room = (li.querySelector(".ig-title") || {}).textContent;
        const time = ((li.querySelector(".ig-details__item") || {}).textContent || "").match(/(\d{1,2}):(\d{2})\s*([AP]M)/i);
        const btn = li.querySelector("[data-rb]");
        if (!room || !time) continue;
        const hour = (Number(time[1]) % 12) + (/p/i.test(time[3]) ? 12 : 0);
        slots.push({ room: room.trim(), hour, id: btn ? btn.getAttribute("data-rb") : room.trim() + "-" + hour });
      }
      slots.sort((a, b) => a.room.localeCompare(b.room) || a.hour - b.hour);
      for (const s of slots) {
        const prev = out[out.length - 1];
        if (prev && prev.dateKey === dateKey && prev.room === s.room && prev.startHour + prev.durationHours === s.hour) {
          prev.durationHours += 1;
          prev.id += "+" + s.id;
        } else {
          out.push({ id: "rb-" + s.id, room: s.room, dateKey, startHour: s.hour, durationHours: 1 });
        }
      }
    }
    return out;
  }

  /** Tool bookings ("rb-…") from today on, soonest first, with the tool's booking ids for Delete. */
  function upcomingBookings(list, today) {
    return (list || [])
      .filter((b) => b && /^rb-/.test(String(b.id)) && b.dateKey >= today)
      .map((b) => Object.assign({}, b, { ids: String(b.id).slice(3).split("+").filter(Boolean) }))
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.startHour - b.startHour);
  }

  window.__IVEDUE_ROOMS_TEST__ = { parseAvailability, busyHours, bestWindows, rankWindows, dayMeta, parseMyBookings, rangeLabel, hasWindow, upcomingBookings };

  // ---------- runtime ----------
  const hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  if (!hasChrome) return;

  const store = {};
  const ui = { dateKey: null, days: [], avail: {}, pending: null, status: "", loading: false, confirm: false, booking: false, cancelAsk: null, cancelling: null };
  const val = (id) => {
    const node = document.getElementById(id);
    return node ? node.value : "";
  };
  const send = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => resolve(chrome.runtime.lastError ? null : res));
      } catch (_e) {
        resolve(null);
      }
    });

  function el(tag, attrs, kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "text") node.textContent = v;
      else if (k === "on") for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn);
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids || []) if (kid) node.append(kid);
    return node;
  }

  function enabledSet() {
    if (Array.isArray(store[KEYS.enabled])) return new Set(store[KEYS.enabled].map(String));
    const courses = store[KEYS.courses];
    if (!Array.isArray(courses) || !courses.length) return null;
    const ov = store[KEYS.overrides] || {};
    return new Set(
      courses
        .filter((c) => c && !c.accessRestricted && (String(c.id) in ov ? ov[String(c.id)] : c.defaultEnabled))
        .map((c) => String(c.id))
    );
  }

  function todayKey() {
    return partsInTz(new Date().toISOString()).dateKey;
  }

  function dateKeyFromToolValue(v) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : keyFromDate(d);
  }

  function startFor(dateKey) {
    if (dateKey !== todayKey()) return { startHour: 6, startMinute: 0 };
    const nowMin = partsInTz(new Date().toISOString()).min;
    return { startHour: Math.floor(nowMin / 60), startMinute: nowMin % 60 };
  }

  async function fetchDay(dateKey) {
    const url = new URL("../Provider/SelectRoom", location.href);
    const s = startFor(dateKey);
    url.search = new URLSearchParams({
      studentDetailId: val("hml"), day: toolDay(dateKey), startHour: s.startHour, startMinute: s.startMinute, dayChange: "true"
    });
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { token: val("token"), SessionValues: val("hdnSessionValues"), "X-Requested-With": "XMLHttpRequest" }
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return parseAvailability(new DOMParser().parseFromString(await res.text(), "text/html"));
  }

  // The tool takes ~2 s per day. Show the last answer (kept 15 min in this tab's sessionStorage)
  // straight away, then refresh every day in the background, 4 at a time.
  const CACHE_KEY = "ivedue:rooms:v1";
  const CACHE_MS = 15 * 60 * 1000;
  function readCache() {
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "{}");
      return c && typeof c === "object" ? c : {};
    } catch (_e) {
      return {};
    }
  }
  function writeCache(k, a) {
    try {
      const c = readCache();
      c[k] = { t: Date.now(), a };
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(c));
    } catch (_e) {}
  }

  async function prefetchDays() {
    const cache = readCache();
    for (const k of ui.days) {
      const hit = cache[k];
      if (!ui.avail[k] && hit && Date.now() - hit.t < CACHE_MS) ui.avail[k] = hit.a;
    }
    render();
    const queue = ui.days.filter((k) => !(k === ui.dateKey && ui.avail[k] && ui.avail[k].live));
    const worker = async () => {
      while (queue.length) {
        const k = queue.shift();
        try {
          ui.avail[k] = Object.assign(await fetchDay(k), { live: true });
          writeCache(k, ui.avail[k]);
        } catch (_e) {
          if (!ui.avail[k]) ui.avail[k] = { rooms: [], bookedMinutes: 0, failed: true };
        }
        render();
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  async function syncBookings(root) {
    let doc = root;
    if (!doc) {
      const token = val("token");
      const sv = val("hdnSessionValues");
      if (!token || !sv) return;
      const url = new URL("../MyBookings/MyBookings", location.href);
      url.search = "token=" + token + "&sessionValues=" + sv; // values arrive URL-encoded already
      try {
        const res = await fetch(url, { credentials: "same-origin" });
        if (!res.ok) return;
        doc = new DOMParser().parseFromString(await res.text(), "text/html");
      } catch (_e) {
        return;
      }
    }
    if (!doc.querySelector("#mlid")) return; // not a My Bookings page (signed out or changed layout)
    const res = await send({ type: "syncRoomBookings", bookings: parseMyBookings(doc) });
    if (res && res.ok) {
      render();
    }
  }

  function loadDayInTool(dateKey) {
    ui.loading = true;
    ui.dateKey = dateKey;
    render();
    document.dispatchEvent(new CustomEvent("ivedue-rooms:load", { detail: Object.assign({ day: toolDay(dateKey) }, startFor(dateKey)) }));
  }

  function decorateGrid() {
    const grid = document.getElementById("selectRoom");
    if (!grid) return;
    const shown = dateKeyFromToolValue(val("fst"));
    if (shown) ui.dateKey = shown;
    const busy = busyHours(store[KEYS.dues], ui.dateKey, enabledSet());
    const fav = new Set(store[KEYS.favorites] || []);
    const want = ui.pending && ui.pending.dateKey === ui.dateKey ? ui.pending : null;
    let firstHit = null;
    for (const cell of grid.querySelectorAll("td.selectRoomCell[data-h]")) {
      const h = Number(cell.dataset.h);
      const bookable = cell.classList.contains("bookableRoom");
      cell.classList.toggle("ivedue-busy", bookable && busy.has(h));
      const inWindow = Boolean(want && bookable && (h === want.start || h === want.start + 1));
      const hit = inWindow && cell.dataset.n === want.room;
      cell.classList.toggle("ivedue-pick", hit);
      cell.classList.toggle("ivedue-alt", inWindow && !hit && want.rooms.includes(cell.dataset.n));
      if (hit && !firstHit) firstHit = cell;
    }
    for (const head of grid.querySelectorAll("td.headerRoomCell")) {
      const room = (head.textContent || "").replace(/[★🪟]/gu, "").trim();
      if (!room || !head.closest(".roomOptionContainer")) continue; // header row of the hour table
      head.classList.toggle("ivedue-fav", fav.has(room));
      if (hasWindow(room) && !head.querySelector(".ivedue-win")) head.append(el("span", { class: "ivedue-win", title: "Has a window", "aria-label": "has a window", text: "🪟" }));
      if (!head.querySelector(".ivedue-star")) {
        head.append(
          el("button", {
            type: "button",
            class: "ivedue-star",
            "aria-label": "Pin room " + room,
            text: "★",
            on: { click: (ev) => { ev.stopPropagation(); toggleFavorite(room); } }
          })
        );
      }
    }
    if (firstHit) firstHit.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }

  function toggleFavorite(room) {
    const list = (store[KEYS.favorites] || []).slice();
    const i = list.indexOf(room);
    if (i >= 0) list.splice(i, 1);
    else list.unshift(room);
    store[KEYS.favorites] = list;
    send({ type: "updatePrefs", prefs: { favoriteRooms: list }, resync: false });
    decorateGrid();
    render();
  }

  function render() {
    const host = document.getElementById("selectRoom");
    if (!host || store[KEYS.helper] === false) {
      const old = document.getElementById("ivedue-rooms");
      if (old) old.remove();
      return;
    }
    const today = todayKey();
    const enabled = enabledSet();
    const fav = store[KEYS.favorites] || [];
    const nowHour = Math.floor(partsInTz(new Date().toISOString()).min / 60);
    const windowOnly = store[KEYS.windowOnly] === true;

    const dayButtons = ui.days.map((k) => {
      const a = ui.avail[k];
      const wins = a && !a.failed ? bestWindows(a, busyHours(store[KEYS.dues], k, enabled), fav, k === today ? nowHour : 0, windowOnly) : [];
      const meta = dayMeta(a, wins, k === today);
      return el("button", {
        type: "button",
        class: "ivedue-day" + (k === ui.dateKey ? " is-on" : "") + (wins && wins.length ? " has-slots" : ""),
        "aria-pressed": k === ui.dateKey ? "true" : "false",
        on: { click: () => { ui.pending = null; loadDayInTool(k); } }
      }, [
        el("span", { class: "ivedue-day-name", text: k === today ? "Today" : dayLabel(k, { weekday: "short" }) }),
        el("span", { class: "ivedue-day-date", text: dayLabel(k, { month: "short", day: "numeric" }) }),
        el("span", { class: "ivedue-day-meta", text: meta })
      ]);
    });

    const a = ui.avail[ui.dateKey];
    const busy = busyHours(store[KEYS.dues], ui.dateKey, enabled);
    const wins = a && !a.failed ? bestWindows(a, busy, fav, ui.dateKey === today ? nowHour : 0, windowOnly) : [];
    const used = a ? (a.bookedMinutes || 0) / 60 : 0;

    let slotsRow;
    if (!a) slotsRow = el("p", { class: "ivedue-note", text: "Checking rooms…" });
    else if (a.failed) slotsRow = el("p", { class: "ivedue-note", text: "Couldn’t load this day. Reload the page to try again." });
    else if (used >= 2) slotsRow = el("p", { class: "ivedue-note", text: "You’ve booked your 2 hours for this day." });
    else if (!wins.length) {
      slotsRow = el("p", {
        class: "ivedue-note",
        text: !a.freeCells
          ? ui.dateKey === today ? "No rooms left today." : "Rooms for this day aren’t open for booking yet."
          : windowOnly
            ? "No window room is free for 2 hours around your classes. Turn off Window rooms only to see every room."
            : "No 2-hour slot fits around your classes. Single free hours are still in the grid."
      });
    } else {
      slotsRow = el("div", { class: "ivedue-slots" }, rankWindows(wins, busy, 6).map((w) => {
        const on = ui.pending && ui.pending.dateKey === ui.dateKey && ui.pending.start === w.start;
        return el("button", {
          type: "button",
          class: "ivedue-slot" + (on ? " is-on" : "") + (w.best ? " is-best" : ""),
          on: { click: () => pickWindow(w) }
        }, [
          w.best ? el("span", { class: "ivedue-slot-best", text: "Best" }) : null,
          el("span", { class: "ivedue-slot-time", text: rangeLabel(w.start, 2) }),
          el("span", { class: "ivedue-slot-room", text: (w.favorite ? "★ " : "") + w.rooms[0] + (hasWindow(w.rooms[0]) ? " 🪟" : "") + (w.rooms.length > 1 ? " · " + w.rooms.length + " rooms" : "") })
        ]);
      }));
    }

    const classLine = busy.size
      ? "Your classes: " + collapse(busy).map(([s, e]) => rangeLabel(s, e - s)).join(", ")
      : "No classes on this day";

    const p = ui.pending && ui.pending.dateKey === ui.dateKey ? ui.pending : null;
    let pickHint = null;
    if (p) {
      const when = dayLabel(p.dateKey, { weekday: "short", month: "short", day: "numeric" }) + ", " + rangeLabel(p.start, 2);
      const actions = ui.confirm
        ? [
            el("span", { class: "ivedue-confirm-q", text: "Book room " + p.room + ", " + when + "?" }),
            el("button", { type: "button", class: "ivedue-btn ivedue-btn--primary", text: ui.booking ? "Booking…" : "Confirm", disabled: ui.booking, on: { click: bookPending } }),
            el("button", { type: "button", class: "ivedue-btn", text: "Cancel", disabled: ui.booking, on: { click: () => { ui.confirm = false; render(); } } })
          ]
        : [
            el("button", { type: "button", class: "ivedue-btn ivedue-btn--primary", text: "Book " + p.room + " · 2 hours", on: { click: () => { ui.confirm = true; render(); } } }),
            el("button", { type: "button", class: "ivedue-btn", text: "Copy for team", on: { click: copyForTeam } })
          ];
      pickHint = el("div", { class: "ivedue-pick-box", role: "status" }, [
        el("div", { class: "ivedue-rooms-pick" }, [
          el("span", { class: "ivedue-muted", text: "Rooms free " + rangeLabel(p.start, 2) + ":" }),
          ...p.rooms.slice(0, 12).map((r) =>
            el("button", {
              type: "button",
              class: "ivedue-room" + (r === p.room ? " is-on" : ""),
              "aria-pressed": r === p.room ? "true" : "false",
              text: r + (hasWindow(r) ? " 🪟" : ""),
              on: { click: () => { p.room = r; ui.confirm = false; decorateGrid(); render(); } }
            })
          )
        ]),
        el("div", { class: "ivedue-pick-actions" }, actions),
        el("p", { class: "ivedue-note", text: "Yellow = this room. Outlined = other free rooms at the same time. You can also click the cells yourself." })
      ]);
    }

    const panel = el("section", { id: "ivedue-rooms", class: "ivedue-rooms", "aria-label": "IveDue room finder" }, [
      el("header", { class: "ivedue-rooms-head" }, [
        el("strong", { text: "IveDue" }),
        el("span", { class: "ivedue-muted", text: ui.status })
      ]),
      bookingsBlock(today),
      el("div", { class: "ivedue-days", role: "group", "aria-label": "Day" }, dayButtons),
      el("div", { class: "ivedue-dayline" }, [
        el("span", { text: dayLabel(ui.dateKey, { weekday: "long", month: "long", day: "numeric" }) }),
        el("span", { class: "ivedue-muted", text: classLine + (used ? " · " + used + " of 2 hours booked" : "") }),
        ui.loading ? el("span", { class: "ivedue-muted", text: "Loading grid…" }) : null,
        el("button", {
          type: "button",
          class: "ivedue-toggle",
          "aria-pressed": windowOnly ? "true" : "false",
          text: "🪟 Window rooms only",
          on: { click: () => { ui.pending = null; chrome.storage.local.set({ [KEYS.windowOnly]: !windowOnly }); } }
        })
      ]),
      slotsRow,
      pickHint
    ]);

    const old = document.getElementById("ivedue-rooms");
    if (old) old.replaceWith(panel);
    else host.parentNode.insertBefore(panel, host);
  }

  // ---- Cancel a booking the user confirmed in IveDue: run the tool's own Delete, one id per page load ----
  const CANCEL_MS = 5 * 60 * 1000;
  function freshCancel() {
    const p = store[KEYS.pendingCancel];
    return p && Array.isArray(p.ids) && Date.now() - Number(p.at) < CANCEL_MS ? p : null;
  }
  function note(text) {
    const host = document.querySelector(".lti-wrapper") || document.body;
    let n = document.getElementById("ivedue-note");
    if (!n) {
      n = el("p", { id: "ivedue-note", class: "ivedue-note-bar", role: "status" });
      host.insertBefore(n, host.firstChild);
    }
    n.textContent = text;
  }
  async function runCancelOnMyBookings() {
    const p = freshCancel();
    if (!p) {
      if (store[KEYS.pendingCancel]) await chrome.storage.local.remove(KEYS.pendingCancel);
      return false;
    }
    const btnFor = (id) => document.querySelector('button.deleteRoomBooking[data-rb="' + CSS.escape(id) + '"]');
    const next = p.ids.find((id) => btnFor(id));
    if (!next) {
      await chrome.storage.local.remove(KEYS.pendingCancel);
      note("IveDue cancelled " + (p.label || "your booking") + ".");
      return false;
    }
    await chrome.storage.local.set({ [KEYS.pendingCancel]: Object.assign({}, p, { ids: p.ids.filter((id) => id !== next) }) });
    btnFor(next).click(); // opens the tool's confirm dialog
    await new Promise((r) => setTimeout(r, 400));
    const del = Array.from(document.querySelectorAll(".ui-dialog button, .ui-dialog-buttonpane button")).find((b) => /^\s*delete\s*$/i.test(b.textContent || ""));
    if (!del) {
      await chrome.storage.local.remove(KEYS.pendingCancel);
      note("Couldn’t reach the tool’s Delete step. Use the Delete button below.");
      return false;
    }
    note("Cancelling " + (p.label || "your booking") + "…");
    del.click(); // the tool deletes and reloads this page; the next id (if any) runs after the reload
    return true;
  }

  const whenLabel = (b) => dayLabel(b.dateKey, { weekday: "short", month: "short", day: "numeric" }) + " · " + rangeLabel(b.startHour, b.durationHours);

  /** "Your bookings" list with Cancel → confirm, right inside the finder. */
  function bookingsBlock(today) {
    const list = upcomingBookings(store[KEYS.bookings], today);
    if (!list.length) return el("p", { class: "ivedue-note ivedue-mine-empty", text: "You have no upcoming bookings." });
    return el("ul", { class: "ivedue-mine", "aria-label": "Your bookings" }, list.map((b) => {
      const busy = ui.cancelling === b.id;
      const asking = ui.cancelAsk === b.id && !busy;
      const actions = busy
        ? [el("span", { class: "ivedue-muted", text: "Cancelling…" })]
        : asking
          ? [
              el("span", { class: "ivedue-confirm-q", text: "Cancel this booking?" }),
              el("button", { type: "button", class: "ivedue-btn ivedue-btn--danger", text: "Yes, cancel", on: { click: () => cancelInline(b) } }),
              el("button", { type: "button", class: "ivedue-btn", text: "Keep", on: { click: () => { ui.cancelAsk = null; render(); } } })
            ]
          : [el("button", { type: "button", class: "ivedue-btn", text: "Cancel", disabled: Boolean(ui.cancelling), on: { click: () => { ui.cancelAsk = b.id; render(); } } })];
      return el("li", { class: "ivedue-mine-row" + (busy ? " is-busy" : "") }, [
        el("span", { class: "ivedue-mine-when", text: whenLabel(b) }),
        el("span", { class: "ivedue-mine-room", text: b.room + (hasWindow(b.room) ? " 🪟" : "") }),
        el("span", { class: "ivedue-mine-act" }, actions)
      ]);
    }));
  }

  // Cancel without leaving the finder: load My Bookings in a hidden frame, where this same script runs the
  // tool's own Delete (runCancelOnMyBookings). If the frame can't be used, fall back to opening My Bookings.
  function myBookingsUrl() {
    return new URL("../MyBookings/MyBookings", location.href).href + "?token=" + val("token") + "&sessionValues=" + val("hdnSessionValues");
  }
  async function cancelInline(b) {
    if (!val("token") || !val("hdnSessionValues")) return;
    ui.cancelAsk = null;
    ui.cancelling = b.id;
    ui.status = "";
    render();
    await chrome.storage.local.set({ [KEYS.pendingCancel]: { ids: b.ids.slice(0, 2), label: "room " + b.room + ", " + whenLabel(b), at: Date.now() } });
    const frame = el("iframe", { id: "ivedue-cancel-frame", src: myBookingsUrl(), "aria-hidden": "true", tabindex: "-1", style: "position:absolute;width:1px;height:1px;border:0;opacity:0;pointer-events:none" });
    const fallback = () => {
      if (!document.getElementById("ivedue-cancel-frame")) return;
      if (!freshCancel()) return finishInlineCancel(); // done, but no bookings change arrived
      frame.remove();
      location.href = myBookingsUrl(); // the old flow: My Bookings page finishes the Delete itself
    };
    frame.addEventListener("load", () => {
      let ok = false;
      try { ok = Boolean(frame.contentDocument && frame.contentDocument.getElementById("mlid")); } catch (_e) {}
      if (!ok) fallback();
    });
    setTimeout(fallback, 25000);
    document.body.append(frame);
  }

  /** Called once the frame has run Delete and synced what is left. */
  function finishInlineCancel() {
    const frame = document.getElementById("ivedue-cancel-frame");
    if (!frame || freshCancel()) return;
    const left = (store[KEYS.bookings] || []).find((x) => x.id === ui.cancelling);
    frame.remove();
    ui.status = left ? "Couldn’t cancel room " + left.room + ". Use the tool’s My Bookings." : "Booking cancelled.";
    ui.cancelling = null;
    loadDayInTool(ui.dateKey); // freed hours show up in the grid
  }

  // One click books the two highlighted hours through the tool's own click handler, after a confirm.
  // The tool itself enforces availability and the 2-hour daily limit.
  async function bookPending() {
    const p = ui.pending;
    if (!p || ui.booking) return;
    ui.booking = true;
    render();
    let done = 0;
    let error = "";
    const usedMin = (ui.avail[p.dateKey] || {}).bookedMinutes || 0;
    const hours = usedMin >= 120 ? [] : usedMin >= 60 ? [p.start] : [p.start, p.start + 1];
    if (!hours.length) error = "You’ve already booked 2 hours on this day.";
    for (const h of hours) {
      const cell = document.querySelector('#selectRoom td.bookableRoom[data-n="' + CSS.escape(p.room) + '"][data-h="' + h + '"]');
      if (!cell) { error = "That hour is no longer free."; break; }
      const result = await new Promise((resolve) => {
        const onOk = () => finish("ok");
        const onFail = (ev) => finish((ev.detail && ev.detail.message) || "The tool didn’t accept the booking.");
        const timer = setTimeout(() => finish("No answer from the booking tool."), 15000);
        function finish(r) {
          clearTimeout(timer);
          document.removeEventListener("ivedue-rooms:booked", onOk);
          document.removeEventListener("ivedue-rooms:bookfail", onFail);
          resolve(r);
        }
        document.addEventListener("ivedue-rooms:booked", onOk);
        document.addEventListener("ivedue-rooms:bookfail", onFail);
        cell.click();
      });
      if (result !== "ok") { error = result; break; }
      done += 1;
    }
    ui.booking = false;
    ui.confirm = false;
    ui.status = done && done === hours.length
      ? "Booked room " + p.room + ", " + rangeLabel(p.start, done) + "."
      : done ? "Booked 1 hour only. " + error : "Not booked. " + error;
    if (done) ui.pending = null;
    await syncBookings();
    decorateGrid();
    render();
  }

  function collapse(set) {
    const hrs = Array.from(set).sort((x, y) => x - y);
    const out = [];
    for (const h of hrs) {
      const last = out[out.length - 1];
      if (last && last[1] === h) last[1] = h + 1;
      else out.push([h, h + 1]);
    }
    return out;
  }

  function pickWindow(w) {
    ui.pending = { dateKey: ui.dateKey, start: w.start, rooms: w.rooms, room: w.rooms[0] };
    ui.confirm = false;
    if (dateKeyFromToolValue(val("fst")) !== ui.dateKey || !document.querySelector("#selectRoom td[data-h='" + w.start + "']")) {
      loadDayInTool(ui.dateKey);
    } else {
      decorateGrid();
      render();
    }
  }

  async function copyForTeam() {
    const p = ui.pending;
    if (!p) return;
    const text = "Breakout room " + p.room + " · " + dayLabel(p.dateKey, { weekday: "short", month: "short", day: "numeric" }) + " · " + rangeLabel(p.start, 2);
    try {
      await navigator.clipboard.writeText(text);
      ui.status = "Copied: " + text;
    } catch (_e) {
      ui.status = text;
    }
    render();
  }

  function applyTheme() {
    const mode = store[KEYS.dark] || "auto";
    const system = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const dark = typeof window.__ivedueDarkOn === "function"
      ? window.__ivedueDarkOn(mode, store[KEYS.darkFrom], store[KEYS.darkTo], new Date(), system)
      : mode === "on" || (mode === "auto" && system);
    document.documentElement.setAttribute("data-ivedue-dark", dark ? "on" : "off");
    document.documentElement.setAttribute("data-ivedue-tone", store[KEYS.tone] === "dim" ? "dim" : "dark");
  }

  function initDays() {
    const min = dateKeyFromToolValue(val("hdnMinDate")) || todayKey();
    const max = dateKeyFromToolValue(val("hdnMaxDate"));
    const [y, m, d] = min.split("-").map(Number);
    const days = [];
    for (let i = 0; i < 15; i += 1) {
      const k = keyFromDate(new Date(y, m - 1, d + i));
      if (max && k > max) break;
      days.push(k);
    }
    ui.days = days;
    ui.dateKey = dateKeyFromToolValue(val("fst")) || min;
  }

  chrome.storage.local.get(Object.values(KEYS), (raw) => {
    Object.assign(store, raw || {});
    applyTheme();
    if (document.getElementById("mlid")) {
      // My Bookings page: finish a confirmed cancellation first, then sync what is left.
      runCancelOnMyBookings().then((busy) => { if (!busy) syncBookings(document); });
      return;
    }
    if (freshCancel() && val("token") && val("hdnSessionValues")) {
      location.href = new URL("../MyBookings/MyBookings", location.href).href + "?token=" + val("token") + "&sessionValues=" + val("hdnSessionValues");
      return;
    }
    if (!document.getElementById("selectRoom")) return;
    initDays();
    const current = parseAvailability(document.getElementById("selectRoom"));
    if (current.rooms.length && ui.dateKey === todayKey()) ui.avail[ui.dateKey] = Object.assign(current, { live: true });
    decorateGrid();
    render();
    prefetchDays();
    syncBookings();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const relevant = Object.values(KEYS).filter((k) => k in changes);
    if (!relevant.length) return;
    for (const k of relevant) store[k] = changes[k].newValue;
    if (KEYS.bookings in changes) finishInlineCancel();
    applyTheme();
    decorateGrid();
    render();
  });

  document.addEventListener("ivedue-rooms:loaded", () => {
    ui.loading = false;
    const k = dateKeyFromToolValue(val("fst")) || ui.dateKey;
    const grid = document.getElementById("selectRoom");
    if (grid) ui.avail[k] = parseAvailability(grid);
    decorateGrid();
    render();
  });
  document.addEventListener("ivedue-rooms:error", () => {
    ui.loading = false;
    ui.status = "The room grid didn’t load. Reload the page to try again.";
    render();
  });
  document.addEventListener("ivedue-rooms:booked", () => {
    const grid = document.getElementById("selectRoom");
    const before = (ui.avail[ui.dateKey] || {}).bookedMinutes || 0;
    if (grid) ui.avail[ui.dateKey] = Object.assign(parseAvailability(grid), { bookedMinutes: before + 60 }); // #st is not refreshed by the tool
    syncBookings();
    decorateGrid();
    render();
  });
})();
