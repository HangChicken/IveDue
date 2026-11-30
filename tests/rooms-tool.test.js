import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { isAllowedSender, handleRuntimeMessage } from "../extension/src/background.js";
import { createStorageManager, STORAGE_KEYS } from "../extension/src/services/storage-manager.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(repoRoot, "extension/src/content/rooms-tool.js"), "utf8");

function loadHelpers(html = "<body></body>") {
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  dom.window.eval(src); // no chrome.* → only pure helpers are exposed
  const raw = dom.window.__IVEDUE_ROOMS_TEST__;
  const plain = (v) => JSON.parse(JSON.stringify(v, (_k, x) => (x instanceof dom.window.Set ? [...x] : x))); // jsdom-realm → node values
  const api = Object.fromEntries(Object.entries(raw).map(([k, fn]) => [k, (...args) => {
    const out = fn(...args);
    return out instanceof dom.window.Set ? new Set(out) : typeof out === "string" ? out : plain(out);
  }]));
  return { api, doc: dom.window.document };
}

// Shape copied from the real tool (apps2.ivey.ca/lti/RoomBooking): bookable cells carry data-h/data-n.
const cell = (room, h, free) =>
  free
    ? `<td class="selectRoomCell bookableRoom" data-r="x" data-h="${h}" data-m="00" data-n="${room}" title="Room ${room} @ ${h}">&nbsp;</td>`
    : `<td class="selectRoomCell">&nbsp;</td>`;
const row = (room, freeHours) =>
  `<tr><td class="headerRoomCell">${room}</td>${[9, 10, 11, 12, 13, 14].map((h) => cell(room, h, freeHours.includes(h))).join("")}</tr>`;
const GRID = `<div id="selectRoom"><div class="roomOptionContainer"><table class="ic-Table"><tbody>
  ${row("0122", [9, 10, 13])}
  ${row("1231", [10, 11, 12])}
  ${row("1204", [])}
</tbody></table></div><input type="hidden" id="st" value="60"></div>`;

test("parseAvailability reads bookable hours per room and minutes already booked", () => {
  const { api, doc } = loadHelpers(GRID);
  const a = api.parseAvailability(doc.getElementById("selectRoom"));
  assert.deepEqual(a.rooms.map((r) => [r.room, [...r.free]]), [
    ["0122", [9, 10, 13]],
    ["1231", [10, 11, 12]],
    ["1204", []]
  ]);
  assert.equal(a.bookedMinutes, 60);
});

test("bestWindows keeps 2h runs that avoid class hours, favorites first, and skips past hours", () => {
  const { api, doc } = loadHelpers(GRID);
  const a = api.parseAvailability(doc.getElementById("selectRoom"));
  const wins = api.bestWindows(a, new Set([11]), ["1231"], 0);
  assert.deepEqual(wins.map((w) => [w.start, [...w.rooms]]), [[9, ["0122"]]], "10–12 and 11–1 clash with the 11 AM class");

  const free = api.bestWindows(a, new Set(), ["1231"], 0);
  assert.deepEqual(free.map((w) => [w.start, [...w.rooms]]), [[9, ["0122"]], [10, ["1231"]], [11, ["1231"]]]);
  assert.equal(free[1].favorite, true);
  assert.deepEqual(api.bestWindows(a, new Set(), [], 10).map((w) => w.start), [10, 11], "today: nothing before now");
});

test("busyHours blocks class events of enabled courses only, in Toronto time", () => {
  const { api } = loadHelpers();
  const dues = [
    { source: "calendar_event", courseId: "1", dueAt: "2026-11-30T14:40:00Z", endAt: "2026-11-30T16:10:00Z" }, // 9:40–11:10
    { source: "calendar_event", courseId: "2", dueAt: "2026-11-30T20:00:00Z" },
    { source: "assignment", courseId: "1", dueAt: "2026-11-30T17:00:00Z" }
  ];
  assert.deepEqual([...api.busyHours(dues, "2026-11-30", new Set(["1"]))].sort(), [10, 11, 9]);
  assert.deepEqual([...api.busyHours(dues, "2026-11-30", null)].sort((a, b) => a - b), [9, 10, 11, 15]);
});

test("parseMyBookings merges back-to-back hours in the same room", () => {
  const li = (room, t, id) =>
    `<li><div class="ig-title">${room}</div><div class="ig-details__item">${t}</div><button data-rb="${id}">Delete</button></li>`;
  const { api, doc } = loadHelpers(`<input id="mlid">
    <div class="item-group"><h2 class="ig-header-title"><i></i> November 30, 2026</h2><ul class="ig-list">
      ${li("0123", "8:00 AM - 9:00 AM", "a")}${li("0123", "9:00 AM - 10:00 AM", "b")}
    </ul></div>
    <div class="item-group"><h2 class="ig-header-title">December 2, 2026</h2><ul class="ig-list">${li("1231", "1:00 PM - 2:00 PM", "c")}</ul></div>`);
  assert.deepEqual(JSON.parse(JSON.stringify(api.parseMyBookings(doc))), [
    { id: "rb-a+b", room: "0123", dateKey: "2026-11-30", startHour: 8, durationHours: 2 },
    { id: "rb-c", room: "1231", dateKey: "2026-12-02", startHour: 13, durationHours: 1 }
  ]);
  assert.equal(api.rangeLabel(14, 2), "2–4 PM");
  assert.equal(api.rangeLabel(11, 2), "11 AM–1 PM");
});

