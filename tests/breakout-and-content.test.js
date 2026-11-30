import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import {
  computeDayScheduleAndGaps,
  localDateHourToIso,
  formatTeamBookingMessage,
  roomBookingToDueItem,
  buildBookingIcs
} from "../extension/src/utils/breakout-utils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("computeDayScheduleAndGaps spots 2h+ free windows between Ivey classes and ignores 11:59pm homework DDL", () => {
  const dues = [
    {
      id: "ev-fin",
      source: "calendar_event",
      courseId: "1001",
      courseCode: "9084 FIN",
      title: "Session 10",
      dueAt: localDateHourToIso("2026-11-30", 9, 0, "America/Toronto"),
      endAt: localDateHourToIso("2026-11-30", 11, 0, "America/Toronto"),
      locationName: "1340"
    },
    {
      id: "ev-ops",
      source: "calendar_event",
      courseId: "1002",
      courseCode: "9086 OPS",
      title: "Session 10",
      dueAt: localDateHourToIso("2026-11-30", 14, 0, "America/Toronto"),
      endAt: localDateHourToIso("2026-11-30", 16, 0, "America/Toronto"),
      locationName: "1340"
    },
    {
      id: "asn-1",
      source: "assignment",
      courseId: "1001",
      courseCode: "9084 FIN",
      title: "Handbook Due",
      dueAt: localDateHourToIso("2026-11-30", 12, 0, "America/Toronto")
    }
  ];

  const { busy, gaps } = computeDayScheduleAndGaps(dues, "2026-11-30", { timeZone: "America/Toronto" });
  assert.equal(busy.length, 2, "Assignment deadline must NOT count as a classroom block");
  assert.ok(gaps.some((g) => g.startHour === 11 && g.endHour === 14 && g.canFit2h === true), "11 AM - 2 PM 3h gap fits 2h booking");
  assert.ok(gaps.some((g) => g.startHour === 16 && g.endHour === 21 && g.canFit2h === true), "4 PM - 9 PM evening gap fits 2h booking");

  const shareMsg = formatTeamBookingMessage({ room: "1231", dateKey: "2026-11-30", startHour: 11, durationHours: 2 });
  assert.match(shareMsg, /Breakout Room 1231 .* 11 AM – 1 PM \(2h\)/);

  const booking = {
    id: "room-2026-11-30-11-1231",
    room: "1231",
    dateKey: "2026-11-30",
    startHour: 11,
    durationHours: 2,
    startAt: localDateHourToIso("2026-11-30", 11, 0, "America/Toronto"),
    endAt: localDateHourToIso("2026-11-30", 13, 0, "America/Toronto"),
    note: "DCF Prep"
  };
  const dueItem = roomBookingToDueItem(booking);
  assert.equal(dueItem.isRoomBooking, true);
  assert.equal(dueItem.courseCode, "Breakout");
  assert.match(buildBookingIcs(booking), /SUMMARY:\[Breakout\] Breakout Room 1231/);
});

function bootEnhance(html, url, { stored = {}, granted = false, mirror = null, storageNeverAnswers = false } = {}) {
  const scriptSrc = fs.readFileSync(path.join(repoRoot, "extension/src/content/canvas-enhance.js"), "utf8");
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  if (mirror) dom.window.localStorage.setItem("ivedue:prefs", JSON.stringify(mirror));
  const sent = [];
  const saved = [];
  dom.window.matchMedia = () => ({ matches: false, addEventListener: () => {} });
  dom.window.chrome = {
    storage: {
      local: { get: (_keys, cb) => { if (!storageNeverAnswers) cb(stored); }, set: (patch) => { saved.push(patch); } },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      sendMessage: (msg, cb) => {
        sent.push(msg);
        cb({ ok: true, granted: msg.type === "requestRoomsAccess" ? true : granted });
      }
    }
  };
  dom.virtualConsole?.removeAllListeners?.("jsdomError"); // jsdom logs "reload not implemented"
  dom.window.eval(scriptSrc);
  return { doc: dom.window.document, sent, saved };
}

