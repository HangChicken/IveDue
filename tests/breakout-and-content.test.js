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

test("canvas-enhance.js applies Dark Mode, sidebar declutter labels, and Breakout Rooms Smart Assistant in jsdom", () => {
  const scriptSrc = fs.readFileSync(path.join(repoRoot, "extension/src/content/canvas-enhance.js"), "utf8");
  const html = `<!DOCTYPE html><html><body>
    <ul id="menu" class="ic-app-header__menu-list">
      <li><a href="/profile"><span class="menu-item__text">Account</span></a></li>
      <li><a href="/"><span class="menu-item__text">Dashboard</span></a></li>
      <li><a href="/courses"><span class="menu-item__text">Courses</span></a></li>
      <li><a href="/accounts/1/external_tools/735?toolId=breakout-rooms-735"><span class="menu-item__text">Breakout Rooms</span></a></li>
      <li><a href="/accounts/1/external_tools/901"><span class="menu-item__text">Library Tool</span></a></li>
      <li><a href="/accounts/1/external_tools/902"><span class="menu-item__text">Extra Survey</span></a></li>
    </ul>
    <main id="content">
      <table>
        <thead><tr><th>Room</th><th>6am</th><th>1pm</th><th>2pm</th><th>3pm</th></tr></thead>
        <tbody>
          <tr><td>0122</td><td></td><td data-available="true"></td><td data-available="true"></td><td></td></tr>
          <tr><td>1231</td><td></td><td data-available="true"></td><td data-available="true"></td><td data-available="true"></td></tr>
        </tbody>
      </table>
    </main>
  </body></html>`;

  const dom = new JSDOM(html, {
    url: "https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735",
    runScripts: "outside-only"
  });

  const savedMessages = [];
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const storedData = {
    "prefs.canvasDarkMode": "on",
    "prefs.canvasSidebarDeclutter": true,
    "prefs.canvasBreakoutHelper": true,
    "prefs.favoriteRooms": ["1231"],
    "prefs.displayTimeZone": "America/Toronto",
    "term.dues": [
      {
        id: "ev1",
        source: "calendar_event",
        courseId: "1001",
        courseCode: "9084",
        title: "Session 10",
        dueAt: localDateHourToIso(todayStr, 10, 0, "America/Toronto"),
        endAt: localDateHourToIso(todayStr, 12, 0, "America/Toronto")
      }
    ],
    "term.roomBookings": []
  };

  dom.window.matchMedia = () => ({ matches: false, addEventListener: () => {} });
  dom.window.chrome = {
    storage: {
      local: { get: (_keys, cb) => cb(storedData) },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      sendMessage: (msg, cb) => {
        savedMessages.push(msg);
        cb({ ok: true, state: { "term.roomBookings": [msg.booking] } });
      }
    }
  };

  dom.window.eval(scriptSrc);
  const doc = dom.window.document;

  assert.equal(doc.documentElement.getAttribute("data-ivedue-dark"), "on");
  assert.equal(doc.documentElement.getAttribute("data-ivedue-sidebar"), "on");
  assert.equal(doc.querySelectorAll("#menu li.ivedue-nav-secondary").length, 2, "Library Tool & Extra Survey folded");
  const moreBtn = doc.querySelector(".ivedue-sidebar-more-btn");
  assert.ok(moreBtn && moreBtn.textContent.includes("More (2)"));
  moreBtn.click();
  assert.equal(doc.documentElement.getAttribute("data-ivedue-sidebar-expanded"), "on");

  const bar = doc.getElementById("ivedue-bo-bar");
  assert.ok(bar, "Breakout Assistant bar mounted cleanly");
  assert.match(bar.textContent, /Breakout Assistant/);
  assert.match(bar.textContent, /12 PM/);

  // Same-origin grid highlights consecutive 2h slots
  assert.ok(doc.querySelectorAll("td.ivedue-grid-2h-hot").length >= 4);

  // Quick log button sends saveRoomBooking runtime message
  const saveBtn = Array.from(bar.querySelectorAll("button")).find((b) => b.textContent === "Save to IveDue");
  assert.ok(saveBtn);
  saveBtn.click();
  assert.equal(savedMessages.length, 1);
  assert.equal(savedMessages[0].type, "saveRoomBooking");
  assert.equal(savedMessages[0].booking.room, "1231");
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
  assert.equal(doc.querySelector(".ivedue-sidebar-more-btn").textContent, "More (3)");
});
