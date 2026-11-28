import { h, icon } from "../utils/dom.js";
import { filterEntries } from "../utils/format.js";
import { createCardList } from "./timeline-card.js";
import { sectionHeading } from "./section.js";

const POPUP_SECTIONS = ["overdue", "today", "tomorrow", "this_week"];

function filterBar(activeFilter, { total, tasks, classes }, onFilter) {
  if (!tasks || !classes || typeof onFilter !== "function") return null;
  const tabs = [
    { key: "all", label: "All", count: total },
    { key: "tasks", label: "Due & Exams", count: tasks },
    { key: "classes", label: "Classes", count: classes }
  ];
  return h(
    "div",
    { class: "td-filter-bar td-filter-bar--compact", attrs: { role: "tablist", "aria-label": "Filter items" } },
    tabs.map((t) =>
      h(
        "button",
        {
          class: ["td-filter-pill", activeFilter === t.key && "is-active"],
          attrs: { type: "button", role: "tab", "aria-selected": activeFilter === t.key ? "true" : "false" },
          dataset: { focusKey: `filter:${t.key}` },
          on: { click: () => onFilter(t.key) }
        },
        h("span", { text: t.label }),
        h("span", { class: "td-filter-n", text: String(t.count) })
      )
    )
  );
}

/** Compact "what's next" list: overdue → next 7 days; falls back to the next few later items. */
export function createPopupDueList(model, cardCtx, { onOpenFull, filter = "all", onFilter = null } = {}) {
  const wrap = h("div", { class: "td-pop-list" });
  const soonCount = model.counts.urgent + model.counts.upcomingClasses;
  const bar = filterBar(
    filter,
    { total: soonCount, tasks: model.counts.urgent, classes: model.counts.upcomingClasses },
    onFilter
  );
  if (bar) wrap.append(bar);

  const effectiveFilter = bar ? filter : "all";
  let shown = 0;
  for (const s of model.sections) {
    if (!POPUP_SECTIONS.includes(s.key) || !s.entries.length) continue;
    const filtered = filterEntries(s.entries, effectiveFilter);
    if (!filtered.length) continue;
    shown += filtered.length;
    wrap.append(h("div", { class: "td-pop-section" }, sectionHeading(s.label, filtered.length, s.key), createCardList(filtered, cardCtx)));
  }
  const laterAll = model.sections.find((s) => s.key === "later").entries;
  const later = filterEntries(laterAll, effectiveFilter);
  if (!shown) {
    if (later.length) {
      wrap.append(h("div", { class: "td-pop-section" }, sectionHeading("Coming up", later.length), createCardList(later.slice(0, 4), cardCtx)));
    } else {
      const emptyMsg = effectiveFilter === "tasks"
        ? "No assignments or exams due soon."
        : effectiveFilter === "classes"
          ? "No upcoming classes in the next 7 days."
          : "Nothing due. Enjoy the break.";
      wrap.append(h("div", { class: "td-empty" }, icon("check", { size: 20 }), h("p", { text: emptyMsg })));
    }
  }

  const extras = [];
  if (shown && laterAll.length) extras.push(`${laterAll.length} later`);
  if (model.noDue.length) extras.push(`${model.noDue.length} with no due date`);
  if (model.past.length) extras.push(`${model.past.length} past`);
  if (model.completed.length) extras.push(`${model.completed.length} done`);
  if (extras.length) {
    wrap.append(
      h(
        "button",
        { class: "td-pop-more", attrs: { type: "button" }, dataset: { focusKey: "more" }, on: { click: () => onOpenFull("#dues") } },
        h("span", { text: extras.join(" · ") }),
        icon("chevronRight", { size: 14 })
      )
    );
  }
  return wrap;
}