test("isAllowedSender: content scripts get a short allowlist, extension pages get everything", () => {
  const id = "abc";
  const page = { id, url: "chrome-extension://abc/index.html" };
  const cs = { id, url: "https://learn.ivey.ca/", tab: { id: 1 } };
  assert.equal(isAllowedSender({ type: "signOut" }, page, id), true);
  assert.equal(isAllowedSender({ type: "signOut" }, cs, id), false);
  assert.equal(isAllowedSender({ type: "clearCache" }, cs, id), false);
  assert.equal(isAllowedSender({ type: "syncRoomBookings" }, cs, id), true);
  assert.equal(isAllowedSender({ type: "updatePrefs", prefs: { favoriteRooms: ["1"] } }, cs, id), true);
  assert.equal(isAllowedSender({ type: "updatePrefs", prefs: { enabledCourseIds: [] } }, cs, id), false);
  assert.equal(isAllowedSender({ type: "getState" }, { id: "other", url: page.url }, id), false);
});

test("syncRoomBookings replaces stored bookings with validated tool data", async () => {
  const mem = {};
  const area = {
    get: async (keys) => Object.fromEntries((keys || Object.keys(mem)).filter((k) => k in mem).map((k) => [k, mem[k]])),
    set: async (obj) => Object.assign(mem, obj),
    remove: async (keys) => [].concat(keys).forEach((k) => delete mem[k])
  };
  const storage = createStorageManager(area);
  const res = await handleRuntimeMessage(
    {
      type: "syncRoomBookings",
      bookings: [
        { id: "rb-a+b", room: "0123", dateKey: "2026-11-30", startHour: 8, durationHours: 2 },
        { room: "<img>", dateKey: "bad", startHour: 8 }
      ]
    },
    { storage, onStateMutated: async () => {} }
  );
  assert.equal(res.ok, true);
  assert.equal(res.count, 1);
  const saved = mem[STORAGE_KEYS.TERM_ROOM_BOOKINGS][0];
  assert.equal(saved.startAt, "2026-11-30T13:00:00.000Z");
  assert.equal(saved.endAt, "2026-11-30T15:00:00.000Z");
});

test("rankWindows prefers sensible hours near your classes and favourites, shown in time order", () => {
  const { api } = loadHelpers();
  // bestWindows never returns windows that overlap a class, so none here overlap 9 AM–6 PM
  const wins = [6, 7, 18, 19, 20, 21].map((start) => ({ start, rooms: ["0122"], favorite: start === 20 }));
  const top = api.rankWindows(wins, new Set([9, 10, 11, 12, 13, 14, 15, 16, 17]), 3);
  assert.deepEqual(top.map((w) => w.start), [18, 19, 20], "early 6/7 AM drop out; slots right after class win");
  assert.equal(top.find((w) => w.best).start, 20, "favourite room wins the Best tag");
  const freeDay = api.rankWindows([6, 7, 12, 13, 18].map((start) => ({ start, rooms: ["x"] })), new Set(), 2);
  assert.deepEqual(freeDay.map((w) => w.start), [12, 13], "free day: midday first, no 6 AM");
});

test("dayMeta says 'not open' for a day with no bookable cells instead of 'full'", () => {
  const { api } = loadHelpers();
  assert.equal(api.dayMeta({ rooms: [], freeCells: 0, bookedMinutes: 0 }, [], false), "not open");
  assert.equal(api.dayMeta({ rooms: [], freeCells: 0, bookedMinutes: 0 }, [], true), "none left");
  assert.equal(api.dayMeta({ rooms: [], freeCells: 5, bookedMinutes: 0 }, [], false), "1h only");
  assert.equal(api.dayMeta({ rooms: [], freeCells: 5, bookedMinutes: 120 }, [{}], false), "booked");
  assert.equal(api.dayMeta({ rooms: [], freeCells: 5, bookedMinutes: 0 }, [{}, {}], false), "2 slots");
});

test("window rooms: marked by number and filterable in bestWindows", () => {
  const { api } = loadHelpers();
  assert.equal(api.hasWindow("1231"), true);
  assert.equal(api.hasWindow("Room 3104"), true);
  assert.equal(api.hasWindow("0122"), false);
  const avail = { rooms: [{ room: "0122", free: [10, 11] }, { room: "1231", free: [10, 11] }, { room: "1204", free: [13, 14] }] };
  const all = api.bestWindows(avail, new Set(), [], 0);
  assert.deepEqual(all.map((w) => w.start), [10, 13]);
  const win = api.bestWindows(avail, new Set(), [], 0, true);
  assert.deepEqual(win.map((w) => [w.start, w.rooms]), [[10, ["1231"]]], "window-only drops rooms without a window");
});

test("upcomingBookings lists tool bookings from today on, with the tool ids to delete", () => {
  const { api } = loadHelpers();
  const list = api.upcomingBookings([
    { id: "rb-111+112", room: "1231", dateKey: "2026-12-02", startHour: 13, durationHours: 2 },
    { id: "rb-90", room: "0122", dateKey: "2026-11-29", startHour: 9, durationHours: 1 },
    { id: "local-1", room: "2101", dateKey: "2026-12-03", startHour: 9, durationHours: 1 },
    { id: "rb-120", room: "2104", dateKey: "2026-12-01", startHour: 9, durationHours: 1 }
  ], "2026-11-30");
  assert.deepEqual(list.map((b) => [b.room, b.ids]), [["2104", ["120"]], ["1231", ["111", "112"]]]);
});
