import { h, icon } from "../utils/dom.js";
import { createCardList } from "./timeline-card.js";
import { sectionHeading } from "./section.js";

const POPUP_SECTIONS = ["overdue", "today", "tomorrow", "this_week"];

/** Compact "what's next" list: overdue → next 7 days; falls back to the next few later items. */
export function createPopupDueList(model, cardCtx, { onOpenFull }) {
  const wrap = h("div", { class: "td-pop-list" });
  let shown = 0;
  for (const s of model.sections) {
    if (!POPUP_SECTIONS.includes(s.key) || !s.entries.length) continue;
    shown += s.entries.length;
    wrap.append(h("div", { class: "td-pop-section" }, sectionHeading(s.label, s.entries.length, s.key), createCardList(s.entries, cardCtx)));
  }
  const later = model.sections.find((s) => s.key === "later").entries;
  if (!shown) {
    if (later.length) {
      wrap.append(h("div", { class: "td-pop-section" }, sectionHeading("Coming up", later.length), createCardList(later.slice(0, 4), cardCtx)));
    } else {
      wrap.append(h("div", { class: "td-empty" }, icon("check", { size: 20 }), h("p", { text: "Nothing due. Enjoy the break." })));
    }
  }

  const extras = [];
  if (shown && later.length) extras.push(`${later.length} later`);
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
