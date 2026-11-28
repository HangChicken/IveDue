import { h, icon, brandMark, clear } from "./src/utils/dom.js";
import { createController } from "./src/utils/controller.js";
import { openFullView, STORAGE_KEYS } from "./src/utils/store.js";
import { formatSyncAge } from "./src/utils/format.js";
import { createStatusBanner } from "./src/components/status-banner.js";
import { createPopupDueList } from "./src/components/popup-due-list.js";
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
        : h("span", { class: ["td-pill", model.counts.overdue && "is-danger"], attrs: { title: "Overdue or due in the next 7 days" }, text: urgent ? `${urgent} due soon` : "All clear" })),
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
          attrs: { type: "button", title: "Open the full workspace in a tab" },
          dataset: { focusKey: "openfull" },
          on: { click: () => openFull("") }
        },
        "Open full",
        icon("external", { size: 13 })
      )
    )
  );

  const banner = bannerDuplicatesFirstRun(v)
    ? null
    : createStatusBanner(status, { hasData, onRetry: () => ctl.refresh(), bgUnavailable: v.bgUnavailable });

  const body =
    firstRunState(v, { onRetry: () => ctl.refresh() }) ||
    createPopupDueList(model, ctl.cardCtx(v, { compact: true }), { onOpenFull: (hash) => openFull(hash) });

  const footer = h("footer", { class: "td-pop-foot" },
    h("span", { text: formatSyncAge(state[STORAGE_KEYS.TERM_LAST_SYNC], v.now) }),
    h("span", { class: "td-muted", text: `Times in ${v.timeZoneLabel}` })
  );

  const toast = ctl.ui.toast ? h("div", { class: `td-toast td-toast--${ctl.ui.toast.tone}`, attrs: { role: "status" }, text: ctl.ui.toast.text }) : null;

  clear(root).append(header, ...(banner ? [banner] : []), h("main", { class: "td-pop-body", dataset: { scrollKey: "popup-body" } }, body), footer, ...(toast ? [toast] : []));
}

createController({ render }).init();
