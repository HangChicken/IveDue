/**
 * Due card + inline detail drawer.
 * Two effortless actions on every card:
 *   1. ↗ direct jump to the best Canvas target (assignment, session page/Modules, or calendar fallback)
 *   2. in-place drawer with sanitized instructions + fallback to the course content hub
 * Check-off is available on EVERY item (not gated on isGroupTask).
 */

import { h, icon, extLink } from "../utils/dom.js";
import { getSanitizer } from "../utils/sanitize.js";
import {
  courseBadgeText,
  courseColorSlot,
  eventBadgeInfo,
  formatDueDateTime,
  formatEventTimeRange,
  formatPoints,
  formatRelative,
  formatTime,
  getDdlChangeInfo,
  getLockInfo,
  pickBestEventLink,
  resolveDisplayTimeZone,
  submissionTypeLabels,
  timeZoneShortName
} from "../utils/format.js";

const eventLinksCache = new Map();
const MAX_EVENT_LINK_CACHE = 250;

function getSanitizedEventLinks(item) {
  if (!item || item.source !== "calendar_event") return [];
  const raw = typeof item.descriptionRawHtml === "string" ? item.descriptionRawHtml : "";
  if (!raw || !/href\s*=/i.test(raw)) return [];
  if (eventLinksCache.has(raw)) return eventLinksCache.get(raw);
  const { links } = getSanitizer().sanitizeDescription(raw);
  if (eventLinksCache.size >= MAX_EVENT_LINK_CACHE) eventLinksCache.clear();
  eventLinksCache.set(raw, links);
  return links;
}

function resolvePrimaryJump(item) {
  return pickBestEventLink(item, getSanitizedEventLinks(item));
}

function badge(text, tone = "neutral", iconName = null, title = null) {
  return h("span", { class: `td-badge td-badge--${tone}`, attrs: { title } }, iconName ? icon(iconName, { size: 12 }) : null, text);
}

export function courseChip(item) {
  return h(
    "span",
    { class: "td-course", attrs: { title: item.courseName || "" }, dataset: { slot: courseColorSlot(item.courseId) } },
    h("span", { class: "td-course-dot", attrs: { "aria-hidden": "true" } }),
    courseBadgeText(item)
  );
}

/** Strike the row through for a beat before it leaves the list (instant under reduced motion). */
export function completeWithFlourish(row, done) {
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!row || still) return done();
  row.classList.add("is-completing");
  setTimeout(done, 420);
}

export function checkButton(entry, ctx) {
  const { item, completed } = entry;
  const label = completed ? `Mark “${item.title}” as not done` : `Mark “${item.title}” as done`;
  return h(
    "button",
    {
      class: ["td-check", completed && "is-checked"],
      attrs: { type: "button", role: "checkbox", "aria-checked": completed ? "true" : "false", "aria-label": label, title: completed ? "Mark as not done" : "Mark as done" },
      dataset: { focusKey: `check:${item.id}` },
      on: {
        click: (ev) => {
          ev.stopPropagation();
          if (completed) return ctx.onToggle(item.id, false);
          completeWithFlourish(ev.currentTarget.closest(".td-card"), () => ctx.onToggle(item.id, true));
        }
      }
    },
    icon("check", { size: 13 })
  );
}

function jumpButton(item, primary, compact) {
  return extLink(
    primary.url,
    {
      class: ["td-jump", primary.isDirectContent && "is-direct"],
      attrs: { "aria-label": `${primary.label}: ${item.title}`, title: `${primary.label} ↗` },
      dataset: { focusKey: `jump:${item.id}` },
      on: { click: (ev) => ev.stopPropagation() }
    },
    compact ? null : h("span", { class: "td-jump-text", text: primary.shortLabel }),
    icon("external", { size: 14 })
  );
}

