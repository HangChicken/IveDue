import { h, icon, extLink } from "../utils/dom.js";
import { courseColorSlot, formatShortDate } from "../utils/format.js";

export function createAnnouncementList(items, { timeZone }) {
  if (!items.length) return h("p", { class: "td-muted td-pad", text: "No recent updates from your courses." });
  return h(
    "ul",
    { class: "td-ann-list", attrs: { role: "list" } },
    items.map((a) =>
      h(
        "li",
        { class: ["td-ann", a.readState === "unread" && "is-unread", a.isUrgentKeyword && "is-urgent"] },
        extLink(
          a.url,
          { class: "td-ann-link" },
          h("span", { class: "td-ann-dot", attrs: { "aria-label": a.readState === "unread" ? "Unread" : null, role: a.readState === "unread" ? "img" : null } }),
          h("span", { class: "td-course td-course--plain", dataset: { slot: courseColorSlot(a.courseId) } }, h("span", { class: "td-course-dot" }), a.courseCode || "Course"),
          h("span", { class: "td-ann-title", text: a.title || "Announcement" }),
          a.isUrgentKeyword ? h("span", { class: "td-badge td-badge--warn", text: "Deadline" }) : null,
          h("span", { class: "td-ann-date", text: formatShortDate(a.postedAt, timeZone) }),
          icon("external", { size: 13, className: "td-ann-ext" })
        )
      )
    )
  );
}
