import { test } from "node:test";
import assert from "node:assert/strict";
import { isNonSubmittable, isPastNonSubmittable } from "../extension/src/utils/due-rules.js";

const now = new Date("2026-11-29T17:00:00Z");

test("non-assignment sources are non-submittable", () => {
  for (const source of ["calendar_event", "wiki_page", "planner_note", "discussion_topic"]) {
    assert.equal(isNonSubmittable({ source, submissionTypes: ["none"] }), true, source);
  }
});

test("assignments are non-submittable only when every type is none/on_paper", () => {
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: ["on_paper"] }), true);
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: ["none", "on_paper"] }), true);
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: ["online_upload", "on_paper"] }), false);
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: [] }), true);
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: ["external_tool"] }), false);
});

test("isPastNonSubmittable needs a valid past dueAt", () => {
  const ev = { source: "calendar_event", submissionTypes: ["none"] };
  assert.equal(isPastNonSubmittable({ ...ev, dueAt: "2026-11-29T16:59:00Z" }, now), true);
  assert.equal(isPastNonSubmittable({ ...ev, dueAt: "2026-11-29T17:01:00Z" }, now), false);
  assert.equal(isPastNonSubmittable({ ...ev, dueAt: null }, now), false);
  assert.equal(isPastNonSubmittable({ ...ev, dueAt: "garbage" }, now), false);
  assert.equal(isPastNonSubmittable(null, now), false);
});

test("due-rules.js has no imports (safe for the Service Worker)", async () => {
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../extension/src/utils/due-rules.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /^\s*import\s/m);
});
