import { h, icon, extLink } from "../utils/dom.js";
import { STORAGE_KEYS } from "../utils/store.js";
import { courseColorSlot, formatDueDateTime, getEnabledCourseIdSet, resolveDisplayTimeZone } from "../utils/format.js";

function card(title, desc, ...body) {
  return h("section", { class: "td-set-card" }, h("h2", { class: "td-set-title", text: title }), desc ? h("p", { class: "td-set-desc", text: desc }) : null, ...body);
}

function segmented(name, options, current, onChange) {
  return h(
    "div",
    { class: "td-seg", attrs: { role: "radiogroup", "aria-label": name } },
    options.map((o) =>
      h(
        "button",
        {
          class: ["td-seg-btn", o.value === current && "is-active"],
          attrs: { type: "button", role: "radio", "aria-checked": o.value === current ? "true" : "false" },
          dataset: { focusKey: `seg:${name}:${o.value}` },
          on: { click: () => o.value !== current && onChange(o.value) }
        },
        o.icon ? icon(o.icon, { size: 14 }) : null,
        o.label
      )
    )
  );
}

/**
 * @param ctx { state, ui: { confirmWipe:boolean, busy:string|null }, onPrefs(prefs), onClearCache(includeOverrides), onConfirmWipe(bool) }
 */
