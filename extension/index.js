import { createToast } from "./src/components/toast.js";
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
import { createFilesView } from "./src/components/files-view.js";
import { createTeamsView } from "./src/components/teams-view.js";
import { createCalendarView } from "./src/components/calendar-view.js";
import { createSettingsView } from "./src/components/settings-view.js";
import { bannerDuplicatesFirstRun, firstRunState } from "./src/components/empty-states.js";
import { BREAKOUT_ROOMS_URL, buildBookingIcs } from "./src/utils/breakout-utils.js";
import { formatFileSize, packageCourseFilesToZip } from "./src/utils/zip-packager.js";

const root = document.getElementById("app");

// ---- Routing: #dues | #dues/calendar | #files | #teams | #grades | #updates | #settings ----
function parseRoute() {
  const hash = location.hash.replace(/^#/, "");
  if (hash.startsWith("settings")) return { view: "settings", mode: "agenda" };
  if (hash.startsWith("files")) return { view: "files", mode: "agenda" };
  if (hash.startsWith("teams")) return { view: "teams", mode: "agenda" };
  if (hash.startsWith("grades")) return { view: "grades", mode: "agenda" };
  if (hash.startsWith("updates")) return { view: "updates", mode: "agenda" };
  return {
    view: "dues",
    mode: hash === "dues/calendar" || hash === "agenda/calendar" ? "calendar" : "agenda"
  };
}
let route = parseRoute();
window.addEventListener("hashchange", () => {
  route = parseRoute();
  ctl.ui.omniOpen = false;
  ctl.rerender();
});
function go(hash) {
  ctl.ui.omniOpen = false;
  if (location.hash !== hash) location.hash = hash;
}

const cal = { year: null, month: null, selectedKey: null };
const settingsUi = { confirmWipe: false, confirmSignOut: false, busy: null };
const zipUi = { busy: false, completed: 0, total: 0, skipped: [] };
let annInitialised = false;
let latestOmniMatches = [];

function activateOmniMatch(hit) {
  if (!hit) return;
  ctl.ui.omniOpen = false;
  if (hit.kind === "url") {
    window.open(hit.url, "_blank", "noopener,noreferrer");
    ctl.rerender();
    return;
  }
  if (hit.kind === "grade" && hit.courseId) {
    ctl.ui.expandedGradeCourseIds.add(String(hit.courseId));
  }
  if (hit.search && hit.view) {
    ctl.setSearch(hit.search, hit.view);
  }
  go(hit.hash);
}

// Press "/" anywhere (outside inputs) to jump to instant search; Escape closes/clears; Up/Down/Enter navigate omnibox
window.addEventListener("keydown", (ev) => {
  const tag = ev.target?.tagName;
  const isOmni = ev.target?.dataset?.focusKey === "topbar:search";
  const inField = tag === "INPUT" || tag === "TEXTAREA" || ev.target?.isContentEditable;
  if (ev.key === "/" && !inField && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
    const input = document.querySelector('[data-focus-key="topbar:search"]');
    if (input) {
      ev.preventDefault();
      ctl.ui.omniOpen = true;
      input.focus();
    }
    return;
  }
  if (!isOmni) return;

  if (ev.key === "Escape") {
    ctl.ui.omniOpen = false;
    if (ctl.getSearch(route.view)) {
      ev.preventDefault();
      ctl.setSearch("", route.view);
    } else {
      ev.target.blur();
      ctl.rerender();
    }
  } else if (ev.key === "ArrowDown" && latestOmniMatches.length) {
    ev.preventDefault();
    ctl.ui.omniOpen = true;
    ctl.ui.omniIdx = (ctl.ui.omniIdx + 1) % latestOmniMatches.length;
    ctl.rerender();
  } else if (ev.key === "ArrowUp" && latestOmniMatches.length) {
    ev.preventDefault();
    ctl.ui.omniOpen = true;
    ctl.ui.omniIdx = (ctl.ui.omniIdx - 1 + latestOmniMatches.length) % latestOmniMatches.length;
    ctl.rerender();
  } else if (ev.key === "Enter" && ctl.ui.omniOpen && latestOmniMatches.length) {
    ev.preventDefault();
    activateOmniMatch(latestOmniMatches[ctl.ui.omniIdx] || latestOmniMatches[0]);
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
      : key === "files"
        ? "#files"
        : key === "teams"
          ? "#teams"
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
  const fileCount = (v.state[STORAGE_KEYS.TERM_FILES] || []).filter(
    (f) => f && (!v.enabled || !f.courseId || v.enabled.has(String(f.courseId)))
  ).length;
  return h(
    "aside",
    { class: "td-sidebar" },
    h("div", { class: "td-brand" }, brandMark(22), h("div", {}, h("div", { class: "td-brand-name", text: "IveDue" }), h("div", { class: "td-brand-sub", text: "for Ivey Learn" }))),
    h(
      "nav",
      { class: "td-nav", attrs: { "aria-label": "Views" } },
      h("div", { class: "td-nav-row" }, navButton("dues", "Agenda", "list", route.view === "dues"), urgent ? h("span", { class: ["td-count", v.model.counts.overdue && "is-danger"], text: String(urgent) }) : null),
      h("div", { class: "td-nav-row" }, navButton("files", "Files", "folder", route.view === "files"), fileCount ? h("span", { class: "td-count", text: String(fileCount) }) : null),
      navButton("teams", "Teams & Rooms", "users", route.view === "teams"),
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

function computeOmniMatches(v, rawQ) {
  const q = String(rawQ || "").trim().toLowerCase();
  if (!q) return [];
  const hits = [];

  for (const e of v.model.entries || []) {
    if (e.completed) continue;
    if (matchesDueSearch(e, q)) {
      hits.push({
        kind: "view",
        hash: "#dues",
        view: "dues",
        search: rawQ.trim(),
        badge: "Agenda",
        title: e.item.title,
        meta: [e.item.courseCode, e.item.sessionModule?.topic].filter(Boolean).join(" · ")
      });
    }
    if (hits.length >= 4) break;
  }

  for (const f of v.state[STORAGE_KEYS.TERM_FILES] || []) {
    if (!f || (v.enabled && f.courseId && !v.enabled.has(String(f.courseId)))) continue;
    const hay = `${f.displayName} ${f.courseCode} ${f.folderPath} ${f.sessionNumber ? `session ${f.sessionNumber}` : ""}`.toLowerCase();
    if (hay.includes(q)) {
      hits.push({
        kind: "view",
        hash: "#files",
        view: "files",
        search: rawQ.trim(),
        badge: f.extension ? f.extension.toUpperCase() : "File",
        title: f.displayName,
        meta: `${f.courseCode}${f.sessionNumber != null ? ` · Session ${f.sessionNumber}` : ""}`
      });
    }
    if (hits.length >= 7) break;
  }

  for (const g of v.state[STORAGE_KEYS.TERM_GROUPS] || []) {
    if (!g) continue;
    const hay = `${g.name} ${g.courseCode} ${(g.members || []).map((m) => m.name).join(" ")}`.toLowerCase();
    if (hay.includes(q)) {
      hits.push({
        kind: "view",
        hash: "#teams",
        view: "teams",
        search: rawQ.trim(),
        badge: "Team",
        title: g.name,
        meta: g.courseCode
      });
    }
    if (hits.length >= 9) break;
  }

  for (const c of v.state[STORAGE_KEYS.TERM_GRADES] || []) {
    if (!c || (v.enabled && !v.enabled.has(String(c.courseId)))) continue;
    if (`${c.courseCode} ${c.courseName}`.toLowerCase().includes(q)) {
      hits.push({
        kind: "grade",
        hash: "#grades",
        view: "grades",
        courseId: c.courseId,
        search: "",
        badge: "Grade",
        title: `${c.courseCode} — ${c.courseName || "Course"}`,
        meta: "Open grade breakdown & target solver"
      });
    }
    if (hits.length >= 10) break;
  }

  if (/breakout|room|book|spencer/i.test(q)) {
    hits.unshift({
      kind: "url",
      url: BREAKOUT_ROOMS_URL,
      badge: "Canvas",
      title: "Breakout Rooms — Book a Room",
      meta: "Free rooms around your classes"
    });
  }

  return hits.slice(0, 8);
}

function searchBox(v, ctl) {
  const activeKey = ["dues", "files", "teams", "grades", "updates"].includes(route.view) ? route.view : "dues";
  const q = ctl.getSearch(activeKey);
  latestOmniMatches = ctl.ui.omniOpen && q.trim() ? computeOmniMatches(v, q) : [];
  if (ctl.ui.omniIdx >= latestOmniMatches.length) ctl.ui.omniIdx = 0;

  return h(
    "div",
    { class: "td-omni-wrap" },
    h(
      "div",
      { class: "td-search td-omnibox" },
      h("span", { class: "td-omni-prefix", text: "ivey /" }),
      h("input", {
        class: "td-search-input",
        type: "search",
        value: q,
        attrs: {
          placeholder: "session, slide, team, grade…",
          "aria-label": "Search across courses, files, teams, and deadlines (press / to focus)",
          role: "combobox",
          "aria-expanded": latestOmniMatches.length ? "true" : "false"
        },
        dataset: { focusKey: "topbar:search" },
        on: {
          focus: () => {
            if (!ctl.ui.omniOpen) {
              ctl.ui.omniOpen = true;
            }
          },
          blur: () => {
            setTimeout(() => {
              if (ctl.ui.omniOpen) {
                ctl.ui.omniOpen = false;
                ctl.rerender();
              }
            }, 160);
          },
          input: (ev) => {
            ctl.ui.omniOpen = true;
            ctl.ui.omniIdx = 0;
            ctl.setSearch(ev.target.value, activeKey);
          }
        }
      }),
      q
        ? h(
            "button",
            {
              class: "td-search-clear",
              attrs: { type: "button", "aria-label": "Clear search" },
              on: {
                click: () => {
                  ctl.ui.omniOpen = false;
                  ctl.setSearch("", activeKey);
                }
              }
            },
            icon("x", { size: 12 })
          )
        : h("kbd", { class: "td-search-kbd", text: "/" })
    ),
    latestOmniMatches.length
      ? h(
          "div",
          { class: "td-omni-results", attrs: { role: "listbox", "aria-label": "Quick jump results" } },
          latestOmniMatches.map((hit, idx) =>
            h(
              "button",
              {
                class: ["td-omni-row", idx === ctl.ui.omniIdx && "is-selected"],
                attrs: { type: "button", role: "option", "aria-selected": idx === ctl.ui.omniIdx ? "true" : "false" },
                on: {
                  mousedown: (ev) => {
                    ev.preventDefault();
                    activateOmniMatch(hit);
                  }
                }
              },
              h("span", { class: "td-badge td-badge--subtle", text: hit.badge }),
              h("span", { class: "td-omni-title", text: hit.title }),
              hit.meta ? h("span", { class: "td-omni-meta", text: hit.meta }) : null,
              icon("arrowRight", { size: 12, className: "td-omni-arrow" })
            )
          )
        )
      : null
  );
}

function topbar(v, ctl) {
  const left =
    route.view === "dues"
      ? h(
          "div",
          { class: "td-topbar-left" },
          h("h1", { class: "td-page-title", text: "Agenda" }),
          h(
            "div",
            { class: "td-seg", attrs: { role: "tablist", "aria-label": "Agenda layout" } },
            [
              ["agenda", "List", "list", "#dues"],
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
      : route.view === "files"
        ? h("div", { class: "td-topbar-left" }, h("h1", { class: "td-page-title", text: "Course Files" }))
        : route.view === "teams"
          ? h("div", { class: "td-topbar-left" }, h("h1", { class: "td-page-title", text: "Teams & Rooms" }))
          : route.view === "grades"
            ? h("div", { class: "td-topbar-left" }, h("h1", { class: "td-page-title", text: "Grades" }))
            : route.view === "updates"
              ? h("div", { class: "td-topbar-left" }, h("h1", { class: "td-page-title", text: "Updates" }))
              : h("div", { class: "td-topbar-left" }, h("h1", { class: "td-page-title", text: "Settings" }));

  return h(
    "header",
    { class: "td-topbar" },
    left,
    h(
      "div",
      { class: "td-topbar-right" },
      searchBox(v, ctl),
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
  const rawQuery = ctl.getSearch("dues");
  const q = String(rawQuery || "").trim().toLowerCase();
  let anyOpen = false;
  for (const s of v.model.sections) {
    const entries = filterEntries(s.entries, effectiveFilter).filter((e) => matchesDueSearch(e, q));
    if (!entries.length) continue;
    anyOpen = true;
    out.push(h("section", { class: "td-section" }, sectionHeading(s.label, entries.length, s.key), createCardList(entries, cardCtx)));
  }

  const noDueFiltered = q ? v.model.noDue.filter((e) => matchesDueSearch(e, q)) : v.model.noDue;
  const pastFiltered = q ? v.model.past.filter((e) => matchesDueSearch(e, q)) : v.model.past;
  const doneFiltered = q ? v.model.completed.filter((e) => matchesDueSearch(e, q)) : v.model.completed;
  const anyFoldMatches = noDueFiltered.length > 0 || pastFiltered.length > 0 || doneFiltered.length > 0;

  if (!anyOpen && (!q || !anyFoldMatches)) {
    const msg = q
      ? `Nothing matches “${rawQuery.trim()}”.`
      : v.state[STORAGE_KEYS.TERM_DUES].length
        ? "Nothing dated is left. Nice."
        : "Nothing due yet.";
    out.push(
      h(
        "div",
        { class: "td-empty td-empty--lg" },
        icon("check", { size: 22 }),
        h("p", { text: msg }),
        q
          ? h("button", {
              class: "td-btn td-btn--sm",
              attrs: { type: "button" },
              text: "Clear search",
              on: { click: () => ctl.setSearch("", "dues") }
            })
          : null
      )
    );
  }

  const effectiveOpenSet = q
    ? new Set([
        ...ctl.ui.openFolds,
        ...(noDueFiltered.length ? ["noDue"] : []),
        ...(pastFiltered.length ? ["past"] : []),
        ...(doneFiltered.length ? ["completed"] : [])
      ])
    : ctl.ui.openFolds;

  out.push(
    collapsible({
      key: "noDue",
      title: "No Due Date",
      count: noDueFiltered.length,
      iconName: "inbox",
      hint: "Ongoing tasks without a deadline",
      openSet: effectiveOpenSet,
      onToggle: ctl.toggleFold,
      body: () => (noDueFiltered.length ? createCardList(noDueFiltered, cardCtx) : h("p", { class: "td-muted td-pad", text: "Nothing here." }))
    }),
    collapsible({
      key: "past",
      title: "Past",
      count: pastFiltered.length,
      iconName: "history",
      hint: "Events and items with no online submission",
      openSet: effectiveOpenSet,
      onToggle: ctl.toggleFold,
      body: () => (pastFiltered.length ? createCardList(pastFiltered, cardCtx) : h("p", { class: "td-muted td-pad", text: "Nothing here." }))
    }),
    collapsible({
      key: "completed",
      title: "Done",
      count: doneFiltered.length,
      iconName: "check",
      openSet: effectiveOpenSet,
      onToggle: ctl.toggleFold,
      body: () => (doneFiltered.length ? createCardList(doneFiltered, cardCtx) : h("p", { class: "td-muted td-pad", text: "Nothing checked off yet." }))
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
    hint: unread ? `${unread} unread` : "Grades, due dates & announcements",
    openSet: ctl.ui.openFolds,
    onToggle: ctl.toggleFold,
    body: () => {
      const box = h("div", {});
      box.append(
        createNotificationsView(previewModel, {
          timeZone: v.timeZone,
          hideGrades: Boolean(v.state[STORAGE_KEYS.HIDE_GRADES]),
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
  const q = String(ctl.getSearch("updates") || "").trim().toLowerCase();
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
        hideGrades: Boolean(v.state[STORAGE_KEYS.HIDE_GRADES]),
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
      whatIfDrafts: ctl.ui.whatIfDrafts,
      gradeAllocations: currentAllocations,
      allocDrafts: ctl.ui.allocDrafts,
      targetDrafts: ctl.ui.targetDrafts,
      expandedCourseIds: ctl.ui.expandedGradeCourseIds,
      editingAllocCourseIds: ctl.ui.editingAllocCourseIds,
      searchQuery: ctl.getSearch("grades"),
      timeZone: v.timeZone,
      onToggleCourse: ctl.toggleGradeCourse,
      onToggleAllocEditor: ctl.toggleAllocEditor,
      onAllocDraftChange: ctl.setAllocDraft,
      onSaveAllocation: async (courseId, nextAlloc) => {
        const res = await send({
          type: "updatePrefs",
          prefs: { gradeAllocationPatch: { courseId, allocation: nextAlloc } },
          resync: false
        });
        if (!res?.ok) {
          ctl.showToast("Couldn’t save outline weights.", "warn");
          return;
        }
        ctl.ui.editingAllocCourseIds.delete(String(courseId));
        ctl.clearAllocDraft(courseId);
        ctl.showToast(nextAlloc ? "Saved outline weights" : "Reset to Canvas defaults", "accent");
      },
      onToggleHide: async (hideGrades) => {
        const res = await send({ type: "updatePrefs", prefs: { hideGrades }, resync: false });
        if (!res?.ok) ctl.showToast("Couldn’t save preference.", "warn");
        else ctl.rerender();
      },
      onWhatIf: ctl.setWhatIf,
      onResetWhatIf: ctl.clearWhatIf,
      onTargetChange: ctl.setTargetGrade
    })
  ];
}

function filesView(v, ctl) {
  const first = firstRunState(v, { onRetry: () => ctl.refresh(), large: true });
  if (first) return [first];
  return [
    createFilesView({
      files: v.state[STORAGE_KEYS.TERM_FILES],
      courses: v.state[STORAGE_KEYS.CATALOG_COURSES],
      enabledCourseIds: v.enabled,
      selectedFileIds: ctl.ui.selectedFileIds,
      courseFilter: ctl.ui.fileCourseFilter,
      extFilter: ctl.ui.fileExtFilter,
      searchQuery: ctl.getSearch("files"),
      zipState: zipUi,
      timeZone: v.timeZone,
      onCourseFilter: ctl.setFileCourseFilter,
      onExtFilter: ctl.setFileExtFilter,
      onToggleFile: ctl.toggleFileSelection,
      onSelectMany: ctl.selectManyFiles,
      onClearSelected: ctl.clearSelectedFiles,
      onDownloadZip: async (selectedFiles) => {
        if (zipUi.busy || !selectedFiles.length) return;
        zipUi.busy = true;
        zipUi.completed = 0;
        zipUi.total = selectedFiles.length;
        zipUi.skipped = [];
        ctl.rerender();
        const res = await packageCourseFilesToZip(selectedFiles, {
          onProgress: ({ completed, total }) => {
            zipUi.completed = completed;
            zipUi.total = total;
            ctl.rerender();
          }
        });
        zipUi.busy = false;
        zipUi.skipped = res.skipped || [];
        if (res.includedCount > 0 && res.bytes?.byteLength) {
          const blob = new Blob([res.bytes], { type: "application/zip" });
          const url = URL.createObjectURL(blob);
          const a = h("a", { attrs: { href: url, download: "ivedue-course-files.zip" } });
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          ctl.showToast(
            `Downloaded ZIP (${res.includedCount} file${res.includedCount === 1 ? "" : "s"}, ${formatFileSize(res.bytes.byteLength)})`,
            "accent"
          );
        } else {
          ctl.showToast("Couldn’t pack the selected files. Sign in to Learn, or use the direct links.", "warn");
        }
        ctl.rerender();
      }
    })
  ];
}

function teamsView(v, ctl) {
  const first = firstRunState(v, { onRetry: () => ctl.refresh(), large: true });
  if (first) return [first];
  return [
    createTeamsView({
      groups: v.state[STORAGE_KEYS.TERM_GROUPS],
      roomBookings: v.state[STORAGE_KEYS.TERM_ROOM_BOOKINGS],
      enabledCourseIds: v.enabled,
      searchQuery: ctl.getSearch("teams"),
      timeZone: v.timeZone,
      onCopyText: async (text, toastMsg) => {
        try {
          await navigator.clipboard.writeText(text);
          ctl.showToast(toastMsg || "Copied", "accent");
        } catch {
          ctl.showToast("Clipboard permission blocked.", "warn");
        }
      },
      onDownloadBookingIcs: (booking) => {
        const icsText = buildBookingIcs(booking, { now: v.now, timeZone: v.timeZone });
        if (!icsText) return;
        const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = h("a", { attrs: { href: url, download: `breakout-room-${booking.room}.ics` } });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        ctl.showToast(`Exported Room ${booking.room} to .ics`, "accent");
      },
      cancel: { confirmId: ctl.ui.confirmCancelId, ask: ctl.askCancelRoom, confirm: ctl.cancelRoom },
      onDeleteBooking: async (id) => {
        const res = await send({ type: "deleteRoomBooking", id });
        if (res?.ok) {
          ctl.showToast("Removed room booking", "neutral");
          ctl.rerender();
        }
      }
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
      const isCourses =
        prefs.enabledCourseIds !== undefined ||
        prefs.courseToggle !== undefined ||
        prefs.courseOverrides !== undefined;
      if (isCourses) settingsUi.busy = "prefs";
      ctl.rerender();
      const res = await send({ type: "updatePrefs", prefs });
      settingsUi.busy = null;
      if (!res?.ok) ctl.showToast("Couldn’t save settings.", "warn");
      else ctl.rerender();
    },
    onConfirmWipe: (on) => {
      settingsUi.confirmWipe = on;
      if (on) settingsUi.confirmSignOut = false;
      ctl.rerender();
    },
    onConfirmSignOut: (on) => {
      settingsUi.confirmSignOut = on;
      if (on) settingsUi.confirmWipe = false;
      ctl.rerender();
    },
    onSignOut: async () => {
      settingsUi.busy = "clear";
      settingsUi.confirmSignOut = false;
      ctl.rerender();
      const res = await send({ type: "signOut" });
      settingsUi.busy = null;
      if (!res?.ok) {
        ctl.showToast("Couldn’t sign out.", "warn");
        return;
      }
      ctl.ui.expandedIds.clear();
      ctl.ui.expandedAnnIds.clear();
      ctl.ui.expandedGradeCourseIds.clear();
      ctl.ui.editingAllocCourseIds.clear();
      ctl.ui.allocDrafts = {};
      ctl.clearWhatIf();
      ctl.showToast("Signed out of IveDue", "accent");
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
      : route.view === "files"
        ? filesView(v, controller)
        : route.view === "teams"
          ? teamsView(v, controller)
          : route.view === "grades"
            ? gradesView(v, controller)
            : route.view === "updates"
              ? updatesView(v, controller, notifModel)
              : duesView(v, controller, notifModel);
  const toast = createToast(controller.ui.toast);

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