function statusBadges(entry, ctx) {
  const { item, completed, isManual } = entry;
  const out = [];
  const kindBadge = eventBadgeInfo(item);
  if (kindBadge) out.push(badge(kindBadge.label, kindBadge.tone));
  if (item.isNew && !completed) out.push(badge("New", "accent", "sparkle"));
  const ddl = getDdlChangeInfo(item, ctx.timeZone);
  if (ddl) out.push(badge("Due date changed", "warn", "clock", ddl.text));
  if (item.missing && !completed) out.push(badge("Missing", "danger"));
  if (item.late) out.push(badge("Late", "warn"));
  if (item.excused) out.push(badge("Excused", "neutral"));
  if (item.isGroupTask) out.push(badge("Group", "neutral", "users"));
  if (isManual && completed && !item.autoCompleted) out.push(badge("Checked off", "accent", "check"));
  if (item.lockedForUser) out.push(badge("Locked", "neutral", "lock"));
  return out;
}

function metaLine(entry, ctx) {
  const { item, cls } = entry;
  const parts = [];
  if (item.dueAt) {
    let timeText;
    if (item.source === "calendar_event") {
      const compactTime = ctx.compact && (cls.bucket === "today" || cls.bucket === "tomorrow");
      const formatted = formatEventTimeRange(item.dueAt, item.endAt, ctx.timeZone, { compact: compactTime });
      timeText = formatted.hasRange ? formatted.text : `Starts ${formatted.text}`;
    } else {
      timeText = ctx.compact ? formatCompactDue(entry, ctx) : formatDueDateTime(item.dueAt, ctx.timeZone);
    }
    const fullTitle = item.source === "calendar_event"
      ? `${formatEventTimeRange(item.dueAt, item.endAt, ctx.timeZone).text} (${ctx.timeZoneLabel})`
      : `${formatDueDateTime(item.dueAt, ctx.timeZone)} (${ctx.timeZoneLabel})`;
    parts.push(
      h(
        "span",
        { class: ["td-due", `is-${entry.isPast ? "past" : cls.bucket}`], attrs: { title: fullTitle } },
        timeText
      )
    );
    if (!entry.completed) parts.push(h("span", { class: "td-rel", text: formatRelative(item.dueAt, ctx.now, ctx.timeZone) }));
  } else {
    parts.push(h("span", { class: "td-due is-no_due_date", text: "No due date" }));
  }
  if (item.locationName) {
    parts.push(
      h(
        "span",
        { class: "td-loc", attrs: { title: `Location: ${item.locationName}` } },
        icon("mapPin", { size: 11 }),
        item.locationName
      )
    );
  }
  const pts = formatPoints(item.pointsPossible);
  if (pts) parts.push(h("span", { class: "td-pts", text: pts }));
  if (!ctx.compact && item.source === "assignment") {
    const types = submissionTypeLabels(item.submissionTypes);
    if (types.length) parts.push(h("span", { class: "td-types", text: types.join(" · ") }));
  }
  const withSep = [];
  parts.forEach((p, i) => {
    if (i) withSep.push(h("span", { class: "td-sep", attrs: { "aria-hidden": "true" }, text: "·" }));
    withSep.push(p);
  });
  return h("div", { class: "td-meta" }, withSep);
}

function formatCompactDue(entry, ctx) {
  const b = entry.cls.bucket;
  if (b === "today" || b === "tomorrow") return formatTime(entry.item.dueAt, ctx.timeZone);
  return formatDueDateTime(entry.item.dueAt, ctx.timeZone);
}

