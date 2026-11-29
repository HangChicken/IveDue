/**
 * UI ↔ storage / Service Worker bridge.
 * - 0 ms first paint: read chrome.storage.local directly (no SW round-trip).
 * - All mutations go through SW messages (single writer, atomic queue in storage-manager).
 */

import { ALL_STORAGE_KEYS, createDefaultState, createDefaultSyncStatus, STORAGE_KEYS } from "../services/storage-manager.js";

export { STORAGE_KEYS };

export async function readState() {
  const defaults = createDefaultState();
  let raw = {};
  try {
    raw = await chrome.storage.local.get(ALL_STORAGE_KEYS);
  } catch {
    raw = {};
  }
  const state = { ...defaults, ...raw };
  state[STORAGE_KEYS.SYNC_STATUS] = { ...createDefaultSyncStatus(), ...(raw[STORAGE_KEYS.SYNC_STATUS] || {}) };
  for (const k of [
    STORAGE_KEYS.TERM_DUES,
    STORAGE_KEYS.TERM_GRADES,
    STORAGE_KEYS.TERM_FILES,
    STORAGE_KEYS.TERM_GROUPS,
    STORAGE_KEYS.TERM_ROOM_BOOKINGS,
    STORAGE_KEYS.TERM_ANNOUNCEMENTS,
    STORAGE_KEYS.TERM_NOTIFICATIONS,
    STORAGE_KEYS.CATALOG_COURSES,
    STORAGE_KEYS.FAVORITE_ROOMS
  ]) {
    if (!Array.isArray(state[k])) state[k] = [];
  }
  for (const k of [
    STORAGE_KEYS.MANUAL_OVERRIDES,
    STORAGE_KEYS.KNOWN_IDS,
    STORAGE_KEYS.DDL_CHANGE_ACKS,
    STORAGE_KEYS.SEEN_NOTIFICATION_IDS,
    STORAGE_KEYS.COURSE_OVERRIDES,
    STORAGE_KEYS.GRADE_ALLOCATIONS,
    STORAGE_KEYS.CATALOG_FILES_CACHE
  ]) {
    if (!state[k] || typeof state[k] !== "object") state[k] = {};
  }
  return state;
}

/** Calls `cb()` (coalesced to one call per animation frame) whenever local storage changes. */
export function onStateChange(cb) {
  let scheduled = false;
  const listener = (_changes, area) => {
    if (area !== "local" || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      cb();
    });
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export async function send(message) {
  try {
    const res = await chrome.runtime.sendMessage(message);
    return res ?? { ok: false, error: "No response from background" };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export const requestSync = (force = false) => send({ type: "sync", force, reason: force ? "manual" : "ui_open" });

export async function openFullView(hash = "") {
  const url = chrome.runtime.getURL(`index.html${hash}`);
  try {
    await chrome.tabs.create({ url });
  } catch {
    // ignore — popup closes either way
  }
}

export const SIGN_IN_URL = "https://learn.ivey.ca/";