export function createSettingsView(ctx = {}) {
  const { state = {}, ui = {} } = ctx;
  const courses = state[STORAGE_KEYS.CATALOG_COURSES] || [];
  const prefIds = state[STORAGE_KEYS.ENABLED_COURSE_IDS];
  const enabled = getEnabledCourseIdSet(courses, prefIds) || new Set();
  const tzPref = state[STORAGE_KEYS.DISPLAY_TIME_ZONE] || "America/Toronto";
  const themePref = state[STORAGE_KEYS.THEME] || "auto";
  const badgePref = state[STORAGE_KEYS.BADGE_MODE] || "soon";
  const systemTz = resolveDisplayTimeZone("system");

  const toggleCourse = (id, on) => {
    const next = new Set(enabled);
    if (on) next.add(id);
    else next.delete(id);
    ctx.onPrefs({ enabledCourseIds: courses.map((c) => String(c.id)).filter((cid) => next.has(cid)) });
  };

  const sorted = [...courses].sort((a, b) => Number(b.defaultEnabled) - Number(a.defaultEnabled) || String(a.courseCode || a.name).localeCompare(String(b.courseCode || b.name)));

  const courseRows = sorted.length
    ? h(
        "ul",
        { class: "td-course-list", attrs: { role: "list" } },
        sorted.map((c) => {
          const id = String(c.id);
          const on = enabled.has(id) && !c.accessRestricted;
          const inputId = `course-${id}`;
          return h(
            "li",
            { class: ["td-course-row", c.accessRestricted && "is-restricted"] },
            h(
              "label",
              { class: "td-course-label", attrs: { for: inputId } },
              h("span", { class: "td-course", dataset: { slot: courseColorSlot(id) } }, h("span", { class: "td-course-dot" }), (c.courseCode || "").trim() || "Course"),
              h("span", { class: "td-course-name", text: c.name || "" }),
              h("span", { class: "td-course-term", text: c.accessRestricted ? "Not open yet" : c.termName || "" })
            ),
            h("input", {
              class: "td-switch",
              type: "checkbox",
              id: inputId,
              checked: on,
              disabled: Boolean(c.accessRestricted) || ui.busy === "prefs",
              attrs: { role: "switch", "aria-checked": on ? "true" : "false", title: c.accessRestricted ? "Canvas hasn’t opened this course yet" : "" },
              dataset: { focusKey: `course:${id}` },
              on: { change: (ev) => toggleCourse(id, ev.target.checked) }
            })
          );
        })
      )
    : h("p", { class: "td-muted", text: "Courses appear here after the first successful sync." });

  const courseCard = card(
    "Courses",
    "Only switched-on courses are synced. Current-term courses are on by default; career, community and next-term shells are off.",
    courseRows,
    h(
      "div",
      { class: "td-set-actions" },
      h("button", {
        class: "td-btn td-btn--ghost td-btn--sm",
        attrs: { type: "button", disabled: prefIds === null || ui.busy === "prefs" ? true : null },
        text: "Reset to defaults",
        on: { click: () => ctx.onPrefs({ enabledCourseIds: null }) }
      }),
      ui.busy === "prefs" ? h("span", { class: "td-muted td-inline-status" }, icon("refresh", { size: 13, className: "td-spin" }), "Re-syncing…") : null
    )
  );

  const tzCard = card(
    "Time zone",
    "Due dates, “Today” and the calendar are bucketed in this zone. Keep Toronto while travelling so 11:59 PM deadlines don’t shift to the next day.",
    segmented("Time zone", [
      { value: "America/Toronto", label: "America/Toronto" },
      { value: "system", label: `Follow system (${systemTz})` }
    ], tzPref === "system" ? "system" : "America/Toronto", (v) => ctx.onPrefs({ displayTimeZone: v }))
  );

  const badgeCard = card(
    "Toolbar badge",
    "Choose what count shows on the Chrome toolbar icon. Routine class sessions are never counted.",
    segmented("Toolbar badge", [
      { value: "soon", label: "Due soon (7d)" },
      { value: "urgent", label: "Urgent only (48h)" },
      { value: "off", label: "Off" }
    ], ["soon", "urgent", "off"].includes(badgePref) ? badgePref : "soon", (v) => ctx.onPrefs({ badgeMode: v }))
  );

  const themeCard = card(
    "Appearance",
    null,
    segmented("Theme", [
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
      { value: "auto", label: "Auto" }
    ], themePref, (v) => ctx.onPrefs({ theme: v }))
  );

  const lastSync = state[STORAGE_KEYS.TERM_LAST_SYNC];
  const overrideCount = Object.keys(state[STORAGE_KEYS.MANUAL_OVERRIDES] || {}).length;
  const dataCard = card(
    "Data",
    "Everything is stored only in this browser (chrome.storage.local). Nothing is sent anywhere except read-only requests to learn.ivey.ca.",
    h("dl", { class: "td-kv" },
      h("dt", { text: "Last sync" }), h("dd", { text: lastSync ? formatDueDateTime(lastSync, resolveDisplayTimeZone(tzPref)) : "Never" }),
      h("dt", { text: "Signed in as" }), h("dd", { text: state[STORAGE_KEYS.USER]?.name || "—" }),
      h("dt", { text: "Manual check-offs" }), h("dd", { text: String(overrideCount) })
    ),
    h(
      "div",
      { class: "td-set-actions" },
      typeof ctx.onExportIcs === "function"
        ? h(
            "button",
            {
              class: "td-btn td-btn--sm",
              attrs: { type: "button", title: "Download upcoming deadlines and exams as an .ics calendar file" },
              dataset: { focusKey: "export:ics" },
              on: { click: () => ctx.onExportIcs() }
            },
            icon("download", { size: 13 }),
            "Export .ics calendar"
          )
        : null,
      h("button", {
        class: "td-btn td-btn--sm",
        attrs: { type: "button", disabled: ui.busy === "clear" ? true : null },
        text: "Clear cached Canvas data",
        dataset: { focusKey: "clear:cache" },
        on: { click: () => ctx.onClearCache(false) }
      }),
      ui.confirmWipe
        ? h(
            "span",
            { class: "td-confirm" },
            h("span", { class: "td-muted", text: `Also forget ${overrideCount} check-off${overrideCount === 1 ? "" : "s"}?` }),
            h("button", { class: "td-btn td-btn--danger td-btn--sm", attrs: { type: "button" }, dataset: { focusKey: "clear:confirm" }, text: "Yes, clear everything", on: { click: () => ctx.onClearCache(true) } }),
            h("button", { class: "td-btn td-btn--ghost td-btn--sm", attrs: { type: "button" }, text: "Cancel", on: { click: () => ctx.onConfirmWipe(false) } })
          )
        : h("button", {
            class: "td-btn td-btn--ghost td-btn--sm td-text-danger",
            attrs: { type: "button" },
            dataset: { focusKey: "clear:all" },
            text: "Clear everything incl. check-offs…",
            on: { click: () => ctx.onConfirmWipe(true) }
          })
    )
  );

  const faqItems = [
    [
      "Why does Canvas still say “Missing” after my teammate submitted our group report?",
      "When an instructor creates a regular Canvas assignment without linking Canvas Group Sets, only the uploader’s account turns green. Check it off once in IveDue — your local override never bounces back on sync."
    ],
    [
      "Does IveDue ever see my Western/Ivey password or Duo 2FA?",
      "Never. IveDue runs 100% locally in Chrome and reuses your existing signed-in learn.ivey.ca session to make read-only GET requests. Nothing leaves your browser."
    ],
    [
      "How are course grades calculated when finals aren’t graded yet?",
      "Grades use Smart Ungraded standing: pending assessments are excluded from the active denominator until graded (unless you type a local What-If score to test scenarios)."
    ],
    [
      "What happens to 11:59 PM deadlines when I travel across time zones?",
      "Keep Time zone set to America/Toronto while travelling so 11:59 PM Eastern deadlines stay anchored to the exact Toronto calendar day."
    ],
    [
      "Which browsers are supported, and why not Incognito?",
      "Works in Google Chrome, Arc, Brave, and Edge. Incognito windows use an isolated cookie jar without your Canvas sign-in, so they aren’t supported."
    ]
  ];

  const faqCard = card(
    "Common questions",
    "Quick answers on how IveDue handles Canvas quirks and privacy.",
    h(
      "div",
      { class: "td-faq-list" },
      faqItems.map(([q, a]) =>
        h(
          "details",
          { class: "td-faq-item" },
          h("summary", { class: "td-faq-q" }, h("span", { text: q }), icon("chevronDown", { size: 14, className: "td-faq-chev" })),
          h("p", { class: "td-faq-a", text: a })
        )
      )
    )
  );

  const aboutCard = card(
    "About & Open-Source Credits",
    null,
    h("p", { class: "td-set-desc", text: "IveDue is an independent student tool. It is not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure." }),
    h("p", { class: "td-set-desc", text: "Read-only: it never submits, edits or marks anything in Canvas. Check-offs and What-If scores live only in this browser." }),
    h(
      "p",
      { class: "td-set-desc td-credits" },
      "HTML sanitization powered by ",
      extLink("https://github.com/cure53/DOMPurify", {}, "DOMPurify (@cure53)"),
      " under Apache-2.0 / MPL-2.0."
    )
  );

  return h("div", { class: "td-settings" }, courseCard, badgeCard, tzCard, themeCard, dataCard, faqCard, aboutCard);
}
