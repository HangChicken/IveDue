import { h, icon } from "../utils/dom.js";
import {
  buildMonthGrid,
  courseColorSlot,
  formatDayHeading,
  formatMonthTitle,
  formatTime,
  groupEntriesByDateKey,
  weekdayLabels
} from "../utils/format.js";
import { createCardList } from "./timeline-card.js";

const MAX_CHIPS = 3;

/**
 * Month calendar bucketed by the display time zone (dateKey from M1 date-utils).
 * @param ctx { model, cal: {year, month, selectedKey}, todayKey, cardCtx, onNavigate(delta|"today"), onSelectDay(key) }
 */
export function createCalendarView(ctx) {
  const { model, cal, todayKey, cardCtx } = ctx;
  const byDay = groupEntriesByDateKey(model.entries);
  const weeks = buildMonthGrid(cal.year, cal.month);

  const head = h(
    "div",
    { class: "td-cal-head" },
    h("h2", { class: "td-cal-title", text: formatMonthTitle(cal.year, cal.month) }),
    h("span", { class: "td-muted td-cal-tz", text: cardCtx.timeZoneLabel }),
    h(
      "div",
      { class: "td-cal-nav" },
      typeof ctx.onExportIcs === "function"
        ? h(
            "button",
            {
              class: "td-btn td-btn--ghost td-btn--sm",
              attrs: { type: "button", title: "Export open deadlines & exams as .ics" },
              dataset: { focusKey: "cal:ics" },
              on: { click: () => ctx.onExportIcs() }
            },
            icon("download", { size: 13 }),
            "Export .ics"
          )
        : null,
      h("button", { class: "td-icon-btn", attrs: { type: "button", "aria-label": "Previous month" }, dataset: { focusKey: "cal:prev" }, on: { click: () => ctx.onNavigate(-1) } }, icon("chevronLeft")),
      h("button", { class: "td-btn td-btn--sm", attrs: { type: "button" }, dataset: { focusKey: "cal:today" }, text: "Today", on: { click: () => ctx.onNavigate("today") } }),
      h("button", { class: "td-icon-btn", attrs: { type: "button", "aria-label": "Next month" }, dataset: { focusKey: "cal:next" }, on: { click: () => ctx.onNavigate(1) } }, icon("chevronRight"))
    )
  );

  const grid = h(
    "div",
    { class: "td-cal-grid", attrs: { role: "grid", "aria-label": formatMonthTitle(cal.year, cal.month) } },
    h("div", { class: "td-cal-row td-cal-weekdays", attrs: { role: "row" } }, weekdayLabels().map((d) => h("div", { class: "td-cal-wd", attrs: { role: "columnheader" }, text: d }))),
    weeks.map((week) =>
      h(
        "div",
        { class: "td-cal-row", attrs: { role: "row" } },
        week.map((cell) => {
          const entries = byDay.get(cell.dateKey) || [];
          const open = entries.filter((e) => !e.completed);
          const hasOverdue = open.some((e) => e.cls.bucket === "overdue" && !e.isPast);
          const label = `${formatDayHeading(cell.dateKey)}${entries.length ? `, ${entries.length} item${entries.length === 1 ? "" : "s"}` : ""}`;
          return h(
            "button",
            {
              class: [
                "td-cal-cell",
                !cell.inMonth && "is-outside",
                cell.dateKey === todayKey && "is-today",
                cell.dateKey === cal.selectedKey && "is-selected",
                hasOverdue && "has-overdue"
              ],
              attrs: { type: "button", role: "gridcell", "aria-label": label, "aria-pressed": cell.dateKey === cal.selectedKey ? "true" : "false" },
              dataset: { focusKey: `day:${cell.dateKey}` },
              on: { click: () => ctx.onSelectDay(cell.dateKey) }
            },
            h("span", { class: "td-cal-day", text: String(cell.day) }),
            h(
              "span",
              { class: "td-cal-chips" },
              entries.slice(0, MAX_CHIPS).map((e) =>
                h(
                  "span",
                  {
                    class: [
                      "td-chip",
                      (e.completed || e.isPast) && "is-done",
                      !e.completed && !e.isPast && e.cls.bucket === "overdue" && "is-overdue",
                      !e.completed && !e.isPast && e.eventKind === "exam" && "is-exam"
                    ],
                    dataset: { slot: courseColorSlot(e.item.courseId) }
                  },
                  h("span", { class: "td-chip-dot" }),
                  h("span", { class: "td-chip-time", text: formatTime(e.item.dueAt, cardCtx.timeZone) }),
                  h("span", { class: "td-chip-title", text: e.item.title })
                )
              ),
              entries.length > MAX_CHIPS ? h("span", { class: "td-chip-more", text: `+${entries.length - MAX_CHIPS} more` }) : null
            )
          );
        })
      )
    )
  );

  const dayEntries = byDay.get(cal.selectedKey) || [];
  const dayPanel = h(
    "section",
    { class: "td-cal-daypanel", attrs: { "aria-live": "polite" } },
    h("h3", { class: "td-section-title" }, h("span", { text: formatDayHeading(cal.selectedKey, { withYear: true }) }), h("span", { class: "td-count", text: String(dayEntries.length) })),
    dayEntries.length ? createCardList(dayEntries, cardCtx) : h("p", { class: "td-muted td-pad", text: "Nothing due this day." })
  );

  return h("div", { class: "td-calendar" }, head, grid, dayPanel);
}
