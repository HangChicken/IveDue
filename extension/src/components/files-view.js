import { h, icon, extLink } from "../utils/dom.js";
import { courseColorSlot, formatShortDate } from "../utils/format.js";
import { formatFileSize } from "../utils/zip-packager.js";

function matchesExtFilter(file, extFilter) {
  if (!extFilter || extFilter === "all") return true;
  const ext = String(file.extension || "").toLowerCase();
  if (extFilter === "pdf") return ext === "pdf";
  if (extFilter === "slides") return ["ppt", "pptx", "key", "odp"].includes(ext);
  if (extFilter === "sheet") return ["xls", "xlsx", "xlsm", "csv", "ods"].includes(ext);
  if (extFilter === "doc") return ["doc", "docx", "rtf", "txt", "md"].includes(ext);
  return true;
}

function matchesFileSearch(file, q) {
  if (!q) return true;
  const hay = [
    file.displayName,
    file.filename,
    file.courseCode,
    file.courseName,
    file.folderPath,
    file.moduleName,
    file.sessionNumber != null ? `session ${file.sessionNumber}` : ""
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function createFilesView({
  files = [],
  courses = [],
  enabledCourseIds = null,
  selectedFileIds = new Set(),
  courseFilter = "all",
  extFilter = "all",
  searchQuery = "",
  zipState = { busy: false, completed: 0, total: 0, skipped: [] },
  timeZone = "America/Toronto",
  onCourseFilter = () => {},
  onExtFilter = () => {},
  onToggleFile = () => {},
  onSelectMany = () => {},
  onClearSelected = () => {},
  onDownloadZip = () => {}
} = {}) {
  const wrap = h("div", { class: "td-files-wrap" });
  const q = String(searchQuery || "").trim().toLowerCase();

  const allowedFiles = (Array.isArray(files) ? files : []).filter(
    (f) => f && (!enabledCourseIds || !f.courseId || enabledCourseIds.has(String(f.courseId)))
  );

  // Build course filter list sorted by code
  const courseMap = new Map();
  for (const c of Array.isArray(courses) ? courses : []) {
    if (c && (!enabledCourseIds || enabledCourseIds.has(String(c.id)))) {
      courseMap.set(String(c.id), c.courseCode || c.name || `Course ${c.id}`);
    }
  }
  const fileCountByCourse = new Map();
  for (const f of allowedFiles) {
    const cid = String(f.courseId || "");
    fileCountByCourse.set(cid, (fileCountByCourse.get(cid) || 0) + 1);
    if (!courseMap.has(cid)) courseMap.set(cid, f.courseCode || `Course ${cid}`);
  }

  const coursePills = [{ key: "all", label: "All courses", count: allowedFiles.length }];
  for (const [cid, label] of courseMap.entries()) {
    const cnt = fileCountByCourse.get(cid) || 0;
    if (cnt > 0) coursePills.push({ key: cid, label, count: cnt });
  }

  const extPills = [
    { key: "all", label: "All types" },
    { key: "pdf", label: "PDF" },
    { key: "slides", label: "Slides" },
    { key: "sheet", label: "Excel / CSV" },
    { key: "doc", label: "Docs" }
  ];

  const filterBar = h(
    "div",
    { class: "td-files-controls" },
    coursePills.length > 2
      ? h(
          "div",
          { class: "td-filter-bar", attrs: { role: "tablist", "aria-label": "Filter files by course" } },
          coursePills.map((p) =>
            h(
              "button",
              {
                class: ["td-filter-pill", courseFilter === p.key && "is-active"],
                attrs: { type: "button", role: "tab", "aria-selected": courseFilter === p.key ? "true" : "false" },
                dataset: { focusKey: `fcourse:${p.key}` },
                on: { click: () => onCourseFilter(p.key) }
              },
              h("span", { text: p.label }),
              h("span", { class: "td-filter-n", text: String(p.count) })
            )
          )
        )
      : null,
    h(
      "div",
      { class: "td-files-subrow" },
      h(
        "div",
        { class: "td-filter-bar", attrs: { role: "tablist", "aria-label": "Filter files by type" } },
        extPills.map((p) =>
          h(
            "button",
            {
              class: ["td-filter-pill", extFilter === p.key && "is-active"],
              attrs: { type: "button", role: "tab", "aria-selected": extFilter === p.key ? "true" : "false" },
              dataset: { focusKey: `fext:${p.key}` },
              on: { click: () => onExtFilter(p.key) }
            },
            h("span", { text: p.label })
          )
        )
      )
    )
  );
  wrap.append(filterBar);

  const visibleFiles = allowedFiles.filter(
    (f) =>
      (courseFilter === "all" || String(f.courseId) === String(courseFilter)) &&
      matchesExtFilter(f, extFilter) &&
      matchesFileSearch(f, q)
  );

  // Batch ZIP action bar
  const selectedList = allowedFiles.filter((f) => selectedFileIds.has(String(f.id)));
  const selectedBytes = selectedList.reduce((acc, f) => acc + (Number(f.size) || 0), 0);
  const allVisibleSelected = visibleFiles.length > 0 && visibleFiles.every((f) => selectedFileIds.has(String(f.id)));

  const batchBar = h(
    "div",
    { class: ["td-zip-bar", selectedList.length > 0 && "has-selection"] },
    h(
      "div",
      { class: "td-zip-left" },
      visibleFiles.length > 0
        ? h(
            "button",
            {
              class: "td-btn td-btn--ghost td-btn--sm",
              attrs: { type: "button" },
              dataset: { focusKey: "files:select-visible" },
              on: {
                click: () => onSelectMany(visibleFiles.map((f) => String(f.id)), !allVisibleSelected)
              }
            },
            allVisibleSelected ? "Unselect visible" : `Select visible (${visibleFiles.length})`
          )
        : null,
      selectedList.length > 0
        ? h("span", {
            class: "td-zip-meta",
            text: `${selectedList.length} selected${selectedBytes > 0 ? ` · ${formatFileSize(selectedBytes)}` : ""}`
          })
        : h("span", {
            class: "td-muted td-zip-meta",
            text: "Check files across courses to download a structured .zip bundle."
          })
    ),
    h(
      "div",
      { class: "td-zip-actions" },
      selectedList.length > 0 && !zipState.busy
        ? h(
            "button",
            {
              class: "td-btn td-btn--ghost td-btn--sm",
              attrs: { type: "button" },
              on: { click: () => onClearSelected() }
            },
            "Clear"
          )
        : null,
      selectedList.length > 0
        ? h(
            "button",
            {
              class: "td-btn td-btn--primary td-btn--sm",
              attrs: { type: "button", disabled: zipState.busy ? true : null },
              dataset: { focusKey: "files:zip" },
              on: { click: () => onDownloadZip(selectedList) }
            },
            icon("download", { size: 13 }),
            zipState.busy
              ? `Packing ${zipState.completed}/${zipState.total}…`
              : `Download ZIP (${selectedList.length})`
          )
        : null
    )
  );
  wrap.append(batchBar);

  if (Array.isArray(zipState.skipped) && zipState.skipped.length > 0) {
    wrap.append(
      h(
        "div",
        { class: "td-banner td-banner--warn" },
        icon("alert", { size: 16 }),
        h(
          "div",
          { class: "td-banner-text" },
          h("strong", { text: `${zipState.skipped.length} file${zipState.skipped.length === 1 ? "" : "s"} skipped during ZIP packing. ` }),
          "Download directly if needed: ",
          ...zipState.skipped.slice(0, 4).map((s, idx) => [
            idx > 0 ? ", " : "",
            extLink(s.file.downloadUrl, { class: "td-link" }, s.file.displayName)
          ])
        )
      )
    );
  }

  if (!visibleFiles.length) {
    wrap.append(
      h(
        "div",
        { class: "td-empty td-empty--lg" },
        icon("folder", { size: 22 }),
        h("p", {
          text: q
            ? `No files match “${searchQuery.trim()}”.`
            : allowedFiles.length
              ? "No files in this filter."
              : "Course files populate after syncing your active courses."
        })
      )
    );
    return wrap;
  }

  const list = h(
    "ul",
    { class: "td-file-list", attrs: { role: "list" } },
    visibleFiles.map((file) => {
      const fid = String(file.id);
      const checked = selectedFileIds.has(fid);
      const metaParts = [];
      if (file.sessionNumber != null) metaParts.push(`Session ${file.sessionNumber}`);
      if (file.folderPath && file.folderPath !== metaParts[0]) metaParts.push(file.folderPath); // folder often just repeats "Session N"
      const sz = formatFileSize(file.size);
      if (sz) metaParts.push(sz);
      if (file.updatedAt) metaParts.push(formatShortDate(file.updatedAt, timeZone));

      return h(
        "li",
        { class: ["td-file-row", checked && "is-selected"] },
        h(
          "label",
          { class: "td-file-check-label" },
          h("input", {
            class: "td-file-chk",
            type: "checkbox",
            checked,
            attrs: { "aria-label": `Select ${file.displayName}` },
            dataset: { focusKey: `fchk:${fid}` },
            on: { change: (ev) => onToggleFile(fid, ev.target.checked) }
          })
        ),
        h(
          "div",
          { class: "td-file-main" },
          h(
            "div",
            { class: "td-file-title-row" },
            h(
              "span",
              { class: "td-course td-course--plain", dataset: { slot: courseColorSlot(file.courseId) } },
              h("span", { class: "td-course-dot" }),
              file.courseCode || "Course"
            ),
            file.extension ? h("span", { class: "td-badge td-badge--subtle", text: file.extension.toUpperCase() }) : null,
            extLink(file.previewUrl || file.downloadUrl, { class: "td-file-name" }, file.displayName)
          ),
          metaParts.length ? h("div", { class: "td-file-meta", text: metaParts.join(" · ") }) : null
        ),
        extLink(
          file.downloadUrl,
          { class: "td-btn td-btn--ghost td-btn--sm", attrs: { title: "Download file directly" } },
          icon("download", { size: 13 }),
          "Download"
        )
      );
    })
  );

  wrap.append(list);
  return wrap;
}