test("canvas-enhance.js: a light switch at the bottom of the nav flips dark mode on and off", () => {
  const dark = bootEnhance(`<html><body>${NAV}<main></main></body></html>`, "https://learn.ivey.ca/", { stored: { "prefs.canvasDarkMode": "on", "prefs.canvasSidebarDeclutter": true } });
  const menu = dark.doc.getElementById("menu");
  const btn = dark.doc.querySelector("#ivedue-lights-li button");
  assert.ok(btn, "switch present");
  assert.equal(menu.lastElementChild.id, "ivedue-lights-li", "last in the nav");
  assert.equal(menu.lastElementChild.previousElementSibling.id, "ivedue-sidebar-more-li", "More sits just above it");
  assert.equal(btn.getAttribute("aria-pressed"), "true");
  btn.click();
  assert.deepEqual(JSON.parse(JSON.stringify(dark.saved)), [{ "prefs.canvasDarkMode": "off" }]);
  assert.equal(dark.doc.documentElement.getAttribute("data-ivedue-dark"), "off", "flips at once, before storage echoes");

  const light = bootEnhance(`<html><body>${NAV}<main></main></body></html>`, "https://learn.ivey.ca/", { stored: { "prefs.canvasDarkMode": "auto", "prefs.canvasSidebarDeclutter": false } });
  const lbtn = light.doc.querySelector("#ivedue-lights-li button");
  assert.equal(lbtn.getAttribute("aria-pressed"), "false");
  lbtn.click();
  assert.deepEqual(JSON.parse(JSON.stringify(light.saved)), [{ "prefs.canvasDarkMode": "on" }]);
});

const NAV = `<ul id="menu" class="ic-app-header__menu-list">
  <li><a href="/profile"><span class="menu-item__text">Account</span></a></li>
  <li><a href="/"><span class="menu-item__text">Dashboard</span></a></li>
  <li><a href="/courses"><span class="menu-item__text">Courses</span></a></li>
  <li><a href="/accounts/1/external_tools/735?toolId=breakout-rooms-735"><span class="menu-item__text">Breakout Rooms</span></a></li>
  <li><a href="/accounts/1/external_tools/901"><span class="menu-item__text">Library Tool</span></a></li>
  <li><a href="/accounts/1/external_tools/902"><span class="menu-item__text">Extra Survey</span></a></li>
</ul>`;
const BREAKOUT_URL = "https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735";

test("canvas-enhance.js: dark mode, More fold, and Connect prompt when the room tool is not connected", async () => {
  const { doc, sent } = bootEnhance(`<!DOCTYPE html><html><body>${NAV}<main id="content"></main></body></html>`, BREAKOUT_URL, {
    stored: { "prefs.canvasDarkMode": "on", "prefs.canvasSidebarDeclutter": true, "prefs.canvasBreakoutHelper": true }
  });
  assert.equal(doc.documentElement.getAttribute("data-ivedue-dark"), "on");
  assert.equal(doc.querySelectorAll("#menu li.ivedue-nav-secondary").length, 2, "Library Tool & Extra Survey folded");
  assert.equal(doc.querySelector("#menu .menu-item__text").textContent, "Account", "labels untouched");
  assert.ok([...doc.querySelectorAll(".menu-item__text")].some((n) => n.textContent === "Breakout"));
  const moreBtn = doc.querySelector(".ivedue-sidebar-more-btn");
  assert.equal(moreBtn.querySelector(".ivedue-more-long").textContent, "More (2)");
  moreBtn.click();
  assert.equal(doc.documentElement.getAttribute("data-ivedue-sidebar-expanded"), "on");
  assert.equal(moreBtn.getAttribute("aria-expanded"), "true");

  await new Promise((r) => setTimeout(r, 0)); // access check answers asynchronously
  assert.equal(doc.documentElement.getAttribute("data-ivedue-rooms"), "off");
  const bar = doc.getElementById("ivedue-bo-bar");
  assert.ok(bar, "connect prompt shown");
  [...bar.querySelectorAll("button")].find((b) => b.textContent === "Connect Breakout Rooms").click();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(sent.map((m) => m.type), ["roomsAccess", "requestRoomsAccess"]);
  assert.ok(!sent.some((m) => m.type === "saveRoomBooking"), "never writes bookings itself");
});

