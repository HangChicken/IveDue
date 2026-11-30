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
const { buildDueModel, selectNotifications } = await import("../extension/src/utils/format.js");
const { createDueCard } = await import("../extension/src/components/timeline-card.js");
const { createAnnouncementList } = await import("../extension/src/components/announcements.js");
const { createNotificationsView } = await import("../extension/src/components/notifications-view.js");
const { createPopupToday, buildTodaySchedule } = await import("../extension/src/components/popup-today.js");
const { createCalendarView } = await import("../extension/src/components/calendar-view.js");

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
    assert.match(text(firstRunState(v({}, { bgUnavailable: true }), { onRetry: retry })), /Extension sync paused/);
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

  test("check-off shows Done with an Undo that puts the item back", async () => {
    onSend = async (m) => {
      await chrome.storage.local.set({ "term.manualOverrides": { ...store["term.manualOverrides"], [m.id]: m.completed } });
      return { ok: true };
    };
    const ctl = createController({ render: () => {} });
    ctl.ui.state = { ...store, "sync.status": { state: "ok" } };
    await ctl.toggle("assignment-1", true);
    assert.equal(ctl.ui.toast.text, "Done");
    assert.equal(ctl.ui.toast.action.label, "Undo");
    await ctl.ui.toast.action.run();
    assert.equal(store["term.manualOverrides"]["assignment-1"], false);
    assert.equal(ctl.ui.toast.text, "Back on your list");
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

describe("smart calendar_event cards & inline announcements", () => {
  const now = new Date("2026-11-29T17:00:00Z");
  const baseCtx = (expandedIds = new Set(), compact = false) => ({
    timeZone: "America/Toronto",
    timeZoneLabel: "EST",
    now,
    compact,
    expandedIds,
    onToggle: () => {},
    onExpand: () => {},
    onAckDdl: () => {},
    onResetOverride: () => {}
  });

  test("calendar_event with Modules/Session link jumps straight to content instead of Canvas Calendar", () => {
    const model = buildDueModel({
      dues: [
        {
          id: "calendar_event-6001",
          source: "calendar_event",
          courseId: "1001",
          courseCode: "9084-2 IEF",
          courseName: "9084-Ivey Essentials Finance",
          title: "9084-Ivey Essentials Finance (Session 10)",
          dueAt: "2026-11-30T14:40:00Z",
          endAt: "2026-11-30T16:00:00Z",
          locationName: "1340",
          submissionTypes: ["none"],
          descriptionRawHtml: '<p>Navigate to <a href="/courses/1001/modules">Modules</a> and go to Session 10.<br><a href="/courses/1001">Home Page</a></p>',
          assignmentUrl: "https://learn.ivey.ca/calendar?event_id=6001&include_contexts=course_1001",
          courseContentUrl: "https://learn.ivey.ca/courses/1001/modules",
          courseContentLabel: "Modules",
          autoCompleted: false
        },
        {
          id: "calendar_event-6003",
          source: "calendar_event",
          courseId: "1001",
          courseCode: "9047-2 DT",
          courseName: "9047-Digital Transformation",
          title: "9047-2 Exam",
          dueAt: "2026-12-01T14:00:00Z",
          endAt: "2026-12-01T18:30:00Z",
          locationName: "Room 101",
          submissionTypes: ["none"],
          descriptionRawHtml: "Exam",
          assignmentUrl: "https://learn.ivey.ca/calendar?event_id=6003&include_contexts=course_1001",
          courseContentUrl: "https://learn.ivey.ca/courses/1001/external_tools/501",
          courseContentLabel: "Session Summary",
          autoCompleted: false
        }
      ],
      now,
      timeZone: "America/Toronto"
    });

    const sessionEntry = model.entries.find((e) => e.item.id === "calendar_event-6001");
    const sessionCard = createDueCard(sessionEntry, baseCtx(new Set(["calendar_event-6001"])));
    const sessionJump = sessionCard.querySelector(".td-jump");
    assert.equal(sessionJump.getAttribute("href"), "https://learn.ivey.ca/courses/1001/modules");
    assert.match(sessionCard.querySelector(".td-badge--subtle").textContent, /^Class$/);
    assert.match(sessionCard.querySelector(".td-loc").textContent, /1340/);
    assert.match(sessionCard.querySelector(".td-due").textContent, /9:40 AM – 11:00 AM/);
    // A class just ends; nothing to tick off. Exams keep their checkbox.
    assert.equal(sessionCard.querySelector(".td-check"), null, "class sessions have no checkbox");
    assert.ok(sessionCard.querySelector(".td-class-dot"), "a quiet marker keeps titles aligned");
    // Expanded drawer keeps a fallback link to Calendar without duplicating Modules
    const footerHrefs = Array.from(sessionCard.querySelectorAll(".td-drawer-footer a")).map((a) => a.getAttribute("href"));
    assert.deepEqual(footerHrefs, [
      "https://learn.ivey.ca/courses/1001/modules",
      "https://learn.ivey.ca/calendar?event_id=6001&include_contexts=course_1001"
    ]);

    const examEntry = model.entries.find((e) => e.item.id === "calendar_event-6003");
    const examCard = createDueCard(examEntry, baseCtx());
    assert.equal(examCard.classList.contains("is-exam"), true);
    assert.ok(examCard.querySelector(".td-check"), "exams can still be checked off");
    assert.match(examCard.querySelector(".td-badge--exam").textContent, /^Exam$/);
    assert.equal(examCard.querySelector(".td-jump").getAttribute("href"), "https://learn.ivey.ca/calendar?event_id=6003&include_contexts=course_1001");
  });

  test("announcements with messageRawHtml expand inline with XSS sanitization", () => {
    const anns = [
      {
        id: "ann-5001",
        courseId: "1001",
        courseCode: "BUS 101-A",
        title: "Clarification about the Week 9 Case Assignment",
        postedAt: "2026-11-17T16:23:22Z",
        url: "https://learn.ivey.ca/courses/1001/discussion_topics/5001",
        readState: "unread",
        isUrgentKeyword: true,
        authorName: "Course Instructor",
        messageRawHtml: '<p>Updated prompt!</p><script>alert(1)</script><a href="courses/1001/files/9">Rubric</a>'
      }
    ];
    let toggledId = null;
    const ul = createAnnouncementList(anns, {
      timeZone: "America/Toronto",
      expandedIds: new Set(["ann-5001"]),
      onToggle: (id) => { toggledId = id; }
    });
    const body = ul.querySelector(".td-ann-body");
    assert.ok(body, "expanded announcement renders inline body");
    assert.equal(body.querySelector("script"), null, "script tag stripped by DOMPurify");
    assert.match(body.textContent, /Updated prompt!/);
    assert.match(body.textContent, /Posted by Course Instructor/);
    assert.equal(body.querySelector(".td-prose a").getAttribute("href"), "https://learn.ivey.ca/courses/1001/files/9");
    ul.querySelector(".td-ann-trigger").click();
    assert.equal(toggledId, "ann-5001");
  });

  test("popup Today tab lists deadlines with check-off, the day schedule, and calendar highlights Exam chips", async () => {
    const model = buildDueModel({
      dues: [
        {
          id: "assignment-1",
          source: "assignment",
          courseId: "1001",
          courseCode: "9047-2 DT",
          title: "DIGITAL LEADERSHIP HANDBOOK",
          dueAt: "2026-11-30T04:59:59Z",
          pointsPossible: 35,
          submissionTypes: ["online_upload"],
          assignmentUrl: "https://learn.ivey.ca/courses/1001/assignments/1",
          courseContentUrl: "https://learn.ivey.ca/courses/1001/modules",
          courseContentLabel: "Modules",
          autoCompleted: false
        },
        {
          id: "calendar_event-exam",
          source: "calendar_event",
          courseId: "1001",
          courseCode: "9047-2 DT",
          title: "9047-2 Exam",
          dueAt: "2026-12-01T14:00:00Z",
          submissionTypes: ["none"],
          assignmentUrl: "https://learn.ivey.ca/calendar?event_id=9",
          courseContentUrl: "https://learn.ivey.ca/courses/1001/modules",
          courseContentLabel: "Modules",
          autoCompleted: false
        },
        {
          id: "calendar_event-s10",
          source: "calendar_event",
          courseId: "1001",
          courseCode: "9084-2 IEF",
          title: "9084-Ivey Essentials Finance (Session 10)",
          dueAt: "2026-11-30T14:40:00Z",
          submissionTypes: ["none"],
          assignmentUrl: "https://learn.ivey.ca/calendar?event_id=10",
          courseContentUrl: "https://learn.ivey.ca/courses/1001/modules",
          courseContentLabel: "Modules",
          autoCompleted: false
        }
      ],
      now,
      timeZone: "America/Toronto"
    });

    let toggled = null;
    const pop = createPopupToday(model, { ...baseCtx(new Set(), true), onToggle: (id, done) => { toggled = [id, done]; } }, { onOpenFull: () => {} });
    const rows = [...pop.querySelectorAll(".td-due-row")];
    assert.equal(rows.length, 2, "assignment + exam; the class session is not a deadline");
    assert.match(rows[0].textContent, /DIGITAL LEADERSHIP HANDBOOK/);
    assert.match(rows[0].textContent, /35 pts/);
    assert.ok([...pop.querySelectorAll(".td-due-tag")].some((t) => t.textContent === "Exam"));
    rows[0].querySelector(".td-due-ck").click();
    assert.ok(rows[0].classList.contains("is-completing"), "row is struck through first");
    assert.equal(toggled, null, "check-off waits for the strike-through");
    await new Promise((r) => setTimeout(r, 450));
    assert.deepEqual(toggled, ["assignment-1", true]);

    // Next morning the session shows up in today's schedule.
    const morning = new Date("2026-11-30T13:00:00Z");
    const sched = buildTodaySchedule(buildDueModel({ dues: model.sections.flatMap((x) => x.entries).map((e) => e.item), now: morning, timeZone: "America/Toronto" }), morning, "America/Toronto");
    assert.deepEqual(sched.map((r) => [r.kind, r.state]), [["class", "next"]]);

    const calEl = createCalendarView({
      model,
      cal: { year: 2026, month: 12, selectedKey: "2026-12-01" },
      todayKey: "2026-11-29",
      cardCtx: baseCtx(),
      onNavigate: () => {},
      onSelectDay: () => {}
    });
    assert.ok(calEl.querySelector(".td-chip.is-exam"), "Exam chip highlighted in month calendar");
  });

  test("sessionModule upgrades jump link to #context_module_<id> and renders inline Session Coursework", () => {
    const model = buildDueModel({
      dues: [
        {
          id: "calendar_event-6888",
          source: "calendar_event",
          courseId: "6888",
          courseCode: "9084-2 IEF",
          courseName: "9084-Ivey Essentials Finance",
          title: "9084-Ivey Essentials Finance (Session 10)",
          dueAt: "2026-11-30T14:40:00Z",
          endAt: "2026-11-30T16:00:00Z",
          locationName: "1340",
          submissionTypes: ["none"],
          descriptionRawHtml: '<p>Navigate to <a href="/courses/6888/modules">Modules</a> and go to Session 10.<br><a href="/courses/6888">Home Page</a></p>',
          assignmentUrl: "https://learn.ivey.ca/calendar?event_id=6888&include_contexts=course_6888",
          courseContentUrl: "https://learn.ivey.ca/courses/6888/modules",
          courseContentLabel: "Modules",
          sessionModule: {
            id: "20130",
            name: "Session #10: Introduction to Capital Markets - Debt and Bonds",
            sessionNumber: 10,
            topic: "Introduction to Capital Markets - Debt and Bonds",
            moduleUrl: "https://learn.ivey.ca/courses/6888/modules#context_module_20130",
            items: [
              { id: "1", title: "Prep Work", type: "SubHeader", url: null },
              { id: "2", title: "Lecture: Debt and Bonds", type: "Page", url: "https://learn.ivey.ca/courses/6888/modules/items/125358" }
            ]
          },
          autoCompleted: false
        }
      ],
      now,
      timeZone: "America/Toronto"
    });

    const card = createDueCard(model.entries[0], baseCtx(new Set(["calendar_event-6888"])));
    assert.equal(card.querySelector(".td-jump").getAttribute("href"), "https://learn.ivey.ca/courses/6888/modules#context_module_20130");
    assert.match(card.querySelector(".td-jump-text").textContent, /Session #10/);
    assert.equal(card.querySelector(".td-subtitle").textContent, "Introduction to Capital Markets - Debt and Bonds");
    assert.match(card.querySelector(".td-mod-box").textContent, /Session 10 · Module items/);
    assert.equal(
      card.querySelector(".td-mod-box a").getAttribute("href"),
      "https://learn.ivey.ca/courses/6888/modules/items/125358"
    );
  });

  test("X-01 hideGrades masks scores in NotificationsView; U-03 inline Missing/Undo check-off; E-01/X-04/U-02/U-01", async () => {
    const { readFile } = await import("node:fs/promises");
    const { createStatusBanner } = await import("../extension/src/components/status-banner.js");

    // X-04: popup.html must NOT have aria-live on root container
    const popupHtml = await readFile(new URL("../extension/popup.html", import.meta.url), "utf8");
    assert.doesNotMatch(popupHtml, /id="app"[^>]*aria-live/);

    // E-01: Retry button never exposes raw errorMessage in title
    const banner = createStatusBanner(
      { state: "error", errorMessage: "TypeError: Failed to fetch" },
      { hasData: true, onRetry: () => {} }
    );
    assert.equal(banner.querySelector("button").getAttribute("title"), null);

    // X-01: NotificationsView masks scores when hideGrades is true and uses "Due dates" copy
    const notifModel = selectNotifications(
      [
        {
          id: "notif-sub-1",
          category: "grade",
          courseId: "1001",
          courseCode: "9084-2 IEF",
          title: "Case Analysis 1",
          createdAt: "2026-11-28T01:15:00Z",
          url: "https://learn.ivey.ca/courses/1001/assignments/1",
          unread: true,
          score: 18.5,
          pointsPossible: 20,
          grade: "18.5",
          bodyRawHtml: "<p>Good job</p>"
        },
        {
          id: "notif-ddl-1",
          category: "ddl",
          courseId: "1001",
          courseCode: "9084-2 IEF",
          title: "Due Date Changed: Case",
          createdAt: "2026-11-28T02:00:00Z",
          url: "https://learn.ivey.ca/courses/1001/assignments/2",
          unread: false,
          bodyRawHtml: "<p>Moved</p>"
        }
      ],
      [],
      new Set(["1001"]),
      {}
    );
    const hiddenNotifEl = createNotificationsView(notifModel, {
      timeZone: "America/Toronto",
      hideGrades: true,
      onCategory: () => {},
      onToggle: () => {}
    });
    assert.doesNotMatch(hiddenNotifEl.textContent, /18\.5/);
    assert.match(hiddenNotifEl.querySelector(".td-badge--score").textContent, /•••/);
    assert.doesNotMatch(hiddenNotifEl.textContent, /\bDDL\b/);
    assert.match(hiddenNotifEl.textContent, /Due dates/);

    // U-03 & T-02: Missing inline guidance + Undo check-off + travel time hint in drawer
    const missingModel = buildDueModel({
      dues: [
        {
          id: "assignment-miss",
          source: "assignment",
          courseId: "1001",
          courseCode: "9047-2 DT",
          title: "Team Report",
          dueAt: "2026-11-30T04:59:59Z",
          missing: true,
          autoCompleted: false,
          submissionTypes: ["online_upload"],
          assignmentUrl: "https://learn.ivey.ca/courses/1001/assignments/9",
          courseContentUrl: "https://learn.ivey.ca/courses/1001/modules"
        }
      ],
      manualOverrides: { "assignment-miss": true },
      now,
      timeZone: "America/Toronto"
    });
    const checkedCard = createDueCard(missingModel.entries[0], baseCtx(new Set(["assignment-miss"])));
    assert.match(checkedCard.textContent, /Undo check-off/);
    assert.match(checkedCard.textContent, /Checked off locally/);

    // U-01 & U-02: per-view search and draft preservation across rerenders
    const ctl = createController({ render: () => {} });
    ctl.ui.state = { ...store, "sync.status": { state: "ok" } };
    ctl.setSearch("finance", "dues");
    ctl.setSearch("9047", "grades");
    assert.equal(ctl.getSearch("dues"), "finance");
    assert.equal(ctl.getSearch("grades"), "9047");
    assert.equal(ctl.getSearch("updates"), "");
    ctl.setAllocDraft("1001", { contributionWeight: "35", contributionScore: "85", groupWeights: {} });
    ctl.setWhatIf("assignment-1", "18.");
    ctl.rerender();
    assert.equal(ctl.ui.allocDrafts["1001"].contributionWeight, "35");
    assert.equal(ctl.ui.whatIfDrafts["assignment-1"], "18.");
  });

  test("createNotificationsView renders Grades, DDL, Announcements & Inbox with XSS sanitization and mark-all-read", () => {
    const rawNotifs = [
      {
        id: "notif-sub-1",
        category: "grade",
        courseId: "1001",
        courseCode: "9084-2 IEF",
        title: "Case Analysis 1",
        createdAt: "2026-11-28T01:15:00Z",
        url: "https://learn.ivey.ca/courses/1001/assignments/3005/submissions/1",
        unread: true,
        isUrgent: false,
        authorName: "Course Instructor",
        score: 18.5,
        pointsPossible: 20,
        grade: "18.5",
        bodyRawHtml: "<p>Great sensitivity analysis!</p><img src=x onerror=alert(1)>"
      },
      {
        id: "notif-conv-9",
        category: "inbox",
        courseId: "1001",
        courseCode: "9084-2 IEF",
        title: "Team 4 Slides",
        createdAt: "2026-11-28T02:00:00Z",
        url: "https://learn.ivey.ca/conversations/9",
        unread: true,
        isUrgent: false,
        authorName: null,
        score: null,
        pointsPossible: null,
        grade: null,
        bodyRawHtml: "<p>Uploaded final deck.</p>"
      }
    ];

    const notifModel = selectNotifications(rawNotifs, [], new Set(["1001"]), {});
    assert.equal(notifModel.counts.unread, 2);
    assert.equal(notifModel.counts.grade, 1);
    assert.equal(notifModel.counts.inbox, 1);

    let markedIds = null;
    const viewEl = createNotificationsView(notifModel, {
      timeZone: "America/Toronto",
      expandedIds: new Set(["notif-sub-1"]),
      onCategory: () => {},
      onToggle: () => {},
      onMarkAllRead: (ids) => { markedIds = ids; }
    });

    assert.match(viewEl.querySelector(".td-badge--score").textContent, /^18\.5 \/ 20$/);
    assert.equal(viewEl.querySelector(".td-ann-body img[onerror]"), null);
    assert.match(viewEl.querySelector(".td-ann-body").textContent, /Great sensitivity analysis!/);

    viewEl.querySelector('[data-focus-key="notif:markall"]').click();
    assert.deepEqual(markedIds.sort(), ["notif-conv-9", "notif-sub-1"]);
  });
});
