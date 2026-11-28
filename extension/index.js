import { h, icon, brandMark, clear } from "./src/utils/dom.js";
import { createController } from "./src/utils/controller.js";
import { STORAGE_KEYS, send, requestSync } from "./src/utils/store.js";
import { filterEntries, formatSyncAge, monthOfDateKey, selectNotifications, shiftMonth, todayKey } from "./src/utils/format.js";
import { buildIcsCalendar } from "./src/utils/ics.js";
import { createStatusBanner } from "./src/components/status-banner.js";
import { createCardList } from "./src/components/timeline-card.js";
import { collapsible, sectionHeading } from "./src/components/section.js";
import { createNotificationsView } from "./src/components/notifications-view.js";
import { createGradesView } from "./src/components/grades-view.js";
import { createCalendarView } from "./src/components/calendar-view.js";
import { createSettingsView } from "./src/components/settings-view.js";
import { bannerDuplicatesFirstRun, firstRunState } from "./src/components/empty-states.js";

const root = document.getElementById("app");

// ---- Routing: #dues | #dues/calendar | #grades | #updates | #settings ----
function parseRoute() {
  const hash = location.hash.replace(/^#/, "");
  if (hash.startsWith("settings")) return { view: "settings", mode: "agenda" };
  if (hash.startsWith("grades")) return { view: "grades", mode: "agenda" };
  if (hash.startsWith("updates")) return { view: "updates", mode: "agenda" };
  return { view: "dues", mode: hash === "dues/calendar" ? "calendar" : "agenda" };
}
let route = parseRoute();
window.addEventListener("hashchange", () => {
  route = parseRoute();
  ctl.rerender();
});
function go(hash) {
  if (location.hash !== hash) location.hash = hash;
}

const cal = { year: null, month: null, selectedKey: null };
const settingsUi = { confirmWipe: false, busy: null };
let annInitialised = false;

// Press "/" anywhere (outside inputs) to jump to instant search; Escape clears
window.addEventListener("keydown", (ev) => {
  const tag = ev.target?.tagName;
  const inField = tag === "INPUT" || tag === "TEXTAREA" || ev.target?.isContentEditable;
  if (ev.key === "/" && !inField && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
    const input = document.querySelector('[data-focus-key="topbar:search"]');
    if (input) {
      ev.preventDefault();
      input.focus();
    }
  } else if (ev.key === "Escape" && ev.target?.dataset?.focusKey === "topbar:search") {
    if (ctl.ui.searchQuery) {
      ev.preventDefault();
      ctl.setSearch("");
    } else {
      ev.target.blur();
    }
  }
});

function matchesDueSearch(entry, q) {
  if (!q) return true;
  const it = entry.item;
  const hay = [
    it.title,
    it.courseCode,
    it.courseName,
    it.locationName,
    it.sessionModule?.topic
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

function downloadIcs(v, ctl) {
  const openEntries = v.model.entries.filter((e) => e.item.dueAt && !e.completed && !e.isPast);
  if (!openEntries.length) {
    ctl.showToast("No upcoming dated items to export.", "warn");
    return;
  }
  const icsText = buildIcsCalendar(openEntries, { now: v.now });
  const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = h("a", { attrs: { href: url, download: "ivedue-schedule.ics" } });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  ctl.showToast(`Exported ${openEntries.length} item${openEntries.length === 1 ? "" : "s"} to .ics`, "accent");
}

function navButton(key, label, iconName, active) {
  const targetHash =
    key === "settings"
      ? "#settings"
      : key === "grades"
        ? "#grades"
        : key === "updates"
          ? "#updates"
          : route.mode === "calendar"
            ? "#dues/calendar"
            : "#dues";
  return h(
    "button",
    {
      class: ["td-nav-item", active && "is-active"],
      attrs: { type: "button", "aria-current": active ? "page" : null },
      dataset: { focusKey: `nav:${key}` },
      on: { click: () => go(targetHash) }
    },
    icon(iconName),
    h("span", { text: label })
  );
}

function sidebar(v, unreadUpdates) {
  const urgent = v.model.counts.urgent;
  return h(
    "aside",
    { class: "td-sidebar" },
    h("div", { class: "td-brand" }, brandMark(22), h("div", {}, h("div", { class: "td-brand-name", text: "IveDue" }), h("div", { class: "td-brand-sub", text: "for learn.ivey.ca" }))),
    h(
      "nav",
      { class: "td-nav", attrs: { "aria-label": "Views" } },
      h("div", { class: "td-nav-row" }, navButton("dues", "Dues", "list", route.view === "dues"), urgent ? h("span", { class: ["td-count", v.model.counts.overdue && "is-danger"], text: String(urgent) }) : null),
      navButton("grades", "Grades", "barChart", route.view === "grades"),
      h("div", { class: "td-nav-row" }, navButton("updates", "Updates", "megaphone", route.view === "updates"), unreadUpdates ? h("span", { class: "td-count is-accent", text: String(unreadUpdates) }) : null),
      navButton("settings", "Settings", "settings", route.view === "settings")
    ),
    h("div", { class: "td-sidebar-foot" },
      h("div", { text: v.state[STORAGE_KEYS.USER]?.name || "" }),
      h("div", { class: "td-muted", text: "Not affiliated with Ivey, Western or Instructure." })
    )
  );
}

function searchBox(ctl) {
  const showSearch = route.view === "dues" || route.view === "grades" || route.view === "updates";
  if (!showSearch || (route.view === "dues" && route.mode === "calendar")) return null;
  const q = ctl.ui.searchQuery || "";
  return h(
    "div",
    { class: "td-search" },
    icon("search", { size: 14, className: "td-search-ic" }),
    h("input", {
      class: "td-search-input",
      type: "search",
      value: q,
      attrs: { placeholder: "Search…", "aria-label": "Search items (press / to focus)" },
      dataset: { focusKey: "topbar:search" },
      on: { input: (ev) => ctl.setSearch(ev.target.value) }
    }),
    q
      ? h(
          "button",
          {
            class: "td-search-clear",
            attrs: { type: "button", "aria-label": "Clear search" },
            on: { click: () => ctl.setSearch("") }
          },
          icon("x", { size: 12 })
        )
      : h("kbd", { class: "td-search-kbd", text: "/" })
  );
}

function topbar(v, ctl) {
  const left =
    route.view === "dues"
      ? h(
          "div",
          { class: "td-topbar-left" },
          h("h1", { class: "td-page-title", text: "Dues" }),
          h(
            "div",
            { class: "td-seg", attrs: { role: "tablist", "aria-label": "Dues layout" } },
            [
              ["agenda", "Agenda", "list", "#dues"],
              ["calendar", "Calendar", "calendar", "#dues/calendar"]
            ].map(([mode, label, ic, hash]) =>
              h(
                "button",
                {
                  class: ["td-seg-btn", route.mode === mode && "is-active"],
                  attrs: { type: "button", role: "tab", "aria-selected": route.mode === mode ? "true" : "false" },
                  dataset: { focusKey: `mode:${mode}` },
                  on: { click: () => go(hash) }
                },
                icon(ic, { size: 14 }),
                label
              )
            )
          )
        )
      : route.view === "grades"
        ? h(
            "div",
            { class: "td-topbar-left" },
            h("h1", { class: "td-page-title", text: "Grades" }),
            h("span", { class: "td-muted td-sync-age", text: "Weighted & points standing + What-If" })
          )
        : route.view === "updates"
          ? h(
              "div",
              { class: "td-topbar-left" },
              h("h1", { class: "td-page-title", text: "Updates" }),
              h("span", { class: "td-muted td-sync-age", text: "Grades, DDL changes, announcements & Inbox" })
            )
          : h("div", { class: "td-topbar-left" }, h("h1", { class: "td-page-title", text: "Settings" }));

  return h(
    "header",
    { class: "td-topbar" },
    left,
    h(
      "div",
      { class: "td-topbar-right" },
      searchBox(ctl),
      h("span", { class: "td-muted td-sync-age", text: v.syncing ? "Syncing…" : formatSyncAge(v.state[STORAGE_KEYS.TERM_LAST_SYNC], v.now) }),
      h("span", { class: "td-tz-pill", attrs: { title: `All times shown in ${v.timeZone}` }, text: v.timeZoneLabel }),
      h(
        "button",
        {
          class: ["td-btn td-btn--sm", v.syncing && "is-busy"],
          attrs: { type: "button", "aria-busy": v.syncing ? "true" : null },
          dataset: { focusKey: "refresh" },
          on: { click: () => ctl.refresh() }
        },
        icon("refresh", { size: 14, className: v.syncing ? "td-spin" : "" }),
        "Refresh"
      )
    )
  );
}

function agendaFilterBar(v, ctl) {
  const { totalTasks, totalClasses } = v.model.counts;
  if (!totalTasks || !totalClasses) return null;
  const tabs = [
    { key: "all", label: "All", count: totalTasks + totalClasses },
    { key: "tasks", label: "Due & Exams", count: totalTasks },
    { key: "classes", label: "Classes", count: totalClasses }
  ];
  return h(
    "div",
    { class: "td-filter-bar", attrs: { role: "tablist", "aria-label": "Filter agenda items" } },
    tabs.map((t) =>
      h(
        "button",
        {
          class: ["td-filter-pill", ctl.ui.filter === t.key && "is-active"],
          attrs: { type: "button", role: "tab", "aria-selected": ctl.ui.filter === t.key ? "true" : "false" },
          dataset: { focusKey: `filter:${t.key}` },
          on: { click: () => ctl.setFilter(t.key) }
        },
        h("span", { text: t.label }),
        h("span", { class: "td-filter-n", text: String(t.count) })
      )
    )
  );
}

function agendaView(v, ctl) {
  const cardCtx = ctl.cardCtx(v);
  const out = [];
  const bar = agendaFilterBar(v, ctl);
  if (bar) out.push(bar);
  const effectiveFilter = bar ? ctl.ui.filter : "all";
  const q = String(ctl.ui.searchQuery || "").trim().toLowerCase();
  let anyOpen = false;
  for (const s of v.model.sections) {
    const entries = filterEntries(s.entries, effectiveFilter).filter((e) => matchesDueSearch(e, q));
    if (!entries.length) continue;
    anyOpen = true;
    out.push(h("section", { class: "td-section" }, sectionHeading(s.label, entries.length, s.key), createCardList(entries, cardCtx)));
  }
  if (!anyOpen) {
    const msg = q
      ? `No open items match “${ctl.ui.searchQuery.trim()}”.`
      : v.state[STORAGE_KEYS.TERM_DUES].length
        ? "Nothing dated is left. Nice."
        : "No dues yet.";
    out.push(h("div", { class: "td-empty td-empty--lg" }, icon("check", { size: 22 }), h("p", { text: msg })));
  }
  out.push(
    collapsible({
      key: "noDue",
      title: "No Due Date",
      count: v.model.noDue.length,
      iconName: "inbox",
      hint: "Ongoing tasks without a deadline",
      openSet: ctl.ui.openFolds,
      onToggle: ctl.toggleFold,
      body: () => (v.model.noDue.length ? createCardList(v.model.noDue, cardCtx) : h("p", { class: "td-muted td-pad", text: "Nothing here." }))
    }),
    collapsible({
      key: "past",
      title: "Past",
      count: v.model.past.length,
      iconName: "history",
      hint: "Events and items with no online submission",
      openSet: ctl.ui.openFolds,
      onToggle: ctl.toggleFold,
      body: () => (v.model.past.length ? createCardList(v.model.past, cardCtx) : h("p", { class: "td-muted td-pad", text: "Nothing here." }))
    }),
    collapsible({
      key: "completed",
      title: "Completed / Cleared",
      count: v.model.completed.length,
      iconName: "check",
      openSet: ctl.ui.openFolds,
      onToggle: ctl.toggleFold,
      body: () => (v.model.completed.length ? createCardList(v.model.completed, cardCtx) : h("p", { class: "td-muted td-pad", text: "Nothing checked off yet." }))
    })
  );
  return out;
}

function calendarView(v, ctl) {
  const tKey = todayKey(v.now, v.timeZone);
  if (!cal.selectedKey) {
    cal.selectedKey = tKey;
    Object.assign(cal, monthOfDateKey(tKey));
  }
  const view = createCalendarView({
    model: v.model,
    cal,
    todayKey: tKey,
    cardCtx: ctl.cardCtx(v),
    onExportIcs: () => downloadIcs(v, ctl),
    onNavigate: (delta) => {
      if (delta === "today") {
        cal.selectedKey = tKey;
        Object.assign(cal, monthOfDateKey(tKey));
      } else {
        Object.assign(cal, shiftMonth(cal.year, cal.month, delta));
      }
      ctl.rerender();
    },
    onSelectDay: (key) => {
      cal.selectedKey = key;
      const m = monthOfDateKey(key);
      if (m.month !== cal.month || m.year !== cal.year) Object.assign(cal, m);
      ctl.rerender();
    }
  });
  const extra = v.model.noDue.length
    ? h("button", { class: "td-pop-more", attrs: { type: "button" }, on: { click: () => { ctl.ui.openFolds.add("noDue"); go("#dues"); } } },
        h("span", { text: `${v.model.noDue.length} item${v.model.noDue.length === 1 ? "" : "s"} with no due date` }), icon("chevronRight", { size: 14 }))
    : null;
  return [view, extra];
}

function announcementsFold(v, ctl, notifModel) {
  const previewModel = {
    ...notifModel,
    items: notifModel.allItems.slice(0, 6)
  };
  const unread = notifModel.counts.unread;
  if (!annInitialised && v.state[STORAGE_KEYS.TERM_LAST_SYNC]) {
    annInitialised = true;
    if (unread) ctl.ui.openFolds.add("ann");
  }
  return collapsible({
    key: "ann",
    title: "Recent Updates",
    count: notifModel.counts.all,
    iconName: "megaphone",
    hint: unread ? `${unread} unread` : "Grades, DDL & announcements",
    openSet: ctl.ui.openFolds,
    onToggle: ctl.toggleFold,
    body: () => {
      const box = h("div", {});
      box.append(
        createNotificationsView(previewModel, {
          timeZone: v.timeZone,
          expandedIds: ctl.ui.expandedAnnIds,
          onToggle: ctl.toggleAnn,
          onMarkAllRead: ctl.markAllNotificationsRead
        })
      );
      if (notifModel.counts.all > 6) {
        box.append(
          h(
            "button",
            { class: "td-pop-more", attrs: { type: "button" }, on: { click: () => go("#updates") } },
            h("span", { text: `View all ${notifModel.counts.all} updates` }),
            icon("chevronRight", { size: 14 })
          )
        );
      }
      return box;
    }
  });
}

function updatesView(v, ctl, notifModel) {
  const first = firstRunState(v, { onRetry: () => ctl.refresh(), large: true });
  if (first) return [first];
  const q = String(ctl.ui.searchQuery || "").trim().toLowerCase();
  const filteredModel = q
    ? {
        ...notifModel,
        items: notifModel.items.filter((n) =>
          `${n.title || ""} ${n.courseCode || ""} ${n.authorName || ""}`.toLowerCase().includes(q)
        )
      }
    : notifModel;
  return [
    h(
      "section",
      { class: "td-set-card td-updates-card" },
      createNotificationsView(filteredModel, {
        timeZone: v.timeZone,
        activeCategory: ctl.ui.notifFilter,
        expandedIds: ctl.ui.expandedAnnIds,
        onCategory: ctl.setNotifFilter,
        onToggle: ctl.toggleAnn,
        onMarkAllRead: ctl.markAllNotificationsRead
      })
    )
  ];
}

function gradesView(v, ctl) {
  const first = firstRunState(v, { onRetry: () => ctl.refresh(), large: true });
  if (first) return [first];
  const currentAllocations = v.state[STORAGE_KEYS.GRADE_ALLOCATIONS] || {};
  return [
    createGradesView({
      grades: v.state[STORAGE_KEYS.TERM_GRADES],
      enabledCourseIds: v.enabled,
      hideGrades: Boolean(v.state[STORAGE_KEYS.HIDE_GRADES]),
      whatIfScores: ctl.ui.whatIfScores,
      gradeAllocations: currentAllocations,
      expandedCourseIds: ctl.ui.expandedGradeCourseIds,
      editingAllocCourseIds: ctl.ui.editingAllocCourseIds,
      searchQuery: ctl.ui.searchQuery,
      timeZone: v.timeZone,
      onToggleCourse: ctl.toggleGradeCourse,
      onToggleAllocEditor: ctl.toggleAllocEditor,
      onSaveAllocation: async (courseId, nextAlloc) => {
        const updated = { ...currentAllocations };
        if (
          !nextAlloc ||
          (!nextAlloc.contributionWeight &&
            (!nextAlloc.groupWeights || !Object.keys(nextAlloc.groupWeights).length))
        ) {
          delete updated[courseId];
        } else {
          updated[courseId] = nextAlloc;
        }
        const res = await send({
          type: "updatePrefs",
          prefs: { gradeAllocations: updated },
          resync: false
        });
        if (!res?.ok) {
          ctl.showToast("Couldn’t save syllabus weights.", "warn");
          return;
        }
        ctl.ui.editingAllocCourseIds.delete(String(courseId));
        ctl.showToast(nextAlloc ? "Saved local syllabus weights" : "Reset to Canvas defaults", "accent");
      },
      onToggleHide: async (hideGrades) => {
        const res = await send({ type: "updatePrefs", prefs: { hideGrades }, resync: false });
        if (!res?.ok) ctl.showToast("Couldn’t save preference.", "warn");
        else ctl.rerender();
      },
      onWhatIf: ctl.setWhatIf,
      onResetWhatIf: ctl.clearWhatIf
    })
  ];
}

function duesView(v, ctl, notifModel) {
  const nodes = [];
  const first = firstRunState(v, { onRetry: () => ctl.refresh(), large: true });
  if (first) {
    nodes.push(first);
    return nodes;
  }
  nodes.push(announcementsFold(v, ctl, notifModel));
  nodes.push(...(route.mode === "calendar" ? calendarView(v, ctl) : agendaView(v, ctl)));
  return nodes;
}

function settingsView(v, ctl) {
  return createSettingsView({
    state: v.state,
    ui: settingsUi,
    onPrefs: async (prefs) => {
      const isCourses = prefs.enabledCourseIds !== undefined;
      if (isCourses) settingsUi.busy = "prefs";
      ctl.rerender();
      const res = await send({ type: "updatePrefs", prefs });
      settingsUi.busy = null;
      if (!res?.ok) ctl.showToast("Couldn’t save settings.", "warn");
      else ctl.rerender();
    },
    onConfirmWipe: (on) => {
      settingsUi.confirmWipe = on;
      ctl.rerender();
    },
    onExportIcs: () => downloadIcs(v, ctl),
    onClearCache: async (includeOverrides) => {
      settingsUi.busy = "clear";
      settingsUi.confirmWipe = false;
      ctl.rerender();
      const res = await send({ type: "clearCache", includeOverrides });
      settingsUi.busy = null;
      if (!res?.ok) {
        ctl.showToast("Couldn’t clear cache.", "warn");
        return;
      }
      ctl.ui.expandedIds.clear();
      ctl.showToast(includeOverrides ? "Cleared everything. Re-syncing…" : "Cache cleared. Re-syncing…", "accent");
      requestSync(true);
    }
  });
}

function render(v, controller) {
  const status = v.state[STORAGE_KEYS.SYNC_STATUS];
  const notifModel = selectNotifications(
    v.state[STORAGE_KEYS.TERM_NOTIFICATIONS],
    v.state[STORAGE_KEYS.TERM_ANNOUNCEMENTS],
    v.enabled,
    v.state[STORAGE_KEYS.SEEN_NOTIFICATION_IDS],
    { category: controller.ui.notifFilter, limit: 50 }
  );
  const banner = bannerDuplicatesFirstRun(v) && (route.view === "dues" || route.view === "grades" || route.view === "updates")
    ? null
    : createStatusBanner(status, { hasData: v.state[STORAGE_KEYS.TERM_DUES].length > 0, onRetry: () => controller.refresh(), bgUnavailable: v.bgUnavailable });
  const content =
    route.view === "settings"
      ? [settingsView(v, controller)]
      : route.view === "grades"
        ? gradesView(v, controller)
        : route.view === "updates"
          ? updatesView(v, controller, notifModel)
          : duesView(v, controller, notifModel);
  const toast = controller.ui.toast ? h("div", { class: `td-toast td-toast--${controller.ui.toast.tone}`, attrs: { role: "status" }, text: controller.ui.toast.text }) : null;

  document.title = v.model.counts.urgent ? `(${v.model.counts.urgent}) IveDue` : "IveDue";
  clear(root).append(
    h("div", { class: "td-shell" },
      sidebar(v, notifModel.counts.unread),
      h("main", { class: "td-main" },
        topbar(v, controller),
        h("div", { class: "td-content" }, banner, ...content)
      )
    ),
    ...(toast ? [toast] : [])
  );
}

const ctl = createController({ render });
ctl.init();
