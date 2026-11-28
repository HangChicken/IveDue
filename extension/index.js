import { h, icon, brandMark, clear } from "./src/utils/dom.js";
import { createController } from "./src/utils/controller.js";
import { STORAGE_KEYS, send, requestSync } from "./src/utils/store.js";
import { formatSyncAge, monthOfDateKey, selectAnnouncements, shiftMonth, todayKey } from "./src/utils/format.js";
import { createStatusBanner } from "./src/components/status-banner.js";
import { createCardList } from "./src/components/timeline-card.js";
import { collapsible, sectionHeading } from "./src/components/section.js";
import { createAnnouncementList } from "./src/components/announcements.js";
import { createCalendarView } from "./src/components/calendar-view.js";
import { createSettingsView } from "./src/components/settings-view.js";
import { bannerDuplicatesFirstRun, firstRunState } from "./src/components/empty-states.js";

const root = document.getElementById("app");

// ---- Routing: #dues | #dues/calendar | #settings ----
function parseRoute() {
  const hash = location.hash.replace(/^#/, "");
  if (hash.startsWith("settings")) return { view: "settings", mode: "agenda" };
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

function navButton(key, label, iconName, active) {
  return h(
    "button",
    {
      class: ["td-nav-item", active && "is-active"],
      attrs: { type: "button", "aria-current": active ? "page" : null },
      dataset: { focusKey: `nav:${key}` },
      on: { click: () => go(key === "settings" ? "#settings" : route.mode === "calendar" ? "#dues/calendar" : "#dues") }
    },
    icon(iconName),
    h("span", { text: label })
  );
}

function sidebar(v) {
  const urgent = v.model.counts.urgent;
  return h(
    "aside",
    { class: "td-sidebar" },
    h("div", { class: "td-brand" }, brandMark(22), h("div", {}, h("div", { class: "td-brand-name", text: "IveDue" }), h("div", { class: "td-brand-sub", text: "for learn.ivey.ca" }))),
    h(
      "nav",
      { class: "td-nav", attrs: { "aria-label": "Views" } },
      h("div", { class: "td-nav-row" }, navButton("dues", "Dues", "list", route.view === "dues"), urgent ? h("span", { class: ["td-count", v.model.counts.overdue && "is-danger"], text: String(urgent) }) : null),
      navButton("settings", "Settings", "settings", route.view === "settings")
    ),
    h("div", { class: "td-sidebar-foot" },
      h("div", { text: v.state[STORAGE_KEYS.USER]?.name || "" }),
      h("div", { class: "td-muted", text: "Not affiliated with Ivey, Western or Instructure." })
    )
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
      : h("div", { class: "td-topbar-left" }, h("h1", { class: "td-page-title", text: "Settings" }));

  return h(
    "header",
    { class: "td-topbar" },
    left,
    h(
      "div",
      { class: "td-topbar-right" },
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

function agendaView(v, ctl) {
  const cardCtx = ctl.cardCtx(v);
  const out = [];
  let anyOpen = false;
  for (const s of v.model.sections) {
    if (!s.entries.length) continue;
    anyOpen = true;
    out.push(h("section", { class: "td-section" }, sectionHeading(s.label, s.entries.length, s.key), createCardList(s.entries, cardCtx)));
  }
  if (!anyOpen) {
    out.push(h("div", { class: "td-empty td-empty--lg" }, icon("check", { size: 22 }), h("p", { text: v.state[STORAGE_KEYS.TERM_DUES].length ? "Nothing dated is left. Nice." : "No dues yet." })));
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

function announcementsFold(v, ctl) {
  const items = selectAnnouncements(v.state[STORAGE_KEYS.TERM_ANNOUNCEMENTS], v.enabled);
  const unread = items.filter((a) => a.readState === "unread").length;
  if (!annInitialised && v.state[STORAGE_KEYS.TERM_LAST_SYNC]) {
    annInitialised = true;
    if (unread) ctl.ui.openFolds.add("ann");
  }
  return collapsible({
    key: "ann",
    title: "Recent Course Updates",
    count: items.length,
    iconName: "megaphone",
    hint: unread ? `${unread} unread` : null,
    openSet: ctl.ui.openFolds,
    onToggle: ctl.toggleFold,
    body: () => createAnnouncementList(items, { timeZone: v.timeZone })
  });
}

function duesView(v, ctl) {
  const nodes = [];
  const first = firstRunState(v, { onRetry: () => ctl.refresh(), large: true });
  if (first) {
    nodes.push(first);
    return nodes;
  }
  nodes.push(announcementsFold(v, ctl));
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
  const banner = bannerDuplicatesFirstRun(v) && route.view === "dues"
    ? null
    : createStatusBanner(status, { hasData: v.state[STORAGE_KEYS.TERM_DUES].length > 0, onRetry: () => controller.refresh(), bgUnavailable: v.bgUnavailable });
  const content = route.view === "settings" ? [settingsView(v, controller)] : duesView(v, controller);
  const toast = controller.ui.toast ? h("div", { class: `td-toast td-toast--${controller.ui.toast.tone}`, attrs: { role: "status" }, text: controller.ui.toast.text }) : null;

  document.title = v.model.counts.urgent ? `(${v.model.counts.urgent}) IveDue` : "IveDue";
  clear(root).append(
    h("div", { class: "td-shell" },
      sidebar(v),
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
