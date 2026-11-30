/**
 * Cloudflare Worker for https://ivedue.hangchicken.com
 * Monospace-led site with pixel accents (direction 6C).
 *
 * Routes:
 *   GET /          -> home: pixel headline, 4-view flip deck, feature table, FAQ
 *   GET /demo.js   -> deck controller and live demo widgets (strict CSP `script-src 'self'`)
 *   GET /icon.svg  -> pixel app icon
 *   GET /privacy   -> Privacy Policy
 *   GET /terms     -> Terms of Use
 *   Static (env.ASSETS): /ivedue-demo.mp4, /ivedue-demo-poster.jpg, /fonts/*
 */

const CWS_URL = "https://chromewebstore.google.com/detail/ivedue/pjfgkhmjfdfnjiclomdpcolddppcjeio";
const GITHUB_URL = "https://github.com/HangChicken/IveDue";
const FONT_URL = "/fonts/geist-mono-latin.woff2";
// Departure Mono (Helena Zhang, SIL OFL 1.1): pixel accent face for labels, drawn on an 11px grid.
const PIXEL_FONT_URL = "/fonts/departure-mono.woff2";

// ---------------------------------------------------------------------------
// Pixel drawing: a 5x7 bitmap face for headings, plus pixel icons.
// Each glyph/icon is rows of "0"/"1"; rendered server-side as crisp SVG paths.
// ---------------------------------------------------------------------------
const PX_FONT = {
  A: "01110,10001,10001,11111,10001,10001,10001",
  B: "11110,10001,10001,11110,10001,10001,11110",
  C: "01110,10001,10000,10000,10000,10001,01110",
  D: "11110,10001,10001,10001,10001,10001,11110",
  E: "11111,10000,10000,11110,10000,10000,11111",
  F: "11111,10000,10000,11110,10000,10000,10000",
  G: "01110,10001,10000,10111,10001,10001,01111",
  H: "10001,10001,10001,11111,10001,10001,10001",
  I: "11111,00100,00100,00100,00100,00100,11111",
  J: "00111,00010,00010,00010,00010,10010,01100",
  K: "10001,10010,10100,11000,10100,10010,10001",
  L: "10000,10000,10000,10000,10000,10000,11111",
  M: "10001,11011,10101,10101,10001,10001,10001",
  N: "10001,10001,11001,10101,10011,10001,10001",
  O: "01110,10001,10001,10001,10001,10001,01110",
  P: "11110,10001,10001,11110,10000,10000,10000",
  Q: "01110,10001,10001,10001,10101,10010,01101",
  R: "11110,10001,10001,11110,10100,10010,10001",
  S: "01111,10000,10000,01110,00001,00001,11110",
  T: "11111,00100,00100,00100,00100,00100,00100",
  U: "10001,10001,10001,10001,10001,10001,01110",
  V: "10001,10001,10001,10001,10001,01010,00100",
  W: "10001,10001,10001,10101,10101,10101,01010",
  X: "10001,10001,01010,00100,01010,10001,10001",
  Y: "10001,10001,01010,00100,00100,00100,00100",
  Z: "11111,00001,00010,00100,01000,10000,11111",
  "?": "01110,10001,00001,00010,00100,00000,00100"
};

function pxPath(rows) {
  let d = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === "1") d += `M${x} ${y}h1v1h-1z`;
  });
  return d;
}

function pxWord(word) {
  let x = 0;
  let d = "";
  for (const ch of word) {
    const rows = (PX_FONT[ch] || PX_FONT["?"]).split(",");
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) if (row[i] === "1") d += `M${x + i} ${y}h1v1h-1z`;
    });
    x += rows[0].length + 1;
  }
  const w = x - 1;
  return `<svg class="pxw" viewBox="0 0 ${w} 7" style="--w:${w}" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
}

// Real text stays in the DOM for screen readers and search; the pixels are decoration.
function pxHeading(label, caret = false) {
  const words = label.toUpperCase().replace(/[^A-Z? ]/g, "").split(" ").filter(Boolean);
  return `<span class="sr-only">${label}</span><span class="px" aria-hidden="true">${words.map(pxWord).join("")}${caret ? '<span class="caret"></span>' : ""}</span>`;
}

function pxIcon(rows, cls = "ico") {
  const list = rows.split(",");
  return `<svg class="${cls}" viewBox="0 0 ${list[0].length} ${list.length}" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path fill="currentColor" d="${pxPath(list)}"/></svg>`;
}

const ICON = {
  agenda: pxIcon("0100000010,1111111111,1000000001,1111111111,1000000001,1011011001,1000000001,1011010001,1000000001,1111111111"),
  session: pxIcon("1111111000,1000001100,1000001110,1011100010,1000000010,1011111010,1000000010,1011110010,1000000010,1111111110"),
  files: pxIcon("1111000000,1000100000,1111111111,1000010001,1000100001,1000010001,1000100001,1000010001,1111111111"),
  rooms: pxIcon("0111111100,0100000100,0100000100,0100000100,0100001100,0100001100,0100000100,0100000100,0100000100,1111111111"),
  next: pxIcon("0001000,0001100,1111110,1111111,1111110,0001100,0001000", "ico ico-sm"),
  prev: pxIcon("0001000,0011000,0111111,1111111,0111111,0011000,0001000", "ico ico-sm"),
  play: pxIcon("100000,111000,111110,111111,111110,111000,100000", "ico ico-sm"),
  add: pxIcon("0001000,0001000,0101010,0011100,0001000,1000001,1111111", "ico ico-sm"),
  theme: pxIcon("00111100,01111010,11110001,11110001,11110001,11110001,01111010,00111100", "ico ico-sm")
};

const MARK_CHECK = "000000000,000000011,000000110,110001100,011011000,001110000,000100000";
function markSvg(bg, fg, attrs) {
  const d = pxPath(MARK_CHECK.split(",")).replace(/M(\d+) (\d+)/g, (_, x, y) => `M${+x + 1} ${+y + 2}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 11 11" shape-rendering="crispEdges" ${attrs}><rect width="11" height="11" fill="${bg}"/><path fill="${fg}" d="${d}"/></svg>`;
}
const APP_ICON_SVG = markSvg("#0d5245", "#bfe3cf", "");
const INLINE_MARK = markSvg("#0d5245", "#bfe3cf", 'class="mark" aria-hidden="true" focusable="false"');

// Two-tone pixel arrow cursor (1 = outline, 2 = fill), served as a data URI.
const CURSOR_ROWS = "1,11,121,1221,12221,122221,1222221,12222221,122222221,1222222221,12222211111,1221221,121012210,110001221,1000001221,0000000110".split(",");
function cursorSvg(outline, fill) {
  let a = "";
  let b = "";
  CURSOR_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === "1") a += `M${x} ${y}h1v1h-1z`;
      if (row[x] === "2") b += `M${x} ${y}h1v1h-1z`;
    }
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="32" viewBox="0 0 11 16" shape-rendering="crispEdges"><path fill="${outline}" d="${a}"/><path fill="${fill}" d="${b}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0`;
}
const CURSOR = cursorSvg("#0b0e0d", "#e8f5ee");

// ---------------------------------------------------------------------------
// Structured data (kept in step with the visible FAQ)
// ---------------------------------------------------------------------------
const FAQ = [
  {
    q: "Does IveDue see my password?",
    a: "No. You sign in to Learn the way you always do. IveDue reads your courses with that same browser session. There is no IveDue server and no analytics."
  },
  {
    q: "Can it change anything on Learn?",
    a: "No. It only reads. Check-offs, course outline weights and what-if scores stay in your browser."
  },
  {
    q: "Learn still says Missing after my teammate submitted. Why?",
    a: "When a team assignment is set up as an individual submission, only the person who uploaded it gets the green check. Check it off in IveDue and it stays checked off through every refresh. Learn itself is not changed."
  },
  {
    q: "My grade on Learn leaves out Class Contribution.",
    a: "Many Ivey courses keep the real weights in the PDF course outline. Open Grades, choose Course outline weights, and enter the split once per course. IveDue then shows a current grade that follows the outline."
  },
  {
    q: "What happens when a new term starts?",
    a: "New courses appear on their own. You can turn any course on or off in Settings."
  },
  {
    q: "Which browsers does it work in?",
    a: "Chrome, Edge, Brave and Arc on a computer. It is free and open source under the MIT License."
  }
];

