import { h, icon, brandMark, clear } from "./src/utils/dom.js";
import { createController } from "./src/utils/controller.js";
import { openFullView, STORAGE_KEYS } from "./src/utils/store.js";
import { formatSyncAge, selectNotifications } from "./src/utils/format.js";
import { createStatusBanner } from "./src/components/status-banner.js";
import { createPopupDueList } from "./src/components/popup-due-list.js";
import { createNotificationsView } from "./src/components/notifications-view.js";
import { bannerDuplicatesFirstRun, firstRunState } from "./src/components/empty-states.js";

async function openFull(hash) {
  await openFullView(hash);
  window.close();
}

const root = document.getElementById("app");

function render(v, ctl) {
  const { model, state, syncing } = v;
  const status = state[STORAGE_KEYS.SYNC_STATUS];
  const hasData = state[STORAGE_KEYS.TERM_DUES].length > 0;
  const urgent = model.counts.urgent;

  const header = h(
    "header",
    { class: "td-pop-head" },
    h("div", { class: "td-pop-brand" }, brandMark(20), h("span", { class: "td-pop-name", text: "IveDue" }),
      v.neverSynced && !hasData
        ? h("span", { class: "td-pill is-neutral", text: "Not synced" })
        : h("span", {
            class: ["td-pill", model.counts.overdue && "is-danger"],
            attrs: { title: "Assignments & exams overdue or due in the next 7 days" },
            text: urgent ? `${urgent} due soon` : "All clear"
          })),
    h(
      "div",
      { class: "td-pop-actions" },
      h(
        "button",
        {
          class: ["td-icon-btn", syncing && "is-busy"],
          attrs: { type: "button", "aria-label": syncing ? "Syncing" : "Refresh from Canvas", title: syncing ? "Syncing…" : "Refresh", "aria-busy": syncing ? "true" : null },
          dataset: { focusKey: "refresh" },
          on: { click: () => ctl.refresh() }
        },
        icon("refresh", { className: syncing ? "td-spin" : "" })
      ),
      h(
        "button",
        {
          class: "td-btn td-btn--sm",
          attrs: { type: "button" },
          dataset: { focusKey: "openfull" },
          on: { click: () => openFull("") }
        },
        "Full view",
        icon("external", { size: 13 })
      )
    )
  );

  const banner = bannerDuplicatesFirstRun(v)
    ? null
    : createStatusBanner(status, { hasData, onRetry: () => ctl.refresh(), bgUnavailable: v.bgUnavailable });

  const firstRun = firstRunState(v, { onRetry: () => ctl.refresh() });
  const notifModel = firstRun
    ? { items: [], allItems: [], counts: { all: 0, unread: 0, grade: 0, feedback: 0, ddl: 0, announcement: 0, inbox: 0 } }
    : selectNotifications(
        state[STORAGE_KEYS.TERM_NOTIFICATIONS],
        state[STORAGE_KEYS.TERM_ANNOUNCEMENTS],
        v.enabled,
        state[STORAGE_KEYS.SEEN_NOTIFICATION_IDS],
        { category: ctl.ui.notifFilter, limit: 25 }
      );

  const tabSwitch = firstRun
    ? null
    : h(
        "div",
        { class: "td-pop-tabs", attrs: { role: "tablist", "aria-label": "Popup view" } },
        h(
          "button",
          {
            class: ["td-pop-tab", ctl.ui.popupTab !== "updates" && "is-active"],
            attrs: { type: "button", role: "tab", "aria-selected": ctl.ui.popupTab !== "updates" ? "true" : "false" },
            dataset: { focusKey: "ptab:dues" },
            on: { click: () => ctl.setPopupTab("dues") }
          },
          icon("list", { size: 13 }),
          h("span", { text: "Agenda" })
        ),
        h(
          "button",
          {
            class: ["td-pop-tab", ctl.ui.popupTab === "updates" && "is-active"],
            attrs: { type: "button", role: "tab", "aria-selected": ctl.ui.popupTab === "updates" ? "true" : "false" },
            dataset: { focusKey: "ptab:updates" },
            on: { click: () => ctl.setPopupTab("updates") }
          },
          icon("megaphone", { size: 13 }),
          h("span", { text: "Updates" }),
          notifModel.counts.unread > 0
            ? h("span", { class: "td-pop-tab-badge", text: String(notifModel.counts.unread) })
            : notifModel.counts.all > 0
              ? h("span", { class: "td-filter-n", text: String(notifModel.counts.all) })
              : null
        )
      );

  const body = firstRun
    ? [firstRun]
    : ctl.ui.popupTab === "updates"
      ? [
          createNotificationsView(notifModel, {
            timeZone: v.timeZone,
            compact: true,
            hideGrades: Boolean(state[STORAGE_KEYS.HIDE_GRADES]),
            activeCategory: ctl.ui.notifFilter,
            expandedIds: ctl.ui.expandedAnnIds,
            onCategory: ctl.setNotifFilter,
            onToggle: ctl.toggleAnn,
            onMarkAllRead: ctl.markAllNotificationsRead
          })
        ]
      : [
          createPopupDueList(model, ctl.cardCtx(v, { compact: true }), {
            onOpenFull: (hash) => openFull(hash),
            filter: ctl.ui.filter,
            onFilter: ctl.setFilter
          })
        ];

  const footer = h(
    "footer",
    { class: "td-pop-foot" },
    h("span", { text: formatSyncAge(state[STORAGE_KEYS.TERM_LAST_SYNC], v.now) }),
    h(
      "div",
      { class: "td-pop-quick" },
      h("button", { class: "td-pop-qbtn", attrs: { type: "button" }, text: "Files", on: { click: () => openFull("#files") } }),
      h("button", { class: "td-pop-qbtn", attrs: { type: "button" }, text: "Teams", on: { click: () => openFull("#teams") } }),
      h("button", { class: "td-pop-qbtn", attrs: { type: "button" }, text: "Grades", on: { click: () => openFull("#grades") } })
    ),
    h("span", { class: "td-muted", text: v.timeZoneLabel })
  );

  const toast = ctl.ui.toast ? h("div", { class: `td-toast td-toast--${ctl.ui.toast.tone}`, attrs: { role: "status" }, text: ctl.ui.toast.text }) : null;

  clear(root).append(
    header,
    ...(tabSwitch ? [tabSwitch] : []),
    ...(banner ? [banner] : []),
    h("main", { class: "td-pop-body", dataset: { scrollKey: "popup-body" } }, ...body),
    footer,
    ...(toast ? [toast] : [])
  );
}

createController({ render }).init();