test("canvas-enhance.js: no prompt once connected, none off the Breakout page, and dark paints before storage answers", async () => {
  const connected = bootEnhance(`<html><body>${NAV}<main id="content"></main></body></html>`, BREAKOUT_URL, {
    stored: { "prefs.canvasBreakoutHelper": true },
    granted: true
  });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(connected.doc.getElementById("ivedue-bo-bar"), null);

  const dash = bootEnhance(`<html><body>${NAV}<main id="content"></main></body></html>`, "https://learn.ivey.ca/", {
    mirror: { dark: "on", sidebar: true, breakout: true },
    storageNeverAnswers: true
  });
  assert.equal(dash.doc.documentElement.getAttribute("data-ivedue-dark"), "on", "mirror applies dark with no storage round-trip");
  assert.equal(dash.doc.getElementById("ivedue-bo-bar"), null);
  assert.equal(dash.sent.length, 0, "dashboard sends no messages");
});

test("canvas-enhance.js sidebar declutter stays idempotent across DOM mutations without duplicating More", async () => {
  const scriptSrc = fs.readFileSync(path.join(repoRoot, "extension/src/content/canvas-enhance.js"), "utf8");
  const html = `<!DOCTYPE html><html><body>
    <ul id="menu" class="ic-app-header__menu-list">
      <li><a href="/profile"><span class="menu-item__text">Account</span></a></li>
      <li><a href="/"><span class="menu-item__text">Dashboard</span></a></li>
      <li><a href="/courses"><span class="menu-item__text">Courses</span></a></li>
      <li><a href="/groups"><span class="menu-item__text">Groups</span></a></li>
      <li><a href="/calendar"><span class="menu-item__text">Calendar</span></a></li>
      <li><a href="/conversations"><span class="menu-item__text">Inbox</span></a></li>
      <li><a href="/accounts/1/external_tools/735"><span class="menu-item__text">Breakout Rooms</span></a></li>
      <li><a href="/accounts/1/external_tools/901"><span class="menu-item__text">Library</span></a></li>
      <li><a href="/accounts/1/external_tools/902"><span class="menu-item__text">Zoom</span></a></li>
    </ul>
  </body></html>`;

  const dom = new JSDOM(html, {
    url: "https://learn.ivey.ca/accounts/1/external_tools/735",
    runScripts: "outside-only"
  });

  let onChangedCb = null;
  dom.window.matchMedia = () => ({ matches: true, addEventListener: () => {} });
  dom.window.chrome = {
    storage: {
      local: {
        get: (_keys, cb) => cb({ "prefs.canvasDarkMode": "auto", "prefs.canvasSidebarDeclutter": true })
      },
      onChanged: { addListener: (cb) => { onChangedCb = cb; } }
    }
  };

  dom.window.eval(scriptSrc);
  const doc = dom.window.document;
  const menu = doc.getElementById("menu");

  // Simulate repeated storage updates + dynamic nav item insertion triggering MutationObserver
  onChangedCb({ "prefs.canvasSidebarDeclutter": { newValue: true } }, "local");
  const extraLi = doc.createElement("li");
  extraLi.innerHTML = '<a href="/accounts/1/external_tools/903"><span class="menu-item__text">Studio</span></a>';
  menu.appendChild(extraLi);

  await new Promise((r) => setTimeout(r, 320));

  assert.equal(doc.querySelectorAll(".ivedue-sidebar-more-li").length, 1);
  assert.equal(doc.querySelectorAll(".ivedue-sidebar-more-btn").length, 1);
  assert.equal(doc.querySelector(".ivedue-more-long").textContent, "More (3)");
  assert.equal(doc.querySelectorAll("#ivedue-lights-li").length, 1, "one light switch");
  assert.equal(menu.lastElementChild.id, "ivedue-lights-li");
});