const STRUCTURED_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "IveDue",
      alternateName: ["Ivey due date tracker", "Ivey Canvas extension"],
      applicationCategory: "EducationalApplication",
      operatingSystem: "Chrome, Chromium (macOS, Windows, Linux)",
      url: "https://ivedue.hangchicken.com/",
      downloadUrl: CWS_URL,
      installUrl: CWS_URL,
      sameAs: [GITHUB_URL, CWS_URL],
      description:
        "Free Chrome extension for Ivey Business School students. Puts every deadline from Learn in one list, links each class to its session prep, downloads course files as one ZIP and finds breakout rooms that fit around your classes.",
      keywords: "IveDue, ivey due tracker, ivey canvas extension, ivey learn, ivey course files zip, ivey breakout rooms",
      audience: { "@type": "EducationalAudience", educationalRole: "student", audienceType: "Ivey Business School students" },
      offers: { "@type": "Offer", price: "0", priceCurrency: "CAD" },
      author: { "@type": "Person", name: "Steve Jin", url: "https://hangchicken.com" }
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } }))
    }
  ]
}).replace(/</g, "\\u003c");

// ---------------------------------------------------------------------------
// Client script
// ---------------------------------------------------------------------------
const DEMO_JS = `(() => {
  const root = document.documentElement;
  try {
    const saved = localStorage.getItem("ivedue-theme");
    if (saved === "dark" || saved === "light") root.dataset.theme = saved;
  } catch {}

  const themeBtn = document.getElementById("theme-btn");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const isDark = root.dataset.theme
        ? root.dataset.theme === "dark"
        : window.matchMedia("(prefers-color-scheme: dark)").matches;
      const next = isDark ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem("ivedue-theme", next); } catch {}
    });
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // ---- Flip deck -----------------------------------------------------------
  const deckEl = document.getElementById("deck");
  const track = document.getElementById("deck-track");
  const slides = Array.from(document.querySelectorAll(".deck-slide"));
  const tabs = Array.from(document.querySelectorAll("[data-slide-to]"));
  const counterEl = document.getElementById("deck-counter");
  const segs = Array.from(document.querySelectorAll(".deck-seg"));
  const prevBtn = document.getElementById("deck-prev");
  const nextBtn = document.getElementById("deck-next");
  let activeIndex = 0;

  function goToSlide(idx) {
    const total = slides.length;
    if (!total || !track) return;
    activeIndex = ((idx % total) + total) % total;
    track.style.transform = "translate3d(-" + activeIndex * 100 + "%, 0, 0)";
    slides.forEach((s, i) => {
      const on = i === activeIndex;
      s.classList.toggle("is-active", on);
      s.setAttribute("aria-hidden", on ? "false" : "true");
      if (on) s.removeAttribute("inert");
      else s.setAttribute("inert", "");
    });
    tabs.forEach((t, i) => {
      const on = i === activeIndex;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
    });
    segs.forEach((s, i) => s.classList.toggle("is-on", i <= activeIndex));
    if (counterEl) counterEl.textContent = (activeIndex + 1) + " / " + total;
  }

  tabs.forEach((btn) => {
    btn.addEventListener("click", () => goToSlide(Number(btn.getAttribute("data-slide-to")) || 0));
  });
  if (prevBtn) prevBtn.addEventListener("click", () => goToSlide(activeIndex - 1));
  if (nextBtn) nextBtn.addEventListener("click", () => goToSlide(activeIndex + 1));
  if (deckEl) {
    deckEl.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") { e.preventDefault(); goToSlide(activeIndex + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); goToSlide(activeIndex - 1); }
    });
  }

  // ---- Copy store link (phones) ---------------------------------------------
  const copyBtn = document.getElementById("copy-store-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const url = copyBtn.getAttribute("data-url") || "";
      if (!url) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(url);
        copyBtn.textContent = "Copied";
        setTimeout(() => { copyBtn.textContent = "Copy store link"; }, 2000);
      } catch {}
    });
  }

  // ---- View 1: agenda with check-offs ---------------------------------------
  const dues = [
    { course: "9047-2 DT", slot: "0", title: "Digital leadership handbook", meta: "Today, 11:59 PM · 35 pts", jump: "Open", team: true, missing: true, checked: false },
    { course: "9073-1 DE1", slot: "1", title: "Cloud analytics case memo", meta: "Tomorrow, 11:59 PM · 20 pts", jump: "Open", checked: false },
    { course: "9047-2 DT", slot: "0", title: "Final assessment", meta: "Thu Dec 3, 2:00 – 5:00 PM · Rm 1340", jump: "Details", kind: "exam", checked: false },
    { course: "9084-2 IEF", slot: "2", title: "Ivey Essentials Finance, Session 10", meta: "Mon Nov 30, 9:40 – 11:00 AM", jump: "Session 10", kind: "class", checked: false }
  ];
  const duesHost = document.getElementById("demo-dues-list");
  const urgentPill = document.getElementById("demo-urgent-pill");

  function renderDues() {
    if (!duesHost) return;
    const urgent = dues.filter((d) => !d.checked && d.kind !== "class").length;
    if (urgentPill) {
      urgentPill.textContent = urgent ? urgent + " due soon" : "All clear";
      urgentPill.classList.toggle("is-warn", dues.some((d) => d.missing && !d.checked));
    }
    duesHost.textContent = "";
    dues.forEach((it) => {
      const card = el("div", "d-card" + (it.checked ? " is-done" : "") + (it.kind === "class" ? " is-class" : ""));
      const chk = el("button", "d-chk", it.checked ? "x" : " ");
      chk.type = "button";
      chk.setAttribute("aria-pressed", it.checked ? "true" : "false");
      chk.setAttribute("aria-label", "Check off " + it.title);
      chk.addEventListener("click", () => { it.checked = !it.checked; renderDues(); });
      const body = el("div", "d-main");
      const top = el("div", "d-top");
      top.appendChild(el("span", "c-tag slot-" + it.slot, it.course));
      if (it.kind === "exam") top.appendChild(el("span", "bdg bdg-exam", "Exam"));
      if (it.kind === "class") top.appendChild(el("span", "bdg bdg-faint", "Class"));
      if (it.team) top.appendChild(el("span", "bdg", "Learning Team"));
      if (it.missing && !it.checked) top.appendChild(el("span", "bdg bdg-warn", "Missing"));
      if (it.missing && it.checked) top.appendChild(el("span", "bdg bdg-ok", "Checked off"));
      body.append(top, el("div", "d-title", it.title), el("div", "d-meta", it.meta));
      card.append(chk, body, el("span", "d-jump", it.jump));
      duesHost.appendChild(card);
    });
  }

  // ---- View 3: course files to ZIP ------------------------------------------
  const files = [
    { course: "9084-2 IEF", folder: "Session 10", name: "Teletech Corp (A).pdf", mb: 2.1, on: true },
    { course: "9084-2 IEF", folder: "Session 10", name: "WACC model.xlsx", mb: 0.8, on: true },
    { course: "9047-2 DT", folder: "Session 07", name: "Platform strategy slides.pptx", mb: 11.3, on: true },
    { course: "9073-1 DE1", folder: "Week 4", name: "Cloud analytics brief.pdf", mb: 1.6, on: false }
  ];
  const filesHost = document.getElementById("zip-files");
  const treeHost = document.getElementById("zip-tree");
  const zipSummary = document.getElementById("zip-summary");

  function zipTree(list) {
    const lines = ["ivedue-files.zip"];
    const courses = [];
    list.forEach((f) => { if (courses.indexOf(f.course) < 0) courses.push(f.course); });
    courses.forEach((c, ci) => {
      const lastC = ci === courses.length - 1;
      lines.push((lastC ? "└─ " : "├─ ") + c + "/");
      const inC = list.filter((f) => f.course === c);
      const folders = [];
      inC.forEach((f) => { if (folders.indexOf(f.folder) < 0) folders.push(f.folder); });
      folders.forEach((fo, fi) => {
        const lastF = fi === folders.length - 1;
        const pad = lastC ? "   " : "│  ";
        lines.push(pad + (lastF ? "└─ " : "├─ ") + fo + "/");
        const inF = inC.filter((f) => f.folder === fo);
        inF.forEach((f, i) => {
          lines.push(pad + (lastF ? "   " : "│  ") + (i === inF.length - 1 ? "└─ " : "├─ ") + f.name);
        });
      });
    });
    return lines.join("\\n");
  }

  function renderFiles() {
    if (!filesHost) return;
    filesHost.textContent = "";
    files.forEach((f, i) => {
      const row = el("label", "f-row");
      const box = el("input");
      box.type = "checkbox";
      box.checked = f.on;
      box.addEventListener("change", () => { files[i].on = box.checked; renderZip(); });
      const name = el("span", "f-name", f.name);
      const where = el("span", "f-where", f.course.split(" ")[1] + " / " + f.folder);
      const size = el("span", "f-size", f.mb.toFixed(1) + " MB");
      row.append(box, name, where, size);
      filesHost.appendChild(row);
    });
    renderZip();
  }

  function renderZip() {
    const picked = files.filter((f) => f.on);
    const mb = picked.reduce((s, f) => s + f.mb, 0);
    if (zipSummary) zipSummary.textContent = picked.length + (picked.length === 1 ? " file · " : " files · ") + mb.toFixed(1) + " MB";
    if (treeHost) treeHost.textContent = picked.length ? zipTree(picked) : "Pick at least one file.";
  }

  // ---- View 4: breakout room gaps -------------------------------------------
  const DAY_START = 8 * 60;
  const DAY_END = 20 * 60 + 30;
  const classes = [
    { from: 8 * 60 + 30, to: 9 * 60 + 50, name: "IEF" },
    { from: 10 * 60 + 10, to: 11 * 60 + 30, name: "DT" },
    { from: 14 * 60 + 30, to: 15 * 60 + 50, name: "DE1" },
    { from: 17 * 60, to: 18 * 60 + 20, name: "MKT" }
  ];
  let minGap = 120;
  const barHost = document.getElementById("gap-bar");
  const gapList = document.getElementById("gap-list");

  function fmt(m) {
    const h = Math.floor(m / 60), mm = m % 60;
    return (h > 12 ? h - 12 : h) + ":" + (mm < 10 ? "0" : "") + mm + (h >= 12 ? " PM" : " AM");
  }
  function dur(m) {
    const h = Math.floor(m / 60), mm = m % 60;
    return (h ? h + "h" : "") + (mm ? (h ? " " : "") + mm + "m" : "");
  }
  function freeWindows() {
    const out = [];
    let cursor = DAY_START;
    classes.forEach((c) => { if (c.from > cursor) out.push({ from: cursor, to: c.from }); cursor = Math.max(cursor, c.to); });
    if (DAY_END > cursor) out.push({ from: cursor, to: DAY_END });
    return out;
  }
  function renderGaps() {
    if (!barHost || !gapList) return;
    const gaps = freeWindows().filter((g) => g.to - g.from >= minGap);
    barHost.textContent = "";
    for (let t = DAY_START; t < DAY_END; t += 30) {
      const cls = classes.some((c) => c.from < t + 30 && c.to > t)
        ? "is-class"
        : gaps.some((g) => g.from <= t && g.to >= t + 30) ? "is-gap" : "";
      barHost.appendChild(el("span", "g-cell " + cls));
    }
    gapList.textContent = "";
    gaps.forEach((g) => {
      const row = el("div", "gap-row");
      row.append(el("span", "gap-time", fmt(g.from) + " – " + fmt(g.to)), el("span", "gap-dur", dur(g.to - g.from) + " free"));
      gapList.appendChild(row);
    });
  }
  document.querySelectorAll("[data-gap-min]").forEach((btn) => {
    btn.addEventListener("click", () => {
      minGap = Number(btn.getAttribute("data-gap-min")) || 120;
      document.querySelectorAll("[data-gap-min]").forEach((b) => {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      renderGaps();
    });
  });

  // ---- Product film: plays inline while on screen; reduced motion gets controls instead ----
  const film = document.getElementById("film");
  if (film) {
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) {
      film.controls = true;
    } else if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) film.play().catch(() => { film.controls = true; });
          else film.pause();
        }
      }, { threshold: 0.35 }).observe(film);
    }
  }

  renderDues();
  renderFiles();
  renderGaps();
  goToSlide(0);
})();`;