function buildDrawer(entry, ctx, primary) {
  const { item } = entry;
  const drawer = h("div", { class: "td-drawer", attrs: { id: `drawer-${item.id}`, role: "region", "aria-label": `Details for ${item.title}` } });
  const sanitizer = getSanitizer();

  const ddl = getDdlChangeInfo(item, ctx.timeZone);
  if (ddl) {
    drawer.append(
      h(
        "div",
        { class: "td-note td-note--warn" },
        icon("clock", { size: 14 }),
        h("span", { class: "td-note-text" }, item.dueAt ? `Due date changed: ${ddl.from} → ${ddl.to}` : `Due date removed (was ${ddl.from})`),
        h("button", {
          class: "td-btn td-btn--ghost td-btn--sm",
          attrs: { type: "button" },
          dataset: { focusKey: `ack:${item.id}` },
          text: "Got it",
          on: { click: () => ctx.onAckDdl(item) }
        })
      )
    );
  }

  const lock = getLockInfo(item, ctx.now, ctx.timeZone);
  if (lock) drawer.append(h("div", { class: `td-note td-note--${lock.tone === "locked" ? "danger" : lock.tone}` }, icon("lock", { size: 14 }), h("span", { class: "td-note-text", text: lock.text })));

  if (item.dueAt) {
    const systemTz = resolveDisplayTimeZone("system");
    if (systemTz !== ctx.timeZone) {
      const otherTz = ctx.timeZone === "America/Toronto" ? systemTz : "America/Toronto";
      const otherLabel = ctx.timeZone === "America/Toronto" ? "Your local time" : "Toronto time";
      const otherText = formatDueDateTime(item.dueAt, otherTz);
      const otherShort = timeZoneShortName(otherTz, ctx.now);
      drawer.append(
        h(
          "div",
          { class: "td-note td-note--muted" },
          icon("clock", { size: 14 }),
          h("span", { class: "td-note-text", text: `${otherLabel}: ${otherText} (${otherShort})` })
        )
      );
    }
  }

  if (item.missing && !entry.completed) {
    drawer.append(
      h(
        "div",
        { class: "td-note td-note--danger" },
        icon("alert", { size: 14 }),
        h("span", {
          class: "td-note-text",
          text: "Canvas marks this as missing. If a teammate already submitted it, check it off locally."
        })
      )
    );
  } else if (entry.isManual && entry.completed && !item.autoCompleted) {
    drawer.append(
      h(
        "div",
        { class: "td-note td-note--muted" },
        icon("check", { size: 14 }),
        h("span", {
          class: "td-note-text",
          text: "Checked off locally — Canvas still shows this as unsubmitted."
        })
      )
    );
  }

  if (Array.isArray(item.sessionModule?.items) && item.sessionModule.items.length) {
    const modBox = h("div", { class: "td-mod-box" });
    modBox.append(
      h(
        "div",
        { class: "td-links-title" },
        item.sessionModule.sessionNumber
          ? `Session ${item.sessionModule.sessionNumber} · Module items`
          : "Module items"
      )
    );
    const list = h("ul", { class: "td-mod-list" });
    for (const mi of item.sessionModule.items) {
      if (mi.type === "SubHeader") {
        list.append(h("li", { class: "td-mod-sub", text: mi.title }));
      } else {
        list.append(
          h(
            "li",
            { class: "td-mod-item" },
            extLink(
              mi.url,
              { class: "td-link-row" },
              icon(mi.type === "Assignment" || mi.type === "Quiz" ? "check" : "link", { size: 13 }),
              h("span", { text: mi.title }),
              mi.type && mi.type !== "Page" ? h("span", { class: "td-link-host", text: mi.type }) : null
            )
          )
        );
      }
    }
    modBox.append(list);
    drawer.append(modBox);
  }

  const body = h("div", { class: "td-prose", dataset: { scrollKey: `prose:${item.id}` } });
  if (item.lockedForUser) {
    const why = sanitizer.toPlainText(item.lockExplanation || "") || "This item isn’t open to students yet.";
    body.append(h("p", { class: "td-locked-msg" }, icon("lock", { size: 14 }), h("span", { text: why })));
  } else {
    const { fragment, links, isEmpty } = sanitizer.sanitizeDescription(item.descriptionRawHtml);
    if (isEmpty) {
      body.append(h("p", { class: "td-empty-desc", text: `No instructions posted here. Check ${item.courseContentLabel || "the course page"} for details.` }));
    } else {
      body.append(fragment);
      const canvasLinks = links.filter((l) => l.href !== item.assignmentUrl);
      if (canvasLinks.length) {
        drawer.dataset.links = String(canvasLinks.length);
        body.append(
          h(
            "div",
            { class: "td-links" },
            h("div", { class: "td-links-title", text: "Links in this description" }),
            h(
              "ul",
              {},
              canvasLinks.slice(0, 12).map((l) =>
                h(
                  "li",
                  {},
                  extLink(
                    l.href,
                    { class: "td-link-row", allowMailto: true },
                    icon(l.kind === "external" ? "external" : l.kind === "email" ? "mail" : "link", { size: 13 }),
                    h("span", { text: l.text }),
                    l.kind === "external" && l.host ? h("span", { class: "td-link-host", text: l.host }) : null
                  )
                )
              )
            )
          )
        );
      }
    }
  }
  drawer.append(body);

  const footer = h("div", { class: "td-drawer-footer" });
  footer.append(
    extLink(primary.url, { class: "td-btn td-btn--primary", dataset: { focusKey: `open:${item.id}` } }, primary.label, icon("external", { size: 14 }))
  );
  if (item.courseContentUrl && item.courseContentUrl !== primary.url) {
    footer.append(
      extLink(item.courseContentUrl, { class: "td-btn", dataset: { focusKey: `hub:${item.id}` } }, `Open ${item.courseContentLabel || "Course Home"}`, icon("external", { size: 14 }))
    );
  }
  if (primary.isDirectContent && item.assignmentUrl && item.assignmentUrl !== primary.url) {
    footer.append(
      extLink(item.assignmentUrl, { class: "td-btn td-btn--ghost", dataset: { focusKey: `cal:${item.id}` } }, "Open in Calendar", icon("calendar", { size: 14 }))
    );
  }
  if (entry.isManual) {
    footer.append(
      h(
        "button",
        {
          class: "td-btn td-btn--ghost",
          attrs: { type: "button", title: "Follow Canvas submission status again" },
          dataset: { focusKey: `reset:${item.id}` },
          on: { click: () => ctx.onResetOverride(item.id) }
        },
        icon("undo", { size: 14 }),
        "Undo check-off"
      )
    );
  }
  drawer.append(footer);
  return drawer;
}

