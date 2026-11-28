import { h, icon, extLink } from "../utils/dom.js";
import { getSanitizer } from "../utils/sanitize.js";
import { courseColorSlot, formatShortDate } from "../utils/format.js";

export function createAnnouncementList(items, { timeZone, expandedIds = null, onToggle = null } = {}) {
  if (!items.length) return h("p", { class: "td-muted td-pad", text: "No recent updates from your courses." });
  const interactive = expandedIds instanceof Set && typeof onToggle === "function";

  return h(
    "ul",
    { class: "td-ann-list", attrs: { role: "list" } },
    items.map((a) => {
      const hasBody = typeof a.messageRawHtml === "string" && a.messageRawHtml.trim().length > 0;
      const canExpand = interactive && hasBody;
      const expanded = canExpand && expandedIds.has(a.id);

      const mainContent = [
        h("span", { class: "td-ann-dot", attrs: { "aria-label": a.readState === "unread" ? "Unread" : null, role: a.readState === "unread" ? "img" : null } }),
        h("span", { class: "td-course td-course--plain", dataset: { slot: courseColorSlot(a.courseId) } }, h("span", { class: "td-course-dot" }), a.courseCode || "Course"),
        h("span", { class: "td-ann-title", text: a.title || "Announcement" }),
        a.isUrgentKeyword ? h("span", { class: "td-badge td-badge--warn", text: "Deadline" }) : null,
        h("span", { class: "td-ann-date", text: formatShortDate(a.postedAt, timeZone) })
      ];

      if (!canExpand) {
        return h(
          "li",
          { class: ["td-ann", a.readState === "unread" && "is-unread", a.isUrgentKeyword && "is-urgent"] },
          extLink(
            a.url,
            { class: "td-ann-link" },
            ...mainContent,
            icon("external", { size: 13, className: "td-ann-ext" })
          )
        );
      }

      const row = h(
        "div",
        { class: "td-ann-row" },
        h(
          "button",
          {
            class: "td-ann-trigger",
            attrs: { type: "button", "aria-expanded": expanded ? "true" : "false", "aria-controls": `ann-body-${a.id}` },
            dataset: { focusKey: `ann:${a.id}` },
            on: { click: () => onToggle(a.id) }
          },
          ...mainContent,
          icon("chevronDown", { size: 13, className: "td-ann-chev" })
        ),
        extLink(
          a.url,
          { class: "td-ann-open", attrs: { "aria-label": `Open announcement in Canvas: ${a.title || "Announcement"}`, title: "Open in Canvas ↗" } },
          icon("external", { size: 13 })
        )
      );

      const li = h(
        "li",
        { class: ["td-ann", a.readState === "unread" && "is-unread", a.isUrgentKeyword && "is-urgent", expanded && "is-expanded"] },
        row
      );

      if (expanded) {
        const { fragment, isEmpty } = getSanitizer().sanitizeDescription(a.messageRawHtml);
        const bodyEl = h("div", { class: "td-ann-body", attrs: { id: `ann-body-${a.id}` } });
        if (a.authorName) {
          bodyEl.append(h("div", { class: "td-ann-author", text: `Posted by ${a.authorName}` }));
        }
        const prose = h("div", { class: "td-prose" });
        if (isEmpty) {
          prose.append(h("p", { class: "td-empty-desc", text: "Open in Canvas to view this announcement." }));
        } else {
          prose.append(fragment);
        }
        bodyEl.append(
          prose,
          h("div", { class: "td-ann-foot" }, extLink(a.url, { class: "td-btn td-btn--sm" }, "Open in Canvas", icon("external", { size: 13 })))
        );
        li.append(bodyEl);
      }

      return li;
    })
  );
}
