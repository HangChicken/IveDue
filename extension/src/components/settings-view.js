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
  const courseOverrides = state[STORAGE_KEYS.COURSE_OVERRIDES] || {};
  const enabled = getEnabledCourseIdSet(courses, prefIds, courseOverrides) || new Set();
  const tzPref = state[STORAGE_KEYS.DISPLAY_TIME_ZONE] || "America/Toronto";
  const themePref = state[STORAGE_KEYS.THEME] || "auto";
  const badgePref = state[STORAGE_KEYS.BADGE_MODE] || "soon";
  const hideGrades = Boolean(state[STORAGE_KEYS.HIDE_GRADES]);
  const canvasDarkPref = state[STORAGE_KEYS.CANVAS_DARK_MODE] || "auto";
  const breakoutHelperPref = state[STORAGE_KEYS.CANVAS_BREAKOUT_HELPER] !== false;
  const sidebarDeclutterPref = state[STORAGE_KEYS.CANVAS_SIDEBAR_DECLUTTER] !== false;
  const systemTz = resolveDisplayTimeZone("system");
  const hasCustomCourses = prefIds !== null || Object.keys(courseOverrides).length > 0;

  const toggleCourse = (id, on) => {
    ctx.onPrefs({ courseToggle: { courseId: id, enabled: Boolean(on) } });
  };

  const renderCourseRow = (c) => {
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
  };

  const sortCourses = (arr) =>
    [...arr].sort((a, b) => String(a.courseCode || a.name).localeCompare(String(b.courseCode || b.name)));

  const currentCourses = sortCourses(courses.filter((c) => c.defaultEnabled && !c.isShell));
  const otherCourses = sortCourses(courses.filter((c) => !c.defaultEnabled && !c.isShell));
  const shellCourses = sortCourses(courses.filter((c) => c.isShell));

  const courseGroups = [
    currentCourses.length ? { label: "Current term", items: currentCourses } : null,
    otherCourses.length ? { label: "Upcoming & other terms", items: otherCourses } : null,
    shellCourses.length ? { label: "Non-academic hubs", items: shellCourses } : null
  ].filter(Boolean);

  const courseRows = courseGroups.length
    ? h(
        "div",
        { class: "td-course-groups" },
        courseGroups.map((grp) =>
          h(
            "div",
            { class: "td-course-group" },
            courseGroups.length > 1 ? h("div", { class: "td-course-group-head", text: grp.label }) : null,
            h("ul", { class: "td-course-list", attrs: { role: "list" } }, grp.items.map(renderCourseRow))
          )
        )
      )
    : h("p", { class: "td-muted", text: "Courses appear here after the first successful sync." });

  const courseCard = card(
    "Courses",
    "Switches automatically when a new term starts. Toggle any course to override.",
    courseRows,
    h(
      "div",
      { class: "td-set-actions" },
      h("button", {
        class: "td-btn td-btn--ghost td-btn--sm",
        attrs: { type: "button", disabled: !hasCustomCourses || ui.busy === "prefs" ? true : null },
        text: "Reset to defaults",
        on: { click: () => ctx.onPrefs({ enabledCourseIds: null, courseOverrides: {} }) }
      }),
      ui.busy === "prefs" ? h("span", { class: "td-muted td-inline-status" }, icon("refresh", { size: 13, className: "td-spin" }), "Syncing…") : null
    )
  );

  const tzCard = card(
    "Time zone",
    "Used to group Today, Tomorrow, and the calendar. Keep Toronto time while travelling, or switch to your local clock anytime.",
    segmented("Time zone", [
      { value: "America/Toronto", label: "Toronto time (default)" },
      { value: "system", label: `Follow system (${systemTz})` }
    ], tzPref === "system" ? "system" : "America/Toronto", (v) => ctx.onPrefs({ displayTimeZone: v }))
  );

  const badgeCard = card(
    "Toolbar badge",
    "Choose what count shows on the Chrome toolbar icon. Routine classes are never counted.",
    segmented("Toolbar badge", [
      { value: "soon", label: "Next 7 days" },
      { value: "urgent", label: "Today & tomorrow" },
      { value: "off", label: "Off" }
    ], ["soon", "urgent", "off"].includes(badgePref) ? badgePref : "soon", (v) => ctx.onPrefs({ badgeMode: v }))
  );

  const themeCard = card(
    "Appearance & Privacy",
    null,
    h(
      "div",
      { class: "td-set-stack" },
      segmented("Theme", [
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
        { value: "auto", label: "Auto" }
      ], themePref, (v) => ctx.onPrefs({ theme: v })),
      h(
        "label",
        { class: "td-switch-row" },
        h(
          "span",
          { class: "td-switch-row-text" },
          h("strong", { text: "Hide grades" }),
          h("span", { class: "td-muted", text: "Mask percentages and scores across Grades, Updates, and the popup." })
        ),
        h("input", {
          class: "td-switch",
          type: "checkbox",
          checked: hideGrades,
          attrs: { role: "switch", "aria-checked": hideGrades ? "true" : "false" },
          dataset: { focusKey: "settings:hide-grades" },
          on: { change: (ev) => ctx.onPrefs({ hideGrades: ev.target.checked }) }
        })
      )
    )
  );

  const canvasCard = card(
    "learn.ivey.ca Page Enhancements",
    "Optional overlays on Canvas pages. Each toggle works independently and never auto-submits quizzes or bookings.",
    h(
      "div",
      { class: "td-set-stack" },
      h(
        "div",
        { class: "td-switch-row" },
        h(
          "span",
          { class: "td-switch-row-text" },
          h("strong", { text: "Canvas dark mode" }),
          h("span", { class: "td-muted", text: "Matte charcoal + emerald palette across learn.ivey.ca (safe on quiz editors)." })
        ),
        segmented("Canvas dark mode", [
          { value: "off", label: "Off" },
          { value: "auto", label: "Auto" },
          { value: "on", label: "Dark" }
        ], ["off", "auto", "on"].includes(canvasDarkPref) ? canvasDarkPref : "auto", (v) => ctx.onPrefs({ canvasDarkMode: v }))
      ),
      h(
        "label",
        { class: "td-switch-row" },
        h(
          "span",
          { class: "td-switch-row-text" },
          h("strong", { text: "Breakout Rooms assistant" }),
          h("span", { class: "td-muted", text: "Show your daily class gaps (2h free blocks), favorite rooms, and quick team copy above Breakout Rooms." })
        ),
        h("input", {
          class: "td-switch",
          type: "checkbox",
          checked: breakoutHelperPref,
          attrs: { role: "switch", "aria-checked": breakoutHelperPref ? "true" : "false" },
          dataset: { focusKey: "settings:canvas-breakout" },
          on: { change: (ev) => ctx.onPrefs({ canvasBreakoutHelper: ev.target.checked }) }
        })
      ),
      h(
        "label",
        { class: "td-switch-row" },
        h(
          "span",
          { class: "td-switch-row-text" },
          h("strong", { text: "Canvas sidebar labels & declutter" }),
          h("span", { class: "td-muted", text: "Show short readable labels under left-rail icons and fold secondary tools under More." })
        ),
        h("input", {
          class: "td-switch",
          type: "checkbox",
          checked: sidebarDeclutterPref,
          attrs: { role: "switch", "aria-checked": sidebarDeclutterPref ? "true" : "false" },
          dataset: { focusKey: "settings:canvas-sidebar" },
          on: { change: (ev) => ctx.onPrefs({ canvasSidebarDeclutter: ev.target.checked }) }
        })
      )
    )
  );

  const lastSync = state[STORAGE_KEYS.TERM_LAST_SYNC];
  const overrideCount = Object.keys(state[STORAGE_KEYS.MANUAL_OVERRIDES] || {}).length;
  const dataCard = card(
    "Data",
    "Everything stays in this browser. IveDue only makes read-only requests to learn.ivey.ca.",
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
              attrs: { type: "button", title: "Download upcoming deadlines and exams as an .ics file" },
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
            text: "Clear check-offs too…",
            on: { click: () => ctx.onConfirmWipe(true) }
          }),
      ui.confirmSignOut
        ? h(
            "span",
            { class: "td-confirm" },
            h("span", { class: "td-muted", text: "Wipe all cached courses, grades, and check-offs?" }),
            h("button", { class: "td-btn td-btn--danger td-btn--sm", attrs: { type: "button" }, dataset: { focusKey: "signout:confirm" }, text: "Yes, sign out", on: { click: () => ctx.onSignOut?.() } }),
            h("button", { class: "td-btn td-btn--ghost td-btn--sm", attrs: { type: "button" }, text: "Cancel", on: { click: () => ctx.onConfirmSignOut?.(false) } })
          )
        : h("button", {
            class: "td-btn td-btn--ghost td-btn--sm",
            attrs: { type: "button" },
            dataset: { focusKey: "signout:start" },
            text: "Sign out of IveDue",
            on: { click: () => ctx.onConfirmSignOut?.(true) }
          })
    )
  );

  const faqItems = [
    [
      "Why does Canvas still say “Missing” after my teammate submitted our group report?",
      "When an instructor creates a regular Canvas assignment without linking Canvas Group Sets, only the uploader’s account turns green. Check it off once in IveDue — your local check-off never bounces back on sync."
    ],
    [
      "Why does IveDue sometimes ask me to sign in to learn.ivey.ca?",
      "Canvas signs out idle browser sessions automatically. Whenever you open or refresh any learn.ivey.ca tab in Chrome, IveDue detects your fresh session and refreshes in the background."
    ],
    [
      "What happens when Winter term starts?",
      "IveDue switches terms automatically: upcoming courses appear within 14 days of their start date while Fall finals finish, then past-term courses turn off once the new term begins."
    ],
    [
      "Does IveDue ever see my Western/Ivey password or Duo 2FA?",
      "Never. IveDue runs locally in Chrome and reuses your existing signed-in learn.ivey.ca session for read-only requests. Nothing leaves your browser."
    ],
    [
      "How are course grades calculated when finals aren’t graded yet?",
      "Current grade counts graded work only, so ungraded finals never drag down your average unless you type a What-If score."
    ],
    [
      "Which browsers are supported, and why not Incognito?",
      "Works in Google Chrome, Arc, Brave, and Edge. Incognito windows use an isolated cookie jar without your Canvas sign-in, so they aren’t supported."
    ]
  ];

  const faqCard = card(
    "Common questions",
    "Quick answers on Canvas quirks, term switching, and privacy.",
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

  const version =
    (typeof chrome !== "undefined" && chrome?.runtime?.getManifest?.()?.version) || "1.3.0";

  const aboutCard = card(
    `About IveDue v${version}`,
    null,
    h("p", { class: "td-set-desc", text: "IveDue is an independent student tool. It is not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure." }),
    h("p", { class: "td-set-desc", text: "Read-only: it never submits, edits or marks anything in Canvas. Check-offs and What-If scores live only in this browser." }),
    h(
      "div",
      { class: "td-about-links" },
      extLink("https://ivedue.hangchicken.com", { class: "td-btn td-btn--sm" }, "Website", icon("external", { size: 13 })),
      extLink("https://ivedue.hangchicken.com/privacy", { class: "td-btn td-btn--ghost td-btn--sm" }, "Privacy policy", icon("external", { size: 13 })),
      extLink("https://github.com/HangChicken/IveDue", { class: "td-btn td-btn--ghost td-btn--sm" }, "GitHub", icon("external", { size: 13 })),
      extLink("https://github.com/HangChicken/IveDue/issues", { class: "td-btn td-btn--ghost td-btn--sm" }, "Report a problem", icon("external", { size: 13 }))
    ),
    h(
      "p",
      { class: "td-set-desc td-credits" },
      "HTML sanitization powered by ",
      extLink("https://github.com/cure53/DOMPurify", {}, "DOMPurify (@cure53)"),
      " (Apache-2.0 / MPL-2.0); local ZIP bundling powered by ",
      extLink("https://github.com/101arrowz/fflate", {}, "fflate (@101arrowz)"),
      " (MIT)."
    )
  );

  return h("div", { class: "td-settings" }, courseCard, canvasCard, badgeCard, tzCard, themeCard, dataCard, faqCard, aboutCard);
}