/**
 * @param entry { item, completed, isManual, isPast, eventKind, isClassSession, cls }
 * @param ctx { timeZone, timeZoneLabel, now, compact, expandedIds:Set, onToggle, onExpand, onAckDdl, onResetOverride }
 */
export function createDueCard(entry, ctx) {
  const { item, completed, cls } = entry;
  const expanded = ctx.expandedIds.has(item.id);
  const tone = completed ? "done" : entry.isPast ? "past" : cls.bucket;
  const primary = resolvePrimaryJump(item);

  const titleBtn = h(
    "button",
    {
      class: "td-card-main",
      attrs: { type: "button", "aria-expanded": expanded ? "true" : "false", "aria-controls": `drawer-${item.id}` },
      dataset: { focusKey: `card:${item.id}` },
      on: { click: () => ctx.onExpand(item.id) }
    },
    h("div", { class: "td-card-top" }, courseChip(item), statusBadges(entry, ctx), icon("chevronDown", { size: 13, className: "td-card-chevron" })),
    h("div", { class: "td-title", text: item.title || "Untitled" }),
    item.sessionModule?.topic
      ? h("div", { class: "td-subtitle", text: item.sessionModule.topic })
      : null,
    metaLine(entry, ctx)
  );

  const card = h(
    "li",
    {
      class: [
        "td-card",
        `is-${tone}`,
        !completed && !entry.isPast && entry.eventKind === "exam" && "is-exam",
        !completed && !entry.isPast && entry.isClassSession && "is-class",
        expanded && "is-expanded",
        ctx.compact && "is-compact"
      ],
      dataset: { id: item.id }
    },
    h(
      "div",
      { class: "td-card-row" },
      // Classes simply end; only work you hand in or sit gets a checkbox.
      entry.isClassSession && !completed ? h("span", { class: "td-class-dot", attrs: { "aria-hidden": "true" } }) : checkButton(entry, ctx),
      titleBtn,
      jumpButton(item, primary, ctx.compact)
    )
  );
  if (expanded) card.append(buildDrawer(entry, ctx, primary));
  return card;
}

export function createCardList(entries, ctx) {
  return h("ul", { class: "td-list", attrs: { role: "list" } }, entries.map((e) => createDueCard(e, ctx)));
}
