import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createStorageManager, STORAGE_KEYS } from "../extension/src/services/storage-manager.js";

const ctx = { globalThis: {} };
ctx.window = ctx;
vm.runInNewContext(fs.readFileSync(new URL("../extension/src/content/dark-pref.js", import.meta.url), "utf8"), ctx);
const darkOn = ctx.__ivedueDarkOn;
const at = (h, m = 0) => new Date(2026, 10, 30, h, m);

test("scheduled dark mode handles windows that cross midnight and same-day windows", () => {
  assert.equal(darkOn("schedule", "19:00", "07:00", at(18, 59), false), false);
  assert.equal(darkOn("schedule", "19:00", "07:00", at(19, 0), false), true);
  assert.equal(darkOn("schedule", "19:00", "07:00", at(2, 30), false), true);
  assert.equal(darkOn("schedule", "19:00", "07:00", at(7, 0), false), false);
  assert.equal(darkOn("schedule", "13:00", "15:00", at(14, 0), false), true);
  assert.equal(darkOn("schedule", "13:00", "15:00", at(16, 0), false), false);
  assert.equal(darkOn("schedule", "bad", "", at(20, 0), false), true, "falls back to 19:00–07:00");
  assert.equal(darkOn("auto", null, null, at(12), true), true);
  assert.equal(darkOn("off", null, null, at(12), true), false);
  assert.equal(darkOn("on", null, null, at(12), false), true);
});

test("dark schedule and tone prefs are validated before they are stored", async () => {
  const mem = {};
  const area = {
    get: async (keys) => Object.fromEntries((keys || Object.keys(mem)).filter((k) => k in mem).map((k) => [k, mem[k]])),
    set: async (obj) => Object.assign(mem, obj),
    remove: async (keys) => [].concat(keys).forEach((k) => delete mem[k])
  };
  const storage = createStorageManager(area);
  let state = await storage.updatePrefs({ canvasDarkMode: "schedule", canvasDarkFrom: "20:30", canvasDarkTo: "25:00", canvasDarkTone: "dim" });
  assert.equal(state[STORAGE_KEYS.CANVAS_DARK_MODE], "schedule");
  assert.equal(state[STORAGE_KEYS.CANVAS_DARK_FROM], "20:30");
  assert.equal(state[STORAGE_KEYS.CANVAS_DARK_TO], "07:00", "invalid time ignored");
  assert.equal(state[STORAGE_KEYS.CANVAS_DARK_TONE], "dim");
  state = await storage.updatePrefs({ canvasDarkMode: "sometimes", canvasDarkTone: "neon" });
  assert.equal(state[STORAGE_KEYS.CANVAS_DARK_MODE], "schedule");
  assert.equal(state[STORAGE_KEYS.CANVAS_DARK_TONE], "dim");
});
