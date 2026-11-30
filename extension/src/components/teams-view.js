import { h, icon, extLink } from "../utils/dom.js";
import { courseColorSlot, formatEventTimeRange } from "../utils/format.js";
import { BREAKOUT_ROOMS_URL, formatTeamBookingMessage } from "../utils/breakout-utils.js";

function matchesTeamSearch(group, q) {
  if (!q) return true;
  const hay = [
    group.name,
    group.courseCode,
    group.courseName,
    ...(group.members || []).flatMap((m) => [m.name, m.email])
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function createTeamsView({
  groups = [],
  roomBookings = [],
  enabledCourseIds = null,
  searchQuery = "",
  timeZone = "America/Toronto",
  onCopyText = () => {},
  onDownloadBookingIcs = () => {},
  onDeleteBooking = () => {},
  cancel = null
} = {}) {
  const wrap = h("div", { class: "td-teams-wrap" });
  const q = String(searchQuery || "").trim().toLowerCase();

  const visibleGroups = (Array.isArray(groups) ? groups : []).filter(
    (g) => g && (!g.courseId || !enabledCourseIds || enabledCourseIds.has(String(g.courseId))) && matchesTeamSearch(g, q)
  );

  const heroRow = h(
    "div",
    { class: "td-teams-top" },
    h("p", {
      class: "td-muted td-grades-hint",
      text: "Your Canvas Learning Teams and saved Breakout Room bookings in one place."
    }),
    extLink(
      BREAKOUT_ROOMS_URL,
      { class: "td-btn td-btn--primary td-btn--sm" },
      icon("door", { size: 13 }),
      "Book Breakout Room",
      icon("external", { size: 12 })
    )
  );
  wrap.append(heroRow);

  if (!visibleGroups.length) {
    wrap.append(
      h(
        "div",
        { class: "td-empty" },
        icon("users", { size: 22 }),
        h("p", {
          text: q
            ? `No Learning Teams match “${searchQuery.trim()}”.`
            : "No Canvas Learning Teams found yet for your active courses."
        })
      )
    );
  } else {
    const grid = h("div", { class: "td-teams-list" });
    for (const grp of visibleGroups) {
      const members = Array.isArray(grp.members) ? grp.members : [];
      const namesText = members.map((m) => m.name).filter(Boolean).join(", ");
      const emailsText = members.map((m) => m.email).filter(Boolean).join(", ");

      grid.append(
        h(
          "section",
          { class: "td-team-card" },
          h(
            "div",
            { class: "td-team-head" },
            h(
              "div",
              { class: "td-team-title-wrap" },
              h(
                "span",
                { class: "td-course", dataset: { slot: courseColorSlot(grp.courseId || grp.id) } },
                h("span", { class: "td-course-dot" }),
                grp.courseCode || "Learning Team"
              ),
              h("h2", { class: "td-team-name", text: grp.name }),
              grp.courseName ? h("span", { class: "td-muted td-team-cname", text: grp.courseName }) : null
            ),
            h(
              "div",
              { class: "td-team-badges" },
              h("span", { class: "td-badge td-badge--subtle", text: `${grp.membersCount || members.length} members` }),
              grp.assignmentCount > 0
                ? h("span", {
                    class: "td-badge td-badge--accent",
                    text: `${grp.assignmentCount} group task${grp.assignmentCount === 1 ? "" : "s"}`
                  })
                : null
            )
          ),
          members.length > 0
            ? h(
                "ul",
                { class: "td-member-list", attrs: { role: "list" } },
                members.map((m) =>
                  h(
                    "li",
                    { class: "td-member-chip" },
                    h("span", { class: "td-member-name", text: m.name }),
                    m.email ? h("span", { class: "td-member-email", text: m.email }) : null
                  )
                )
              )
            : h("p", { class: "td-muted td-pad", text: "Member details aren’t published on Canvas for this group." }),
          h(
            "div",
            { class: "td-team-actions" },
            namesText
              ? h(
                  "button",
                  {
                    class: "td-btn td-btn--ghost td-btn--sm",
                    attrs: { type: "button" },
                    on: { click: () => onCopyText(namesText, `Copied ${members.length} teammate names`) }
                  },
                  icon("copy", { size: 13 }),
                  "Copy names"
                )
              : null,
            emailsText
              ? h(
                  "button",
                  {
                    class: "td-btn td-btn--ghost td-btn--sm",
                    attrs: { type: "button" },
                    on: { click: () => onCopyText(emailsText, "Copied teammate emails") }
                  },
                  icon("mail", { size: 13 }),
                  "Copy emails"
                )
              : null,
            extLink(
              grp.groupUrl,
              { class: "td-btn td-btn--sm" },
              "Open in Canvas",
              icon("external", { size: 12 })
            )
          )
        )
      );
    }
    wrap.append(grid);
  }

  // Saved Breakout Room Bookings section
  const bookings = Array.isArray(roomBookings) ? roomBookings : [];
  const bookingsCard = h(
    "section",
    { class: "td-set-card td-bookings-card" },
    h(
      "div",
      { class: "td-bookings-head" },
      h("h2", { class: "td-set-title", text: "Saved Breakout Room Bookings" }),
      extLink(BREAKOUT_ROOMS_URL, { class: "td-link td-alloc-link" }, "Open Breakout Rooms ↗")
    ),
    h("p", {
      class: "td-set-desc",
      text: "Bookings you log from the Breakout Rooms assistant appear here and on your Agenda & Calendar."
    }),
    bookings.length > 0
      ? h(
          "ul",
          { class: "td-booking-list", attrs: { role: "list" } },
          bookings.map((b) => {
            const tr = formatEventTimeRange(b.startAt, b.endAt, timeZone, { compact: false });
            const shareText = formatTeamBookingMessage({
              room: b.room,
              dateKey: b.dateKey,
              startHour: b.startHour,
              durationHours: b.durationHours
            });
            return h(
              "li",
              { class: "td-booking-row" },
              h(
                "div",
                { class: "td-booking-info" },
                h("strong", { text: `Room ${b.room}` }),
                h("span", { class: "td-muted", text: tr.text || b.dateKey }),
                b.note ? h("span", { class: "td-badge td-badge--subtle", text: b.note }) : null
              ),
              h(
                "div",
                { class: "td-booking-btns" },
                h(
                  "button",
                  {
                    class: "td-btn td-btn--ghost td-btn--sm",
                    attrs: { type: "button" },
                    on: { click: () => onCopyText(shareText, "Copied booking details") }
                  },
                  icon("copy", { size: 13 }),
                  "Copy"
                ),
                h(
                  "button",
                  {
                    class: "td-btn td-btn--ghost td-btn--sm",
                    attrs: { type: "button" },
                    on: { click: () => onDownloadBookingIcs(b) }
                  },
                  icon("calendar", { size: 13 }),
                  ".ics"
                ),
                // Tool bookings ("rb-…") are cancelled in the tool itself; older local notes are just removed.
                /^rb-/.test(String(b.id)) && cancel
                  ? cancel.confirmId === b.id
                    ? h("span", { class: "td-booking-confirm" },
                        h("button", { class: "td-btn td-btn--sm td-btn--danger", attrs: { type: "button" }, text: "Yes, cancel", on: { click: () => cancel.confirm(b) } }),
                        h("button", { class: "td-btn td-btn--ghost td-btn--sm", attrs: { type: "button" }, text: "Keep", on: { click: () => cancel.ask(null) } }))
                    : h("button", {
                        class: "td-btn td-btn--ghost td-btn--sm td-text-danger",
                        attrs: { type: "button", "aria-label": `Cancel room ${b.room}` },
                        text: "Cancel",
                        on: { click: () => cancel.ask(b.id) }
                      })
                  : h(
                      "button",
                      {
                        class: "td-btn td-btn--ghost td-btn--sm td-text-danger",
                        attrs: { type: "button", "aria-label": `Remove Room ${b.room}` },
                        on: { click: () => onDeleteBooking(b.id) }
                      },
                      icon("x", { size: 13 })
                    )
              )
            );
          })
        )
      : h("p", {
          class: "td-muted td-pad",
          text: "No bookings yet. Book in Breakout Rooms and they show up here."
        })
  );
  wrap.append(bookingsCard);

  return wrap;
}
