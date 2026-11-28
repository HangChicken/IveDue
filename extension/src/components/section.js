import { h, icon } from "../utils/dom.js";

/**
 * Collapsible section whose open state lives in `openSet` (survives re-renders).
 */
export function collapsible({ key, title, count = null, openSet, onToggle, iconName = null, body, hint = null }) {
  const open = openSet.has(key);
  const bodyId = `section-${key}`;
  return h(
    "section",
    { class: ["td-fold", open && "is-open"] },
    h(
      "button",
      {
        class: "td-fold-head",
        attrs: { type: "button", "aria-expanded": open ? "true" : "false", "aria-controls": bodyId },
        dataset: { focusKey: `fold:${key}` },
        on: { click: () => onToggle(key) }
      },
      icon("chevronRight", { size: 14, className: "td-fold-chevron" }),
      iconName ? icon(iconName, { size: 14 }) : null,
      h("span", { class: "td-fold-title", text: title }),
      count != null ? h("span", { class: "td-count", text: String(count) }) : null,
      hint ? h("span", { class: "td-fold-hint", text: hint }) : null
    ),
    open ? h("div", { class: "td-fold-body", attrs: { id: bodyId } }, typeof body === "function" ? body() : body) : null
  );
}

export function sectionHeading(label, count, tone = "") {
  return h("h2", { class: ["td-section-title", tone && `is-${tone}`] }, h("span", { text: label }), h("span", { class: "td-count", text: String(count) }));
}
