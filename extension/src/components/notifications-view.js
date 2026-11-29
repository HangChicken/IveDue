import { h, icon, extLink } from "../utils/dom.js";
import { getSanitizer } from "../utils/sanitize.js";
import { courseColorSlot, formatScoreBadge, formatShortDate } from "../utils/format.js";

const CATEGORY_META = Object.freeze({
  grade: { label: "Grade", tone: "accent" },
  feedback: { label: "Feedback", tone: "info" },
  ddl: { label: "Due date", tone: "warn" },
  announcement: { label: "Announcement", tone: "neutral" },
  inbox: { label: "Inbox", tone: "accent" }
});

export function createNotificationsView(
  notifModel,
  {
    timeZone,
    compact = false,
    hideGrades = false,
    activeCategory = "all",
    expandedIds = new Set(),
    onCategory = null,
    onToggle = null,
    onMarkAllRead = null
  } = {}
) {
  const { items, allItems, counts } = notifModel;
  const wrap = h("div", { class: ["td-notif-wrap", compact && "is-compact"] });

  const tabs = [
    { key: "all", label: "All", count: counts.all },
    { key: "grade", label: "Grades", count: counts.grade },
    { key: "feedback", label: "Feedback", count: counts.feedback || 0 },
    { key: "ddl", label: "Due dates", count: counts.ddl },
    { key: "announcement", label: compact ? "Posts" : "Announcements", count: counts.announcement },
    { key: "inbox", label: "Inbox", count: counts.inbox }
  ].filter((t) => t.key === "all" || t.count > 0);

  if (tabs.length > 1 || counts.unread > 0) {
    const topRow = h("div", { class: "td-notif-bar" });
    if (tabs.length > 1 && typeof onCategory === "function") {
      topRow.append(
        h(
          "div",
          { class: "td-filter-bar td-notif-tabs", attrs: { role: "tablist", "aria-label": "Filter updates" } },
          tabs.map((t) =>
            h(
              "button",
              {
                class: ["td-filter-pill", activeCategory === t.key && "is-active"],
                attrs: { type: "button", role: "tab", "aria-selected": activeCategory === t.key ? "true" : "false" },
                dataset: { focusKey: `nfilter:${t.key}` },
                on: { click: () => onCategory(t.key) }
              },
              h("span", { text: t.label }),
              h("span", { class: "td-filter-n", text: String(t.count) })
            )
          )
        )
      );
    }
    if (counts.unread > 0 && typeof onMarkAllRead === "function") {
      const unreadIds = allItems.filter((n) => n.effectiveUnread).map((n) => n.id);
      topRow.append(
        h(
          "button",
          {
            class: "td-btn td-btn--ghost td-btn--sm td-notif-markall",
            attrs: { type: "button" },
            dataset: { focusKey: "notif:markall" },
            text: "Mark all read",
            on: { click: () => onMarkAllRead(unreadIds) }
          }
        )
      );
    }
    wrap.append(topRow);
  }

  if (!items.length) {
    wrap.append(
      h(
        "div",
        { class: "td-empty" },
        icon("inbox", { size: 20 }),
        h("p", { text: counts.all ? "Nothing in this filter." : "No recent grades, due date changes, or messages." })
      )
    );
    return wrap;
  }

  const list = h(
    "ul",
    { class: "td-ann-list td-notif-list", attrs: { role: "list" } },
    items.map((n) => {
      const hasBody = typeof n.bodyRawHtml === "string" && n.bodyRawHtml.trim().length > 0;
      const canExpand = typeof onToggle === "function" && hasBody;
      const expanded = canExpand && expandedIds.has(n.id);
      const catMeta = CATEGORY_META[n.category] || CATEGORY_META.announcement;
      const rawScoreText = formatScoreBadge(n);
      const scoreBadge = rawScoreText
        ? h("span", {
            class: ["td-badge td-badge--score", hideGrades && "is-masked"],
            attrs: hideGrades ? { "aria-label": "Grade hidden" } : null,
            text: hideGrades ? "•••" : rawScoreText
          })
        : null;

      const mainParts = [
        h("span", {
          class: "td-ann-dot",
          attrs: { "aria-label": n.effectiveUnread ? "Unread" : null, role: n.effectiveUnread ? "img" : null }
        }),
        h(
          "span",
          { class: "td-course td-course--plain", dataset: { slot: courseColorSlot(n.courseId || "inbox") } },
          h("span", { class: "td-course-dot" }),
          n.courseCode || "Canvas"
        ),
        h("span", { class: `td-badge td-badge--${catMeta.tone}`, text: catMeta.label }),
        scoreBadge,
        h("span", { class: "td-ann-title", text: n.title || "Update" }),
        h("span", { class: "td-ann-date", text: formatShortDate(n.createdAt, timeZone) })
      ];

      if (!canExpand) {
        return h(
          "li",
          { class: ["td-ann", n.effectiveUnread && "is-unread", n.isUrgent && "is-urgent"] },
          extLink(n.url, { class: "td-ann-link" }, ...mainParts, icon("external", { size: 13, className: "td-ann-ext" }))
        );
      }

      const row = h(
        "div",
        { class: "td-ann-row" },
        h(
          "button",
          {
            class: "td-ann-trigger",
            attrs: { type: "button", "aria-expanded": expanded ? "true" : "false", "aria-controls": `notif-body-${n.id}` },
            dataset: { focusKey: `notif:${n.id}` },
            on: { click: () => onToggle(n.id) }
          },
          ...mainParts,
          icon("chevronDown", { size: 13, className: "td-ann-chev" })
        ),
        extLink(
          n.url,
          { class: "td-ann-open", attrs: { "aria-label": `Open in Canvas: ${n.title || "Update"}`, title: "Open in Canvas ↗" } },
          icon("external", { size: 13 })
        )
      );

      const li = h(
        "li",
        { class: ["td-ann", n.effectiveUnread && "is-unread", n.isUrgent && "is-urgent", expanded && "is-expanded"] },
        row
      );

      if (expanded) {
        const { fragment, isEmpty } = getSanitizer().sanitizeDescription(n.bodyRawHtml);
        const bodyEl = h("div", { class: "td-ann-body", attrs: { id: `notif-body-${n.id}` } });
        if (n.authorName) {
          bodyEl.append(h("div", { class: "td-ann-author", text: `From ${n.authorName}` }));
        }
        const prose = h("div", { class: "td-prose" });
        if (isEmpty) {
          prose.append(h("p", { class: "td-empty-desc", text: "Open in Canvas to view full details." }));
        } else {
          prose.append(fragment);
        }
        bodyEl.append(
          prose,
          h("div", { class: "td-ann-foot" }, extLink(n.url, { class: "td-btn td-btn--sm" }, "Open in Canvas", icon("external", { size: 13 })))
        );
        li.append(bodyEl);
      }

      return li;
    })
  );

  wrap.append(list);
  return wrap;
}