// ---------------------------------------------------------------------------
// Shared CSS (home, privacy, terms)
// ---------------------------------------------------------------------------
const BASE_CSS = `
    @font-face {
      font-family: "Geist Mono";
      src: url("${FONT_URL}") format("woff2");
      font-weight: 100 900;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: "Departure Mono";
      src: url("${PIXEL_FONT_URL}") format("woff2");
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    :root {
      color-scheme: light;
      --bg: #eef0ea;
      --bg-2: #e3e7df;
      --fg: #101412;
      --fg-2: #3c4540;
      --fg-3: #59625c;
      --line: #b4bcb3;
      --line-2: #8e978f;
      --accent: #0d5245;
      --accent-ink: #0d5245;
      --on-accent: #ffffff;
      --lcd-0: #082b23;
      --lcd-1: #0d5245;
      --lcd-2: #3f8a72;
      --lcd-3: #bfe3cf;
      --lcd-ink-2: #9dd0b8;
      --warn: #ffb4a2;
      --exam: #f5d27a;
      --violet: #c9cffd;
      --mono: "Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      --pixel: "Departure Mono", var(--mono);
      /* box-drawing glyphs are not in the Geist subset; keep diagrams in one system face so columns line up */
      --grid-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      --cursor: ${CURSOR};
    }
    :root[data-theme="dark"] {
      color-scheme: dark;
      --bg: #0b0e0d;
      --bg-2: #131816;
      --fg: #e3e8e3;
      --fg-2: #b3bbb5;
      --fg-3: #8f9993;
      --line: #2c3430;
      --line-2: #46514b;
      --accent: #2f8f78;
      --accent-ink: #6fcdb4;
      --on-accent: #04140f;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        color-scheme: dark;
        --bg: #0b0e0d;
        --bg-2: #131816;
        --fg: #e3e8e3;
        --fg-2: #b3bbb5;
        --fg-3: #8f9993;
        --line: #2c3430;
        --line-2: #46514b;
        --accent: #2f8f78;
        --accent-ink: #6fcdb4;
        --on-accent: #04140f;
      }
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scrollbar-color: var(--line-2) var(--bg); }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--fg);
      font: 400 15px/1.6 var(--mono);
      font-size-adjust: ch-width from-font;
      -webkit-font-smoothing: antialiased;
      cursor: var(--cursor), auto;
      caret-color: var(--accent-ink);
    }
    ::selection { background: var(--lcd-3); color: var(--lcd-0); }
    a { color: inherit; text-underline-offset: 3px; text-decoration-thickness: 1px; }
    a:hover { color: var(--accent-ink); }
    a, button, summary, label { cursor: var(--cursor), pointer; }
    :focus-visible { outline: 2px solid var(--accent-ink); outline-offset: 2px; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
    }
    .mark { width: 22px; height: 22px; display: block; }
    code { font-family: var(--mono); font-size: 0.93em; }

    /* Pixel accent layer: Departure Mono at its native 11px, regular weight only (no faux bold). */
    :root :is(.nav a, .facts, .film-head, .deck-tab, .deck-count, .w-pill, .bdg, .c-tag, .seg button, .g-axis, .g-legend,
      .frow .where, .f-where, .f-size, .s-kind, footer, .muted, .hint) {
      font-family: var(--pixel);
      font-size: 11px;
      font-weight: 400;
      letter-spacing: 0;
    }
`;

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------
const HOME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>IveDue — Ivey deadlines, session prep and course files in one list</title>
  <meta name="description" content="A free Chrome extension for Ivey students. Every deadline from Learn in one list, one click to each session's prep, course files as one ZIP, and breakout rooms that fit around your classes." />
  <link rel="canonical" href="https://ivedue.hangchicken.com/" />
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <link rel="preload" href="${FONT_URL}" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="${PIXEL_FONT_URL}" as="font" type="font/woff2" crossorigin />
  <meta name="theme-color" content="#eef0ea" media="(prefers-color-scheme: light)" />
  <meta name="theme-color" content="#0b0e0d" media="(prefers-color-scheme: dark)" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="IveDue" />
  <meta property="og:title" content="IveDue — every Ivey deadline in one list" />
  <meta property="og:description" content="Deadlines, session prep, course files and breakout rooms from Learn, in one Chrome extension." />
  <meta property="og:url" content="https://ivedue.hangchicken.com/" />
  <meta name="twitter:card" content="summary" />
  <script type="application/ld+json">${STRUCTURED_DATA}</script>
  <style>${BASE_CSS}
    .wrap { max-width: 1160px; margin: 0 auto; padding: 0 28px; }

    /* Top bar */
    .topbar { border-bottom: 1px solid var(--line); }
    .topbar-in { height: 60px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
    .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; text-decoration: none; letter-spacing: -0.01em; }
    .nav { display: flex; align-items: center; gap: 22px; font-size: 13.5px; }
    .nav a { color: var(--fg-2); text-decoration: none; }
    .nav a:hover { color: var(--fg); text-decoration: underline; }
    .icon-btn {
      width: 34px; height: 34px; display: grid; place-items: center;
      border: 1px solid var(--line-2); background: transparent; color: var(--fg); padding: 0;
    }
    .icon-btn:hover { background: var(--bg-2); }

    /* Buttons */
    .btn {
      display: inline-flex; align-items: center; gap: 10px;
      font: 600 14.5px/1 var(--mono); text-decoration: none;
      padding: 13px 18px; border: 2px solid var(--fg); background: transparent; color: var(--fg);
      transition: background-color 120ms steps(2, end), color 120ms steps(2, end);
    }
    .btn:hover { background: var(--fg); color: var(--bg); }
    .btn:active { transform: translateY(1px); }
    .btn-primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
    .btn-primary:hover { background: var(--lcd-0); border-color: var(--lcd-0); color: var(--lcd-3); }
    .btn-sm { padding: 8px 12px; font-size: 13px; border-width: 1px; }
    .btn .ico-sm { width: 14px; height: 14px; }
    .btn-text {
      display: inline-flex; align-items: center; gap: 9px; background: none; border: 0; padding: 13px 4px;
      font: 600 14.5px/1 var(--mono); color: var(--fg); text-decoration: underline; text-underline-offset: 5px;
    }
    .btn-text:hover { color: var(--accent-ink); }
    .ico { width: 20px; height: 20px; display: block; flex: none; }
    .ico-sm { width: 12px; height: 12px; }

    /* Pixel headings */
    .px { display: flex; flex-wrap: wrap; align-items: flex-end; column-gap: calc(var(--cell) * 4); row-gap: calc(var(--cell) * 3); }
    .pxw { width: calc(var(--w) * var(--cell)); height: calc(7 * var(--cell)); fill: currentColor; flex: none; display: block; }
    .caret {
      width: calc(5 * var(--cell)); height: calc(7 * var(--cell)); background: var(--accent);
      animation: blink 1.2s steps(1, end) infinite;
    }
    @keyframes blink { 50% { opacity: 0; } }

    /* Hero */
    .hero { padding-block: 76px 52px; display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 40px 56px; align-items: end; }
    .hero h1 { margin: 0; --cell: 10px; }
    .hero-side { display: grid; gap: 22px; }
    .lede { margin: 0; font-size: 15.5px; line-height: 1.65; color: var(--fg-2); max-width: 46ch; }
    .lede strong { color: var(--fg); font-weight: 600; }
    .cta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; }
    .facts { margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 12.5px; color: var(--fg-3); }
    .facts li { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
    .facts li::before { content: ""; width: 5px; height: 5px; background: var(--accent-ink); }
    .mobile-install-note {
      display: none; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 10px 12px; border: 1px dashed var(--line-2); font-size: 12.5px; color: var(--fg-2);
    }
    .copy-link-btn {
      font: 600 12.5px/1 var(--mono); padding: 7px 10px; border: 1px solid var(--fg); background: transparent; color: var(--fg);
    }

    /* Deck: one green LCD window */
    .deck-sec { padding-block: 0 96px; }
    .deck-frame { position: relative; background: var(--lcd-1); color: var(--lcd-3); }
    .deck-frame::after {
      /* dithered pixel shadow */
      content: ""; position: absolute; inset: 10px -10px -10px 10px; z-index: -1;
      background: repeating-conic-gradient(var(--fg) 0 25%, transparent 0 50%) 0 0 / 4px 4px;
      opacity: 0.55;
    }
    .deck-chrome {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px;
      padding: 10px 12px; background: var(--lcd-0); border-bottom: 1px solid var(--lcd-2);
    }
    .deck-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
    .deck-tab {
      display: inline-flex; align-items: center; gap: 9px; padding: 8px 12px;
      font: 500 13px/1 var(--mono); color: var(--lcd-ink-2); background: transparent; border: 1px solid transparent;
    }
    .deck-tab .ico { width: 15px; height: 15px; }
    .deck-tab:hover { color: var(--lcd-3); border-color: var(--lcd-2); }
    .deck-tab.is-active { background: var(--lcd-3); color: var(--lcd-0); font-weight: 650; }
    .deck-tab .k { opacity: 0.7; }
    .deck-nav { display: flex; align-items: center; gap: 10px; }
    .deck-count { font-size: 12px; color: var(--lcd-ink-2); font-variant-numeric: tabular-nums; min-width: 40px; text-align: center; }
    .flip-btn {
      width: 30px; height: 30px; display: grid; place-items: center; padding: 0;
      background: transparent; color: var(--lcd-3); border: 1px solid var(--lcd-2);
    }
    .flip-btn:hover { background: var(--lcd-3); color: var(--lcd-0); }
    .deck-segs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; padding: 0 12px; background: var(--lcd-0); height: 6px; }
    .deck-seg { background: var(--lcd-2); opacity: 0.35; }
    .deck-seg.is-on { background: var(--lcd-3); opacity: 1; }
    .deck-viewport { overflow: hidden; }
    .deck-track { display: flex; transition: transform 420ms steps(7, end); }
    .deck-slide {
      flex: 0 0 100%; min-width: 0; display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 7fr);
      gap: 40px; padding: 40px 36px 44px; align-items: start;
    }
    .deck-slide > * { min-width: 0; }
    @media (prefers-reduced-motion: reduce) {
      .deck-track, .btn { transition: none; }
      .caret { animation: none; }
    }

    .slide-copy h2 { margin: 6px 0 12px; font-size: 22px; line-height: 1.3; font-weight: 650; letter-spacing: -0.015em; color: #ffffff; text-wrap: balance; }
    .slide-copy p { margin: 0 0 14px; font-size: 14px; line-height: 1.65; color: var(--lcd-3); max-width: 44ch; }
    .slide-copy .hint { font-size: 12.5px; color: var(--lcd-ink-2); }
    .slide-copy .hint::before { content: "> "; color: var(--lcd-3); }
    .slide-copy code { color: #ffffff; }

    .widget { background: var(--lcd-0); border: 1px solid var(--lcd-2); }
    .w-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px; font-size: 12.5px; font-weight: 600; color: var(--lcd-3); }
    .w-head .rule { flex: 1; border-top: 1px dashed var(--lcd-2); }
    .w-pill { font-size: 11.5px; padding: 3px 7px; border: 1px solid var(--lcd-3); color: var(--lcd-3); white-space: nowrap; }
    .w-pill.is-warn { border-color: var(--warn); color: var(--warn); }
    .w-body { padding: 4px 12px 12px; display: grid; gap: 6px; }

    .d-card { display: flex; align-items: stretch; border: 1px solid var(--lcd-2); background: var(--lcd-0); }
    .d-card.is-class { border-style: dashed; }
    .d-card.is-done .d-title { text-decoration: line-through; color: var(--lcd-ink-2); }
    .d-chk {
      flex: none; align-self: flex-start; margin: 10px 0 0 10px; width: 20px; height: 20px; padding: 0;
      display: grid; place-items: center; font: 700 12px/1 var(--mono);
      background: transparent; color: var(--lcd-0); border: 1px solid var(--lcd-3);
    }
    .d-chk[aria-pressed="true"] { background: var(--lcd-3); }
    .d-chk:hover { outline: 1px solid var(--lcd-3); outline-offset: 1px; }
    .d-main { flex: 1; min-width: 0; padding: 8px 12px; display: grid; gap: 3px; }
    .d-top { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .c-tag { font-size: 11px; font-weight: 600; padding: 1px 5px; }
    .slot-0 { background: var(--lcd-3); color: var(--lcd-0); }
    .slot-1 { border: 1px solid var(--violet); color: var(--violet); padding: 0 4px; }
    .slot-2 { border: 1px solid var(--exam); color: var(--exam); padding: 0 4px; }
    .bdg { font-size: 11px; padding: 0 5px; border: 1px solid var(--lcd-2); color: var(--lcd-ink-2); }
    .bdg-warn { border-color: var(--warn); color: var(--warn); }
    .bdg-ok { border-color: var(--lcd-3); color: var(--lcd-3); }
    .bdg-exam { border-color: var(--exam); color: var(--exam); }
    .bdg-faint { border-style: dashed; }
    .d-title { font-size: 13.5px; font-weight: 600; color: #ffffff; }
    .d-meta { font-size: 12px; color: var(--lcd-ink-2); font-variant-numeric: tabular-nums; }
    .d-jump { display: flex; align-items: center; padding: 0 12px; border-left: 1px dashed var(--lcd-2); font-size: 12px; color: var(--lcd-3); white-space: nowrap; }

    .s-list { list-style: none; margin: 0; padding: 4px 14px 14px; display: grid; gap: 0; }
    .s-sec { font-size: 11.5px; color: var(--lcd-ink-2); padding: 10px 0 4px; }
    .s-item { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px dashed var(--lcd-2); font-size: 13px; color: #ffffff; }
    .s-kind { color: var(--lcd-ink-2); font-size: 12px; white-space: nowrap; }

    .f-row {
      display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: 10px;
      padding: 7px 2px; border-bottom: 1px dashed var(--lcd-2); font-size: 13px;
    }
    .f-row input { accent-color: var(--lcd-3); width: 15px; height: 15px; margin: 0; }
    .f-name { color: #ffffff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .f-where, .f-size { color: var(--lcd-ink-2); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .zip-tree {
      margin: 10px 12px 12px; padding: 12px 14px; border: 1px solid var(--lcd-2);
      font: 12.5px/1.3 var(--grid-mono); color: var(--lcd-3); white-space: pre; overflow-x: auto; min-height: 9.5em;
    }

    .seg { display: inline-flex; border: 1px solid var(--lcd-3); }
    .seg button { font: 600 11.5px/1 var(--mono); padding: 4px 8px; border: 0; background: transparent; color: var(--lcd-3); }
    .seg button[aria-pressed="true"] { background: var(--lcd-3); color: var(--lcd-0); }
    .g-wrap { padding: 6px 14px 14px; }
    .g-bar { display: grid; grid-template-columns: repeat(25, 1fr); gap: 2px; height: 26px; }
    .g-cell { background: var(--lcd-1); }
    .g-cell.is-class { background: var(--lcd-ink-2); }
    .g-cell.is-gap { background: repeating-conic-gradient(var(--exam) 0 25%, var(--lcd-0) 0 50%) 0 0 / 4px 4px; outline: 1px solid var(--exam); outline-offset: -1px; }
    .g-axis { display: grid; grid-template-columns: repeat(25, 1fr); font-size: 11px; color: var(--lcd-ink-2); margin-top: 6px; }
    .g-axis span { grid-column: span 4; }
    .g-legend { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 11.5px; color: var(--lcd-ink-2); margin-top: 12px; }
    .g-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 6px; vertical-align: -1px; }
    .g-legend .k-class { background: var(--lcd-ink-2); }
    .g-legend .k-gap { outline: 1px solid var(--exam); background: repeating-conic-gradient(var(--exam) 0 25%, var(--lcd-0) 0 50%) 0 0 / 4px 4px; }
    .gap-list { display: grid; gap: 0; margin-top: 10px; }
    .gap-row { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px dashed var(--lcd-2); font-size: 13px; }
    .gap-time { color: #ffffff; font-variant-numeric: tabular-nums; }
    .gap-dur { color: var(--exam); }

    /* Sections */
    .sec { padding-block: 72px; border-top: 1px solid var(--line); }
    .sec-head { margin: 0 0 36px; --cell: 5px; color: var(--fg); }
    .sec-intro { margin: -18px 0 32px; color: var(--fg-2); max-width: 60ch; font-size: 14.5px; }

    .ftable { border-top: 2px solid var(--fg); }
    .frow {
      display: grid; grid-template-columns: 44px minmax(180px, 3fr) minmax(0, 7fr) 120px; gap: 20px;
      align-items: baseline; padding: 22px 0; border-bottom: 1px dashed var(--line-2);
    }
    .frow .ico { width: 24px; height: 24px; color: var(--accent-ink); align-self: start; margin-top: 2px; }
    .frow h3 { margin: 0; font-size: 17px; font-weight: 650; letter-spacing: -0.01em; }
    .frow p { margin: 0; color: var(--fg-2); font-size: 14.5px; line-height: 1.65; max-width: 62ch; }
    .frow .where { font-size: 12px; color: var(--fg-3); text-align: right; }
    .also { margin: 40px 0 0; display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 20px; }
    .also h3 { margin: 0; font-size: 14px; font-weight: 650; }
    .also ul { margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 32px; }
    .also li { font-size: 14px; color: var(--fg-2); padding-left: 18px; position: relative; }
    .also li::before { content: ""; position: absolute; left: 0; top: 0.55em; width: 6px; height: 6px; background: var(--accent-ink); }
    .also li strong { color: var(--fg); font-weight: 600; }

    .flow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 40px; align-items: center; }
    .flow pre {
      margin: 0; padding: 24px; border: 1px solid var(--line-2); background: var(--bg-2);
      font: 13.5px/1.25 var(--grid-mono); color: var(--fg); overflow-x: auto;
    }
    .flow pre b { color: var(--accent-ink); font-weight: 600; }
    .flow ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 14px; }
    .flow li { color: var(--fg-2); font-size: 14.5px; padding-left: 18px; position: relative; max-width: 52ch; }
    .flow li::before { content: ""; position: absolute; left: 0; top: 0.55em; width: 6px; height: 6px; background: var(--accent-ink); }

    .qa-list { border-top: 2px solid var(--fg); max-width: 860px; }
    details.qa-row { border-bottom: 1px dashed var(--line-2); }
    details.qa-row summary {
      list-style: none; display: flex; gap: 16px; align-items: baseline; padding: 18px 0;
      font-size: 15.5px; font-weight: 600;
    }
    details.qa-row summary::-webkit-details-marker { display: none; }
    details.qa-row summary::before { content: "[+]"; color: var(--accent-ink); flex: none; }
    details.qa-row[open] summary::before { content: "[-]"; }
    details.qa-row summary:hover { color: var(--accent-ink); }
    details.qa-row p { margin: -6px 0 20px 46px; color: var(--fg-2); font-size: 14.5px; max-width: 64ch; }

    .closing { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 20px; padding: 36px 0 0; }
    .closing p { margin: 0; font-size: 15px; color: var(--fg-2); }

    footer { border-top: 1px solid var(--line); padding: 28px 0 40px; font-size: 12.5px; color: var(--fg-3); }
    .foot-in { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px 32px; }
    .foot-in p { margin: 0 0 4px; max-width: 70ch; }
    .foot-links { display: flex; flex-wrap: wrap; gap: 8px 20px; }
    .foot-links a { color: var(--fg-2); }

    .film-sec { padding-block: 0 72px; }
    .film-frame { background: var(--lcd-0); border: 2px solid var(--lcd-1); }
    .film-head { display: flex; justify-content: space-between; gap: 12px; padding: 8px 12px; color: var(--lcd-ink-2); border-bottom: 1px dashed var(--lcd-2); }
    .film { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; background: #0b1210; }

    @media (max-width: 1100px) {
      .hero { grid-template-columns: 1fr; padding-top: 56px; }
      .hero h1 { --cell: 8px; }
      .frow { grid-template-columns: 36px minmax(150px, 3fr) minmax(0, 7fr); }
      .frow .where { display: none; }
    }
    @media (max-width: 860px) {
      .deck-slide { grid-template-columns: 1fr; gap: 24px; padding: 28px 20px 32px; }
      .flow, .also { grid-template-columns: 1fr; }
      .nav .hide-sm { display: none; }
    }
    @media (max-width: 640px) {
      .wrap { padding: 0 16px; }
      .hero { padding-block: 40px 36px; gap: 28px; }
      .hero h1 { --cell: 5px; }
      .sec-head { --cell: 4px; }
      .mobile-install-note { display: flex; }
      .sec { padding-block: 56px; }
      .deck-tab .lbl { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
      .flow pre { font-size: 11px; padding: 14px; }
      .deck-tab { padding: 8px 10px; }
      .frow { grid-template-columns: 28px minmax(0, 1fr); gap: 6px 14px; padding: 18px 0; }
      .frow p { grid-column: 2; }
      .also ul { grid-template-columns: 1fr; }
      .f-where { display: none; }
      .zip-tree { font-size: 11px; padding: 10px; }
      .f-row { grid-template-columns: auto minmax(0, 1fr) auto; }
      .d-jump { display: none; }
      .deck-frame::after { inset: 6px -6px -6px 6px; }
      details.qa-row p { margin-left: 0; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <nav class="wrap topbar-in" aria-label="Primary">
      <a class="brand" href="/">${INLINE_MARK}<span>IveDue</span></a>
      <div class="nav">
        <a class="hide-sm" href="#features">Features</a>
        <a class="hide-sm" href="#faq">FAQ</a>
        <a class="hide-sm" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
        <button id="theme-btn" class="icon-btn" type="button" aria-label="Switch light or dark theme">${ICON.theme}</button>
        <a class="btn btn-primary btn-sm" href="${CWS_URL}" target="_blank" rel="noopener noreferrer">Install</a>
      </div>
    </nav>
  </header>

  <main>
    <section class="wrap hero">
      <h1>${pxHeading("Every Ivey deadline in one list", true)}</h1>
      <div class="hero-side">
        <p class="lede">IveDue is a free Chrome extension for Ivey students. It reads your courses on <strong>Learn</strong> and puts assignments, exams and session prep in one list you can open from any tab.</p>
        <div class="cta">
          <a class="btn btn-primary" href="${CWS_URL}" target="_blank" rel="noopener noreferrer">${ICON.add}<span>Add to Chrome</span></a>
          <a class="btn-text" href="#film-sec">${ICON.play}<span>See it work</span></a>
        </div>
        <div class="mobile-install-note">
          <span>Chrome extensions install on a computer.</span>
          <button id="copy-store-btn" class="copy-link-btn" type="button" data-url="${CWS_URL}">Copy store link</button>
        </div>
        <ul class="facts" aria-label="At a glance">
          <li>Free</li><li>No account</li><li>No IveDue server</li><li>Stays in Chrome</li>
        </ul>
      </div>
    </section>

    <section id="film-sec" class="wrap film-sec" aria-labelledby="film-title">
      <div class="film-frame">
        <div class="film-head"><span id="film-title">IveDue, start to finish · 40 s</span><span>recorded from the real extension</span></div>
        <video id="film" class="film" muted loop playsinline preload="metadata" poster="/ivedue-demo-poster.jpg?v=1.4.1"
          aria-label="Demo: today's schedule in the popup, session prep, course files ZIP, finding and booking a breakout room, grades with class contribution, the updates feed, and Learn in dark mode">
          <source src="/ivedue-demo.mp4?v=1.4.1" type="video/mp4" />
        </video>
      </div>
    </section>

    <section id="deck" class="wrap deck-sec" aria-label="Try IveDue">
      <div class="deck-frame">
        <div class="deck-chrome">
          <div class="deck-tabs" role="tablist" aria-label="IveDue views">
            <button type="button" class="deck-tab is-active" role="tab" data-slide-to="0" aria-selected="true">${ICON.agenda}<span class="lbl">Agenda</span></button>
            <button type="button" class="deck-tab" role="tab" data-slide-to="1" aria-selected="false" tabindex="-1">${ICON.session}<span class="lbl">Session prep</span></button>
            <button type="button" class="deck-tab" role="tab" data-slide-to="2" aria-selected="false" tabindex="-1">${ICON.files}<span class="lbl">Course files</span></button>
            <button type="button" class="deck-tab" role="tab" data-slide-to="3" aria-selected="false" tabindex="-1">${ICON.rooms}<span class="lbl">Breakout rooms</span></button>
          </div>
          <div class="deck-nav">
            <button type="button" id="deck-prev" class="flip-btn" aria-label="Previous view">${ICON.prev}</button>
            <span id="deck-counter" class="deck-count" aria-live="polite">1 / 4</span>
            <button type="button" id="deck-next" class="flip-btn" aria-label="Next view">${ICON.next}</button>
          </div>
        </div>
        <div class="deck-segs" aria-hidden="true"><span class="deck-seg is-on"></span><span class="deck-seg"></span><span class="deck-seg"></span><span class="deck-seg"></span></div>

        <div class="deck-viewport">
          <div id="deck-track" class="deck-track">
            <article class="deck-slide is-active" role="tabpanel" aria-label="Agenda" aria-hidden="false">
              <div class="slide-copy">
                <h2>Everything due, sorted by when it is due.</h2>
                <p>Assignments, quizzes and exams from every course you take, with classes shown but kept out of the count. The toolbar badge shows what is due in the next seven days.</p>
                <p class="hint">Check off the team handbook.</p>
              </div>
              <div class="widget">
                <div class="w-head"><span>Agenda</span><span class="rule" aria-hidden="true"></span><span id="demo-urgent-pill" class="w-pill is-warn">3 due soon</span></div>
                <div id="demo-dues-list" class="w-body"></div>
              </div>
            </article>

            <article class="deck-slide" role="tabpanel" aria-label="Session prep" aria-hidden="true" inert>
              <div class="slide-copy">
                <h2>One click from class to its prep.</h2>
                <p>A calendar entry like <code>Session 10</code> opens that session's module: the case, the readings and the slides, before and after class.</p>
                <p class="hint">Opened from Monday's Session 10 on the agenda.</p>
              </div>
              <div class="widget">
                <div class="w-head"><span>9084-2 IEF · Session 10</span><span class="rule" aria-hidden="true"></span><span class="w-pill">Module</span></div>
                <ul class="s-list">
                  <li class="s-sec">Capital structure and WACC in practice</li>
                  <li class="s-sec">Before class</li>
                  <li class="s-item"><span>Case: Teletech Corp. (A)</span><span class="s-kind">PDF</span></li>
                  <li class="s-item"><span>Note on the cost of capital</span><span class="s-kind">Reading</span></li>
                  <li class="s-item"><span>Session 10 slides</span><span class="s-kind">PPTX</span></li>
                  <li class="s-sec">After class</li>
                  <li class="s-item"><span>Session summary</span><span class="s-kind">Page</span></li>
                </ul>
              </div>
            </article>

            <article class="deck-slide" role="tabpanel" aria-label="Course files" aria-hidden="true" inert>
              <div class="slide-copy">
                <h2>Course files, downloaded as one ZIP.</h2>
                <p>Search slides, cases and spreadsheets across your courses, pick what you need, and save one ZIP with a folder for each course and session.</p>
                <p class="hint">Untick a file and watch the ZIP change.</p>
              </div>
              <div class="widget">
                <div class="w-head"><span>Course files</span><span class="rule" aria-hidden="true"></span><span id="zip-summary" class="w-pill">3 files · 14.2 MB</span></div>
                <div id="zip-files" class="w-body"></div>
                <pre id="zip-tree" class="zip-tree" aria-label="ZIP contents"></pre>
              </div>
            </article>

            <article class="deck-slide" role="tabpanel" aria-label="Breakout rooms" aria-hidden="true" inert>
              <div class="slide-copy">
                <h2>A breakout room that fits your day.</h2>
                <p>Inside Breakout Rooms, IveDue shows two weeks of free rooms next to your classes. Pick a 2-hour slot, choose a room, and book both hours with one confirm. Nothing is booked in the background.</p>
                <p class="hint">Switch between 1h and 2h gaps.</p>
              </div>
              <div class="widget">
                <div class="w-head">
                  <span>Today</span><span class="rule" aria-hidden="true"></span>
                  <span class="seg" role="group" aria-label="Shortest gap">
                    <button type="button" data-gap-min="60" aria-pressed="false">1h+</button>
                    <button type="button" data-gap-min="120" aria-pressed="true">2h+</button>
                  </span>
                </div>
                <div class="g-wrap">
                  <div id="gap-bar" class="g-bar" aria-hidden="true"></div>
                  <div class="g-axis" aria-hidden="true"><span>8a</span><span>10a</span><span>12p</span><span>2p</span><span>4p</span><span>6p</span></div>
                  <div class="g-legend" aria-hidden="true"><span><i class="k-class"></i>Class</span><span><i class="k-gap"></i>Free window</span></div>
                  <div id="gap-list" class="gap-list"></div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>

    <section id="features" class="wrap sec">
      <h2 class="sec-head">${pxHeading("What it does")}</h2>
      <div class="ftable">
        <div class="frow">${ICON.agenda}<h3>Deadlines</h3><p>Every assignment, quiz and exam from Learn in one list, sorted by due time, with a toolbar badge for the week ahead. Export the list to your calendar as an .ics file.</p><span class="where">Popup</span></div>
        <div class="frow">${ICON.session}<h3>Session prep</h3><p>Each class links to its session module, so the case and readings for Session 10 are one click away instead of four.</p><span class="where">Popup, Full view</span></div>
        <div class="frow">${ICON.files}<h3>Course files ZIP</h3><p>Search files across all your courses and download a selection as one ZIP, foldered by course and session.</p><span class="where">Full view</span></div>
        <div class="frow">${ICON.rooms}<h3>Breakout rooms</h3><p>Two weeks of free rooms next to your classes, inside the booking page. Book 2 hours with one confirm; your bookings sync to IveDue.</p><span class="where">On Learn</span></div>
      </div>
      <div class="also">
        <h3>Also in IveDue</h3>
        <ul>
          <li><strong>Missing check-offs.</strong> Clear a team assignment your teammate already handed in.</li>
          <li><strong>Time zones.</strong> Due times stay in Toronto time, even when you travel.</li>
          <li><strong>Grades.</strong> Add Class Contribution from the course outline and see your current grade.</li>
          <li><strong>Updates.</strong> Grades, due date changes, feedback and announcements in one feed.</li>
          <li><strong>Hide grades.</strong> One switch masks every score before class.</li>
          <li><strong>Learn in dark mode.</strong> An optional dark theme and shorter sidebar labels on Learn.</li>
        </ul>
      </div>
    </section>

    <section class="wrap sec" aria-labelledby="flow-h">
      <h2 class="sec-head" id="flow-h">${pxHeading("How it reads Learn")}</h2>
      <div class="flow">
        <pre role="img" aria-label="Your browser reads Learn directly. Data is stored in your browser. There is no IveDue server.">┌──────────────┐   read-only   ┌─────────┐
│ <b>your browser</b> │ ────────────▶ │  Learn  │
└──────┬───────┘               └─────────┘
       │
       └─ stored here, on this computer

   IveDue server  ·  none</pre>
        <ul>
          <li>You sign in to Learn as usual. IveDue uses that session and never sees your password or Duo code.</li>
          <li>It only reads. Nothing is submitted, changed or marked on Learn.</li>
          <li>Your check-offs and settings stay in this browser. Uninstalling removes them.</li>
        </ul>
      </div>
    </section>

    <section id="faq" class="wrap sec" aria-labelledby="faq-h">
      <h2 class="sec-head" id="faq-h">${pxHeading("Common questions")}</h2>
      <div class="qa-list">
        ${FAQ.map((f, i) => `<details class="qa-row"${i === 0 ? " open" : ""}><summary>${f.q}</summary><p>${f.a}</p></details>`).join("\n        ")}
      </div>
      <div class="closing">
        <p>Free on the Chrome Web Store. Works with your Learn account as it is.</p>
        <a class="btn btn-primary" href="${CWS_URL}" target="_blank" rel="noopener noreferrer">${ICON.add}<span>Add to Chrome</span></a>
      </div>
    </section>
  </main>

  <footer>
    <div class="wrap foot-in">
      <div>
        <p>IveDue, built by <a href="https://hangchicken.com" target="_blank" rel="noopener noreferrer">Steve Jin</a>. Sanitizing by <a href="https://github.com/cure53/DOMPurify" target="_blank" rel="noopener noreferrer">DOMPurify</a>, ZIP files by <a href="https://github.com/101arrowz/fflate" target="_blank" rel="noopener noreferrer">fflate</a>, type in <a href="https://github.com/vercel/geist-font" target="_blank" rel="noopener noreferrer">Geist Mono</a> (OFL). Thanks to <a href="https://github.com/Nicholas-Chong/ivey-learn-plus" target="_blank" rel="noopener noreferrer">Ivey Learn Plus</a> for showing the way on Breakout rooms.</p>
        <p>An independent student project. Not affiliated with Ivey Business School, Western University or Instructure.</p>
      </div>
      <div class="foot-links">
        <a href="${CWS_URL}" target="_blank" rel="noopener noreferrer">Chrome Web Store</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
      </div>
    </div>
  </footer>


  <script src="/demo.js?v=1.4.1"></script>
</body>
</html>
`;

// ---------------------------------------------------------------------------
// Privacy and Terms (same type and palette, plain document layout)
// ---------------------------------------------------------------------------
const DOC_CSS = `<style>${BASE_CSS}
    body { font-size: 14.5px; line-height: 1.7; }
    main { max-width: 720px; margin: 0 auto; padding: 48px 20px 72px; }
    .back { display: inline-flex; align-items: center; gap: 10px; font-size: 13px; color: var(--fg-2); text-decoration: none; }
    h1 { font-size: 26px; font-weight: 700; letter-spacing: -0.02em; margin: 32px 0 4px; }
    h2 { font-size: 16px; font-weight: 650; margin: 36px 0 8px; padding-top: 14px; border-top: 1px dashed var(--line-2); }
    .muted { color: var(--fg-3); font-size: 13px; margin: 0; }
    p, li { color: var(--fg-2); }
    strong { color: var(--fg); }
    ul { padding-left: 0; list-style: none; }
    li { padding-left: 18px; position: relative; margin: 8px 0; }
    li::before { content: ""; position: absolute; left: 0; top: 0.65em; width: 6px; height: 6px; background: var(--accent-ink); }
  </style>`;

const PRIVACY_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Privacy Policy — IveDue</title>
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  ${DOC_CSS}
</head>
<body>
<main>
  <a class="back" href="/">${INLINE_MARK}<span>Back to IveDue</span></a>
  <h1>Privacy Policy</h1>
  <p class="muted">IveDue Chrome extension · Last updated November 29, 2026</p>

  <p>IveDue is an independent student tool. It is not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).</p>

  <h2>Summary</h2>
  <p>The extension has no server. Everything it reads stays in your own browser. Nothing is sold, shared, or sent to the developer or any third party.</p>

  <h2>What the extension reads</h2>
  <p>When you are signed in to Learn, Ivey's Canvas site, the extension uses your existing browser session to make <strong>read-only</strong> requests to the Canvas API at <code>https://learn.ivey.ca</code>. It reads:</p>
  <ul>
    <li>Your Canvas user ID and display name, to keep data separate if a different person signs in on the same browser profile.</li>
    <li>Your courses, their navigation tabs, module outlines, course files and folders, and Learning Team memberships.</li>
    <li>Assignments, due dates, submission status, instructor submission comments, assignment group weights and scores, calendar events, planner items, course announcements, recent activity notifications, and Canvas Inbox message summaries.</li>
  </ul>
  <p>Optional page options on Learn (dark mode and a tidier sidebar) only change how pages look in your browser. IveDue never reads your password and never submits anything on Learn.</p>

  <h2>Ivey tools: Breakout Rooms and Course Outline (optional)</h2>
  <p>If you click <strong>Connect Breakout Rooms</strong>, Chrome asks you to allow access to Ivey's room booking tool at <code>https://apps2.ivey.ca</code>. With that access, IveDue reads room availability for the next two weeks and your own bookings from the My Bookings page, so it can show free rooms around your classes and list your bookings. It makes a booking only when you press <strong>Book</strong> and then <strong>Confirm</strong> for a room and time you chose; it uses the tool's own booking step, so the tool's rules (such as 2 hours per day) still apply. It never books, retries, or deletes anything in the background. The same access lets IveDue read the "% of Grade" table on a Course Outline you open, to fill in the Class Contribution weight in Grades (never overwriting one you typed), and show Ivey's tool pages in dark mode. You can remove this access any time from Chrome's extension settings.</p>

  <h2>Where the data is stored</h2>
  <ul>
    <li>All data is stored locally in your browser, in the extension's own storage.</li>
    <li>This includes your check-offs and settings: enabled courses, toolbar badge mode, course outline weights, the Hide grades switch, time zone and theme, favourite rooms, and your room bookings.</li>
    <li>No data is sent to the developer or any other server. There are no analytics, tracking, advertising or remote code.</li>
    <li>Images from other websites inside assignment descriptions are not loaded automatically; they are shown as links instead.</li>
  </ul>

  <h2>Your control</h2>
  <ul>
    <li>Settings → Data lets you clear cached Canvas data, with or without check-offs, or use <strong>Sign out of IveDue</strong> at any time.</li>
    <li>If your Learn session stays signed out for 7 days, IveDue clears cached Canvas data on its own.</li>
    <li>Uninstalling the extension removes all of its stored data from your browser.</li>
  </ul>

  <h2>Permissions</h2>
  <ul>
    <li><code>storage</code>: save your due list and settings locally.</li>
    <li><code>alarms</code>: refresh in the background at most every 20 minutes.</li>
    <li><code>scripting</code>: after you connect Ivey tools, run IveDue's scripts on Ivey's tool pages (<code>apps2.ivey.ca/lti/*</code>) only.</li>
    <li>Host access to Learn: read your Canvas data with your existing sign-in.</li>
    <li>Optional host access to <code>https://apps2.ivey.ca</code>: only if you connect; reads room availability, your bookings, and course outline weights.</li>
  </ul>

  <h2>Limited Use</h2>
  <p>The use of information received from Canvas adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to show you your own schedule and course standing and is never transferred, sold, or used for any other purpose.</p>

  <h2>Contact</h2>
  <p>Steve (Qihang) Jin · <a href="mailto:sjin.msc2027@ivey.ca">sjin.msc2027@ivey.ca</a> · <a href="https://github.com/HangChicken/IveDue/issues" rel="noopener noreferrer">GitHub Issues</a> · <a href="https://x.com/Hangchicken" rel="noopener noreferrer">x.com/Hangchicken</a></p>
</main>
</body>
</html>
`;

const TERMS_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Terms of Use — IveDue</title>
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  ${DOC_CSS}
</head>
<body>
<main>
  <a class="back" href="/">${INLINE_MARK}<span>Back to IveDue</span></a>
  <h1>Terms of Use</h1>
  <p class="muted">IveDue · Last updated November 30, 2026</p>
  <p>By installing or using IveDue you agree to these terms. If you don’t agree, uninstall it from <code>chrome://extensions</code>; nothing stays behind on any server.</p>
  <h2>What IveDue is</h2>
  <p>A free, open-source Chrome extension for Ivey students, provided “as is” under the <a href="https://github.com/HangChicken/IveDue/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>, without warranty of any kind. It reads Learn with your own signed-in session and keeps everything in your browser. See the <a href="/privacy">Privacy Policy</a> for exactly what it reads and stores.</p>
  <h2>Actions taken for you</h2>
  <p>IveDue books or cancels a Breakout Room only after you press Book or Cancel and confirm, and it does so through the room tool’s own buttons. Ivey’s booking rules, such as the two-hour daily limit, still apply, and the booking is yours. Check the tool’s My Bookings if anything looks wrong.</p>
  <h2>Academic responsibility</h2>
  <p>Always check official deadlines, exam rooms and grading rules on Learn. Check-offs, course outline weights and what-if scores are personal planning aids and do not change any official record. A missed deadline is never excused by what IveDue showed.</p>
  <h2>Fair use</h2>
  <p>Use IveDue only with your own Learn account, and don’t use it to get around Ivey or Western policies or to put unusual load on their systems.</p>
  <h2>Limitation of liability</h2>
  <p>To the extent the law allows, the author is not liable for any loss arising from using IveDue, including missed deadlines, lost bookings or incorrect grade estimates.</p>
  <h2>Non-affiliation</h2>
  <p>IveDue is an independent student project and is not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure Inc.</p>
  <h2>Changes and contact</h2>
  <p>These terms may change as IveDue changes; the date above shows the latest version. Questions or problems: leave a note in the <a href="https://hangchicken.com/#guestbook" target="_blank" rel="noopener noreferrer">guestbook</a>.</p>
</main>
</body>
</html>
`;

const DOC_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'";

function htmlResponse(body, csp) {
  return new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": csp,
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "cache-control": "public, max-age=0, must-revalidate"
    }
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (
      (pathname === "/ivedue-demo.mp4" || pathname === "/ivedue-demo-poster.jpg" || pathname.startsWith("/fonts/")) &&
      env?.ASSETS &&
      typeof env.ASSETS.fetch === "function"
    ) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === "/" || pathname === "/index.html") {
      return htmlResponse(
        HOME_HTML,
        "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'"
      );
    }

    if (pathname === "/demo.js") {
      return new Response(DEMO_JS, {
        headers: {
          "content-type": "application/javascript; charset=utf-8",
          "x-content-type-options": "nosniff",
          "cache-control": "public, max-age=0, must-revalidate"
        }
      });
    }

    if (pathname === "/icon.svg") {
      return new Response(APP_ICON_SVG, {
        headers: {
          "content-type": "image/svg+xml; charset=utf-8",
          "x-content-type-options": "nosniff",
          "cache-control": "public, max-age=86400"
        }
      });
    }

    if (pathname === "/privacy" || pathname === "/privacy/") return htmlResponse(PRIVACY_HTML, DOC_CSP);
    if (pathname === "/terms" || pathname === "/terms/") return htmlResponse(TERMS_HTML, DOC_CSP);

    return new Response("Not found", { status: 404 });
  }
};
