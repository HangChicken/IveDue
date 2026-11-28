/**
 * DOM-level UI tests in jsdom with a minimal mock `chrome.*`.
 * Covers Handoff #006/#007: P1-1 (mailto), P1-B (first-run states), P2-2, P2-4, P2-5.
 */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!DOCTYPE html><html><body><div id='app'></div></body></html>", { url: "chrome-extension://test/index.html" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.CSS = { escape: (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`) };
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);

// ---- mock chrome ----
let store = {};
let onSend = async () => ({ ok: true });
const listeners = [];
globalThis.chrome = {
  storage: {
    local: {
      get: async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, structuredClone(store[k])])),
      set: async (patch) => {
        Object.assign(store, structuredClone(patch));
        listeners.forEach((l) => l(patch, "local"));
      }
    },
    onChanged: { addListener: (l) => listeners.push(l), removeListener: () => {} }
  },
  runtime: { sendMessage: (m) => onSend(m), getURL: (p) => p },
  tabs: { create: async () => ({}) }
};

const { h, extLink } = await import("../extension/src/utils/dom.js");
const { firstRunState, bannerDuplicatesFirstRun } = await import("../extension/src/components/empty-states.js");
const { createController } = await import("../extension/src/utils/controller.js");

function v(state, extra = {}) {
  return {
    state: { "term.dues": [], "term.lastSync": null, "sync.status": { state: "idle" }, ...state },
    syncing: false,
    bgUnavailable: false,
    neverSynced: !state["term.lastSync"],
    ...extra
  };
}

describe("dom.js", () => {
  test("P1-1 / P2-N1: extLink renders mailto only when allowed, with target=_blank", () => {
    const a = extLink("mailto:prof@ivey.ca", { allowMailto: true }, "mail");
    assert.equal(a.tagName, "A");
    assert.equal(a.getAttribute("href"), "mailto:prof@ivey.ca");
    assert.equal(a.getAttribute("target"), "_blank");
    assert.equal(a.hasAttribute("allowMailto"), false);
    assert.equal(extLink("mailto:prof@ivey.ca", {}, "mail").tagName, "SPAN");
  });

  test("extLink rejects non-https", () => {
    for (const bad of ["http://x.example", "javascript:alert(1)", "data:text/html,x", ""]) {
      assert.equal(extLink(bad, { allowMailto: true }, "x").tagName, "SPAN", bad);
    }
    const ok = extLink("https://learn.ivey.ca/courses/1", {}, "x");
    assert.equal(ok.getAttribute("target"), "_blank");
    assert.equal(ok.getAttribute("rel"), "noopener noreferrer");
  });

  test("P2-5: h() refuses raw-HTML sinks", () => {
    for (const key of ["innerHTML", "outerHTML", "srcdoc", "insertAdjacentHTML"]) {
      assert.throws(() => h("div", { [key]: "<img src=x onerror=alert(1)>" }), /not allowed/, key);
    }
    assert.equal(h("div", { text: "<b>x</b>" }).innerHTML, "&lt;b&gt;x&lt;/b&gt;");
  });
});

describe("P1-B first-run states (never 'Nothing due' before a successful sync)", () => {
  const retry = () => {};
  const text = (el) => (el ? el.textContent : "");
  test("pending sync → spinner", () => {
    assert.match(text(firstRunState(v({}, { syncing: true }), { onRetry: retry })), /Syncing/);
    assert.match(text(firstRunState(v({ "sync.status": { state: "idle" } }), { onRetry: retry })), /Syncing/);
  });
  test("error / offline / stale syncing / SW unreachable → Not synced + Retry", () => {
    for (const state of ["error", "offline", "syncing"]) {
      const el = firstRunState(v({ "sync.status": { state } }), { onRetry: retry });
      assert.match(text(el), /Not synced yet/, state);
      assert.ok(el.querySelector("button"), state);
      assert.equal(bannerDuplicatesFirstRun(v({ "sync.status": { state } })), true, `${state}: one Retry, not two`);
    }
    assert.match(text(firstRunState(v({}, { bgUnavailable: true }), { onRetry: retry })), /Background service unavailable/);
    assert.match(text(firstRunState(v({ "sync.status": { state: "error" } }), { onRetry: retry })), /Couldn’t refresh/);
  });
  test("session_expired → single sign-in card; top banner suppressed (P2-2)", () => {
    const view = v({ "sync.status": { state: "session_expired" } });
    assert.match(text(firstRunState(view, { onRetry: retry })), /Sign in/);
    assert.equal(bannerDuplicatesFirstRun(view), true);
  });
  test("after a successful sync, normal rendering takes over", () => {
    const ok = v({ "term.lastSync": "2026-11-28T05:00:00Z", "sync.status": { state: "error" } });
    assert.equal(firstRunState(ok, { onRetry: retry }), null);
    assert.equal(bannerDuplicatesFirstRun(ok), false, "with cache, the error banner must show");
    assert.equal(bannerDuplicatesFirstRun(v({}, { syncing: true })), false);
  });
});

describe("controller", () => {
  beforeEach(() => {
    store = {
      "term.dues": [{ id: "assignment-1", courseId: "1", title: "A", dueAt: null, autoCompleted: false }],
      "term.manualOverrides": {},
      "term.lastSync": "2026-11-28T05:00:00Z",
      "sync.status": { state: "ok" }
    };
  });

  test("P2-4: rapid check → uncheck — only the latest click owns pending state and toast", async () => {
    const resolvers = [];
    onSend = (m) => new Promise((resolve) => {
      resolvers.push(async () => {
        await chrome.storage.local.set({ "term.manualOverrides": { ...store["term.manualOverrides"], [m.id]: m.completed } });
        resolve({ ok: true });
      });
    });
    const renders = [];
    const ctl = createController({ render: (view) => renders.push(view) });
    ctl.ui.state = { ...store, "sync.status": { state: "ok" } };

    const p1 = ctl.toggle("assignment-1", true);
    const p2 = ctl.toggle("assignment-1", false);
    // Server answers in order; first response arrives while the second click is pending.
    await resolvers[0]();
    await p1;
    assert.equal(ctl.ui.pending.get("assignment-1"), false, "second click's pending value must survive");
    assert.equal(ctl.ui.toast, null, "no 'Checked off' toast from a superseded click");
    await resolvers[1]();
    await p2;
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(store["term.manualOverrides"]["assignment-1"], false);
    assert.equal(ctl.ui.pending.has("assignment-1"), false);
    assert.equal(ctl.ui.toast, null);
  });

  test("P1-B: an unreachable Service Worker is surfaced, not spun forever", async () => {
    onSend = async () => { throw new Error("Could not establish connection. Receiving end does not exist."); };
    let last = null;
    const ctl = createController({ render: (view) => { last = view; } });
    await ctl.refresh();
    assert.equal(last.bgUnavailable, true);
    onSend = async () => ({ ok: false, status: "session_expired", error: "401" });
    await ctl.refresh();
    assert.equal(last.bgUnavailable, false, "a real SW answer (even a failure) clears the flag");
  });
});
