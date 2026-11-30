import { h, icon, extLink } from "../utils/dom.js";
import { filterEntries } from "../utils/format.js";
import { getDateKeyInTimeZone } from "../services/date-utils.js";

const SOON = ["overdue", "today", "tomorrow", "this_week"];
const MIN_GAP_MIN = 45;

function clock(iso, timeZone) {
  // "9:40" — the day's rows make AM/PM obvious and the column stays narrow.
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true })
    .formatToParts(new Date(iso))
    .filter((p) => p.type === "hour" || p.type === "minute" || p.type === "literal")
    .map((p) => p.value)
    .join("")
    .trim();
}

function minutesLabel(min) {
  const hh = Math.floor(min / 60);
  const mm = min % 60;
  return (hh ? `${hh}h` : "") + (mm ? `${hh ? " " : ""}${mm}m` : "");
}

/**
 * Today's classes and room bookings in time order, with free gaps (≥45 min) between them.
 * Rows: { kind: "class"|"room"|"gap", entry?, start, end, state: "past"|"now"|"next" }
 */
export function buildTodaySchedule(model, now = new Date(), timeZone) {
  const today = getDateKeyInTimeZone(now, timeZone);
  const all = [...model.sections.flatMap((s) => s.entries), ...model.past, ...model.completed];
  const items = all
    .filter((e) => (e.isClassSession || e.item.isRoomBooking) && e.item.dueAt && getDateKeyInTimeZone(e.item.dueAt, timeZone) === today)
    .map((e) => {
      const start = Date.parse(e.item.dueAt);
      const end = Date.parse(e.item.endAt || "") || start + 60 * 60000;
      return { kind: e.item.isRoomBooking ? "room" : "class", entry: e, start, end };
    })
    .sort((a, b) => a.start - b.start);
  const t = now.getTime();
  const rows = [];
  items.forEach((it, i) => {
    const prev = items[i - 1];
    if (prev && it.start - prev.end >= MIN_GAP_MIN * 60000) {
      rows.push({ kind: "gap", start: prev.end, end: it.start, state: prev.end <= t && t < it.start ? "now" : t >= it.start ? "past" : "next" });
    }
    rows.push({ ...it, state: it.end <= t ? "past" : it.start <= t ? "now" : "next" });
  });
  return rows;
}

function scheduleRow(row, timeZone) {
  const time = `${clock(new Date(row.start).toISOString(), timeZone)}–${clock(new Date(row.end).toISOString(), timeZone)}`;
  if (row.kind === "gap") {
    return h("li", { class: ["td-today-row", "is-gap", `is-${row.state}`] },
      h("span", { class: "td-today-t", text: time }),
      h("span", { class: "td-today-c", text: `Free · ${minutesLabel(Math.round((row.end - row.start) / 60000))}` }),
      h("span", { class: "td-today-room" }));
  }
  const item = row.entry.item;
  const session = /session\s*(\d+)/i.exec(item.title || "");
  const label = row.kind === "room"
    ? "Breakout room"
    : `${String(item.courseCode || "").split(/\s+/).slice(0, 2).join(" ")}${session ? ` · Session ${session[1]}` : ""}`;
  const url = item.courseContentUrl || item.assignmentUrl;
  return h("li", { class: ["td-today-row", `is-${row.state}`] },
    h("span", { class: "td-today-t", text: time }),
    h("span", { class: "td-today-c" }, url ? extLink(url, { class: "td-today-link", attrs: { title: item.title } }, label) : label),
    h("span", { class: "td-today-room", text: item.isRoomBooking ? String(item.locationName || "").replace(/^Room\s+/i, "") : item.locationName || "" }));
}

function dueWhen(entry, now, timeZone) {
  const iso = entry.item.dueAt;
  if (entry.cls.bucket === "overdue") {
    const days = Math.max(1, Math.round((now.getTime() - Date.parse(iso)) / 86400000));
    return { text: `${days}d ago`, danger: true };
  }
  const day = entry.cls.bucket === "today"
    ? "Today"
    : entry.cls.bucket === "tomorrow"
      ? "Tmrw"
      : new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(new Date(iso));
  return { text: `${day} ${clock(iso, timeZone)}`, danger: false };
}

function dueRow(entry, ctx) {
  const item = entry.item;
  const when = dueWhen(entry, ctx.now, ctx.timeZone);
  const tag = item.missing && !entry.completed ? "Missing" : entry.eventKind === "exam" ? "Exam" : null;
  const meta = [String(item.courseCode || "").split(/\s+/).slice(0, 2).join(" "), item.isGroupTask ? "group" : null, item.pointsPossible ? `${item.pointsPossible} pts` : null]
    .filter(Boolean)
    .join(" · ");
  return h("li", { class: "td-due-row" },
    h("button", {
      class: "td-due-ck",
      attrs: { type: "button", "aria-label": `Mark ${item.title} done` },
      dataset: { focusKey: `due:${item.id}` },
      on: { click: () => ctx.onToggle(item.id, true) }
    }),
    h("span", { class: "td-due-tt" },
      h("b", {}, tag ? h("span", { class: ["td-due-tag", tag === "Missing" && "is-danger"], text: tag }) : null,
        item.assignmentUrl ? extLink(item.assignmentUrl, { class: "td-due-link" }, item.title) : item.title),
      h("span", { class: "td-due-meta", text: meta })),
    h("span", { class: ["td-due-when", when.danger && "is-danger"], text: when.text }));
}

/** Popup "Today" tab: today's schedule first, then what's due in the next 7 days. */
export function createPopupToday(model, ctx, { onOpenFull, roomBooking = null } = {}) {
  const schedule = buildTodaySchedule(model, ctx.now, ctx.timeZone);
  const classes = schedule.filter((r) => r.kind === "class").length;
  const due = SOON.flatMap((k) => filterEntries((model.sections.find((s) => s.key === k) || { entries: [] }).entries, "tasks"));
  const shown = due.slice(0, 5);

  const todaySec = h("section", { class: "td-today", attrs: { "aria-label": "Today" } },
    h("p", { class: "td-today-h" }, h("b", { text: "Today" }), ` ${classes ? `${classes} class${classes === 1 ? "" : "es"}` : "no classes"}`,
      roomBooking ? h("span", { class: "td-today-r", text: roomBooking }) : null),
    schedule.length ? h("ol", { class: "td-today-tl" }, schedule.map((r) => scheduleRow(r, ctx.timeZone))) : null);

  const dueSec = h("section", { class: "td-today", attrs: { "aria-label": "Due" } },
    h("p", { class: "td-today-h" }, h("b", { text: "Due" }), " next 7 days", h("span", { class: "td-today-r", text: String(due.length) })),
    shown.length
      ? h("ul", { class: "td-due" }, shown.map((e) => dueRow(e, ctx)))
      : h("p", { class: "td-muted td-today-empty" }, icon("check", { size: 14 }), " Nothing due this week."),
    due.length > shown.length || model.sections.some((s) => s.key === "later" && s.entries.length)
      ? h("button", { class: "td-pop-more", attrs: { type: "button" }, dataset: { focusKey: "more" }, on: { click: () => onOpenFull("#dues") } },
          h("span", { text: due.length > shown.length ? `${due.length - shown.length} more · all in Full view` : "Everything in Full view" }),
          icon("chevronRight", { size: 14 }))
      : null);

  return h("div", { class: "td-pop-today" }, todaySec, dueSec);
}
