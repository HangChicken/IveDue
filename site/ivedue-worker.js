/**
 * Cloudflare Worker for https://ivedue.hangchicken.com
 * Routes:
 *   GET /          -> IveDue product showcase, interactive 4-view workspace & FAQ
 *   GET /demo.js   -> Interactive workspace & tour tabs logic (strict CSP `script-src 'self'`)
 *   GET /icon.svg  -> Crisp vector app icon for Chrome Omnibox & tabs
 *   GET /privacy   -> Chrome Web Store compliant Privacy Policy
 *   GET /terms     -> Lightweight student-friendly Terms of Use
 */

const APP_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="6" fill="#0f5c4d"/><rect x="6.5" y="6.2" width="11" height="2.1" rx="1.05" fill="#a7f3d0"/><path d="M7.5 13.2l3 3 6-6.2" fill="none" stroke="#ffffff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const INLINE_BRAND_SVG = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="6" fill="currentColor"/><rect x="6.5" y="6.2" width="11" height="2.1" rx="1.05" fill="#a7f3d0"/><path d="M7.5 13.2l3 3 6-6.2" fill="none" stroke="#ffffff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const CHROME_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0C8.21 0 4.831 1.757 2.632 4.501l3.953 6.848A5.454 5.454 0 0 1 12 6.545h10.691A12 12 0 0 0 12 0zM1.931 5.47A11.943 11.943 0 0 0 0 12c0 6.012 4.42 10.991 10.189 11.864l3.953-6.847a5.45 5.45 0 0 1-6.827-2.277L1.931 5.47zm14.835 4.318A5.453 5.453 0 0 1 13.91 17.455l5.345 9.258A12 12 0 0 0 24 12c0-.663-.054-1.314-.158-1.947H16.766v-.265zM12 7.636a4.364 4.364 0 1 0 0 8.728 4.364 4.364 0 0 0 0-8.728z"/></svg>`;

const STRUCTURED_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "IveDue",
      alternateName: [
        "Ivey Canvas Due Tracker",
        "Ivey Grade Tracker",
        "learn.ivey.ca Chrome Extension"
      ],
      applicationCategory: "EducationalApplication",
      operatingSystem: "Chrome, Chromium (macOS, Windows, Linux)",
      url: "https://ivedue.hangchicken.com/",
      description:
        "Free Ivey Canvas due tracker, weighted & points grade calculator, and Session #N hub for learn.ivey.ca. Track assignments & exams, clear group Missing badges, and preview grades locally.",
      keywords:
        "IveDue, ivey due tracker, ivey canvas extension, learn.ivey.ca tracker, ivey grade calculator, western ivey canvas, canvas deadline tracker",
      audience: {
        "@type": "EducationalAudience",
        educationalRole: "student",
        audienceType: "Ivey Business School students"
      },
      featureList: [
        "Unified learn.ivey.ca assignment, quiz, and exam timeline & monthly calendar",
        "Direct jumps to Session #N modules, Prep/Post Work, and Session Summary LTI",
        "Weighted & points-based grade tracker with Smart Ungraded standing and What-If simulator",
        "One-click local check-off for team submissions stuck as Missing",
        "Unified Grades, DDL updates, Announcements, and Canvas Inbox feed"
      ],
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      author: { "@type": "Person", name: "Steve Jin", url: "https://hangchicken.com" }
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "What is IveDue — a due tracker, grade tracker, or session hub?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "All four in one free Chrome extension for learn.ivey.ca: an assignment & exam timeline, a direct Session #N coursework hub, a Smart Ungraded grade & What-If tracker, and a unified Updates feed."
          }
        },
        {
          "@type": "Question",
          name: "Does IveDue ever see my Western/Ivey password or Duo 2FA?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Never. IveDue runs 100% inside your local Chrome browser and uses your existing signed-in learn.ivey.ca session solely to make direct read-only requests to Canvas. Nothing passes through external servers."
          }
        },
        {
          "@type": "Question",
          name: "Why does Canvas still show Missing after my teammate uploaded our group report?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "When a course assignment isn’t linked to a Canvas Group Set, only the student who uploaded the file turns green while teammates stay marked Missing. Check it off once in IveDue and your local override stays cleared across syncs."
          }
        },
        {
          "@type": "Question",
          name: "How are course grades calculated when finals or contribution aren’t graded yet?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "IveDue uses Smart Ungraded standing across both weighted syllabus groups and 100-point Ivey courses — pending finals don’t drag down your current percentage, and you can type local What-If scores on any item."
          }
        },
        {
          "@type": "Question",
          name: "Is IveDue free, and which browsers does it work in?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Completely free and open source under the MIT License, with zero ads or telemetry. Works in Google Chrome, Arc, Brave, and Microsoft Edge."
          }
        }
      ]
    }
  ]
});

const DEMO_JS = `(() => {
  const root = document.documentElement;
  const saved = localStorage.getItem("ivedue-theme");
  if (saved === "dark" || saved === "light") root.dataset.theme = saved;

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

  const modal = document.getElementById("install-modal");
  document.querySelectorAll("[data-open-install]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (modal && modal.showModal) modal.showModal();
    });
  });
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-close-install]")) modal.close();
    });
  }

  // Interactive Hero Workspace (01 Dues / 02 Session #10 / 03 Grades / 04 Updates)
  const dues = [
    {
      id: "dt-handbook",
      course: "9047-2 DT",
      slot: "0",
      title: "DIGITAL LEADERSHIP HANDBOOK",
      meta: "Today · 11:59 PM · 35 pts",
      jump: "Open ↗",
      isGroup: true,
      missing: true,
      checked: false
    },
    {
      id: "de1-memo",
      course: "9073-1 DE1",
      slot: "1",
      title: "CLOUD ANALYTICS CASE MEMO",
      meta: "Tomorrow · 11:59 PM · 20 pts",
      jump: "Open ↗",
      isNew: true,
      checked: false
    },
    {
      id: "dt-exam",
      course: "9047-2 DT",
      slot: "0",
      title: "9047-2 Final Exam",
      meta: "Thu, Dec 3 · 2:00 – 5:00 PM · Rm 1340",
      jump: "Calendar ↗",
      kind: "exam",
      checked: false
    },
    {
      id: "ief-s10",
      course: "9084-2 IEF",
      slot: "2",
      title: "9084-Ivey Essentials Finance (Session 10)",
      meta: "Mon, Nov 30 · 9:40 – 11:00 AM · 1340",
      jump: "Session #10 ↗",
      kind: "class",
      checked: false
    }
  ];

  let heroTab = "dues";
  let whatIfExam = "";
  const demoBody = document.getElementById("demo-body");
  const urgentPill = document.getElementById("demo-urgent-pill");

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function renderHeroWorkspace() {
    if (!demoBody) return;
    const urgentCount = dues.filter((d) => !d.checked && d.kind !== "class").length;
    const hasMissing = dues.some((d) => d.missing && !d.checked);
    if (urgentPill) {
      urgentPill.textContent = urgentCount ? urgentCount + " due soon" : "All clear";
      urgentPill.className = "pill" + (hasMissing ? " pill-danger" : "");
    }

    document.querySelectorAll("[data-hero-tab]").forEach((btn) => {
      const on = btn.getAttribute("data-hero-tab") === heroTab;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });

    demoBody.textContent = "";

    if (heroTab === "dues") {
      dues.forEach((it) => {
        const card = el(
          "div",
          "d-card" +
            (it.checked ? " is-done" : "") +
            (it.missing && !it.checked ? " is-overdue" : "") +
            (it.kind === "exam" && !it.checked ? " is-exam" : "") +
            (it.kind === "class" && !it.checked ? " is-class" : "")
        );
        const row = el("div", "d-row");
        const chk = el("button", "d-chk" + (it.checked ? " checked" : ""), it.checked ? "✓" : "");
        chk.type = "button";
        chk.setAttribute("aria-label", "Check off " + it.title);
        chk.addEventListener("click", () => {
          it.checked = !it.checked;
          renderHeroWorkspace();
        });

        const main = el("div", "d-main");
        const top = el("div", "d-top");
        top.appendChild(el("span", "c-chip slot-" + it.slot, it.course));
        if (it.kind === "exam") top.appendChild(el("span", "bdg bdg-exam", "Exam"));
        if (it.kind === "class") top.appendChild(el("span", "bdg bdg-subtle", "Class"));
        if (it.isGroup) top.appendChild(el("span", "bdg", "Group"));
        if (it.missing && !it.checked) top.appendChild(el("span", "bdg bdg-danger", "Missing"));
        if (it.missing && it.checked) top.appendChild(el("span", "bdg bdg-ok", "Checked off"));
        if (it.isNew && !it.checked) top.appendChild(el("span", "bdg bdg-ok", "New"));

        main.append(top, el("div", "d-title", it.title), el("div", "d-meta", it.meta));
        row.append(chk, main, el("span", "d-jump", it.jump));
        card.appendChild(row);
        demoBody.appendChild(card);
      });
      return;
    }

    if (heroTab === "session") {
      const box = el("div", "d-session-card");
      const top = el("div", "d-top");
      top.append(el("span", "c-chip slot-2", "9084-2 IEF"), el("span", "bdg bdg-subtle", "Class"), el("span", "bdg bdg-ok", "Matched #context_module"));
      box.append(
        top,
        el("div", "d-title", "9084-Ivey Essentials Finance (Session 10)"),
        el("div", "d-sub", "Capital Structure & WACC in Practice"),
        el("div", "d-meta", "Mon, Nov 30 · 9:40 – 11:00 AM · Room 1340")
      );
      const mod = el("div", "d-mod-box");
      mod.appendChild(el("div", "d-mod-head", "SESSION #10 COURSEWORK"));
      [
        ["Prep Work", null],
        ["Lecture Note: Cost of Capital & WACC", "Page ↗"],
        ["Case: Teletech Corp. (A)", "File ↗"],
        ["Post Work", null],
        ["Progress Check Questions 5 (Session 10)", "Quiz ↗"]
      ].forEach(([label, kind]) => {
        if (!kind) {
          mod.appendChild(el("div", "d-mod-sec", label));
        } else {
          const item = el("div", "d-mod-row");
          item.append(el("span", "", "↗ " + label), el("span", "d-mod-tag", kind));
          mod.appendChild(item);
        }
      });
      box.appendChild(mod);
      demoBody.appendChild(box);
      return;
    }

    if (heroTab === "grades") {
      const baseEarned = 32 + 27; // 59 / 65 graded pts = 90.8%
      const basePoss = 65;
      const parsed = whatIfExam.trim() === "" ? null : Number(whatIfExam);
      const validWi = parsed !== null && Number.isFinite(parsed) && parsed >= 0 && parsed <= 35;
      const pct = validWi ? ((baseEarned + parsed) / 100) * 100 : (baseEarned / basePoss) * 100;

      const wrap = el("div", "d-grade-box");
      const head = el("div", "d-grade-head");
      const left = el("div", "");
      const top = el("div", "d-top");
      top.appendChild(el("span", "c-chip slot-0", "9047-2 DT"));
      if (validWi) top.appendChild(el("span", "bdg bdg-warn", "What-If"));
      left.append(
        top,
        el("div", "d-title", "9047 · Digital Transformation"),
        el("div", "d-meta", validWi ? "100 / 100 pts simulated" : "59 / 65 pts graded · Smart Ungraded")
      );
      head.append(left, el("div", "d-pct" + (validWi ? " is-wi" : ""), pct.toFixed(1) + "%"));
      wrap.appendChild(head);

      const rows = el("div", "d-grade-rows");
      [
        ["Case Memo 1", "32 / 35"],
        ["Class Contribution", "27 / 30"]
      ].forEach(([name, sc]) => {
        const r = el("div", "d-grade-r");
        r.append(el("span", "", name), el("span", "d-mono", sc));
        rows.appendChild(r);
      });

      const wiRow = el("div", "d-grade-r is-wi-row");
      wiRow.appendChild(el("span", "", "Final Exam (Try What-If →)"));
      const inpWrap = el("label", "d-wi-label");
      const inp = el("input", "d-wi-inp");
      inp.type = "number";
      inp.min = "0";
      inp.max = "35";
      inp.placeholder = "—";
      inp.value = whatIfExam;
      inp.addEventListener("input", (e) => {
        whatIfExam = e.target.value;
        renderHeroWorkspace();
        const nextInp = demoBody.querySelector(".d-wi-inp");
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(whatIfExam.length, whatIfExam.length); } catch {}
        }
      });
      inpWrap.append(inp, el("span", "d-mono", "/ 35"));
      wiRow.appendChild(inpWrap);
      rows.appendChild(wiRow);
      wrap.appendChild(rows);
      demoBody.appendChild(wrap);
      return;
    }

    // 04 Updates
    [
      ["9084-2 IEF", "slot-2", "Grade", "bdg-ok", "Case Analysis 1 · 18.5 / 20", "“Strong valuation & WACC sensitivity table.”"],
      ["9073-1 DE1", "slot-1", "DDL", "bdg-warn", "DE1 Extended to Dec 11 · 11:55 PM", "Deadline extended by two weeks across all modules."],
      ["9047-2 DT", "slot-0", "Inbox", "bdg-ok", "Learning Team 4 · Final Deck", "Uploaded latest handbook slides to shared folder."]
    ].forEach(([course, slot, tag, cls, title, desc]) => {
      const c = el("div", "d-upd-card");
      const top = el("div", "d-top");
      top.append(el("span", "c-chip " + slot, course), el("span", "bdg " + cls, tag));
      c.append(top, el("div", "d-title", title), el("div", "d-meta", desc));
      demoBody.appendChild(c);
    });
  }

  document.querySelectorAll("[data-hero-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      heroTab = btn.getAttribute("data-hero-tab");
      renderHeroWorkspace();
    });
  });

  // Inside the Extension Tour Tabs
  document.querySelectorAll("[data-tour-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tour-tab");
      document.querySelectorAll("[data-tour-tab]").forEach((b) => {
        const active = b.getAttribute("data-tour-tab") === target;
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      document.querySelectorAll("[data-tour-panel]").forEach((p) => {
        p.hidden = p.getAttribute("data-tour-panel") !== target;
      });
    });
  });

  renderHeroWorkspace();
})();
`;

const HOME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>IveDue — Free Ivey Canvas Due Tracker, Grade Tracker &amp; Session Hub</title>
  <meta name="description" content="Free Ivey Canvas due tracker, weighted &amp; points grade calculator, and Session #N coursework hub for learn.ivey.ca. Track assignments &amp; exams, clear group Missing badges, and preview grades locally." />
  <meta name="application-name" content="IveDue" />
  <meta name="author" content="Steve Jin" />
  <meta name="keywords" content="IveDue, ivey due tracker, ivey grade tracker, learn.ivey.ca extension, ivey canvas calendar, western ivey student tools, canvas due date tracker" />
  <meta name="robots" content="index, follow" />
  <meta name="googlebot" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta name="color-scheme" content="light dark" />
  <link rel="canonical" href="https://ivedue.hangchicken.com/" />
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/icon.svg" />
  <meta property="og:title" content="IveDue — Free Ivey Canvas Due Tracker, Grade Tracker &amp; Session Hub" />
  <meta property="og:description" content="Every learn.ivey.ca assignment, exam, Session #N reading, and gradebook standing in one private Chrome workspace." />
  <meta property="og:url" content="https://ivedue.hangchicken.com/" />
  <meta property="og:site_name" content="IveDue" />
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="IveDue — Free Ivey Canvas Due Tracker, Grade Tracker &amp; Session Hub" />
  <meta name="twitter:description" content="Every learn.ivey.ca assignment, exam, Session #N reading, and gradebook standing in one private Chrome workspace." />
  <script type="application/ld+json">${STRUCTURED_DATA}</script>
  <style>
    :root {
      --bg: #fcfbf8;
      --surface: #ffffff;
      --surface-muted: #f4f3ee;
      --surface-tint: #eaf4f1;
      --ink: #161817;
      --muted: #5a5e5a;
      --faint: #898e89;
      --line: #e5e4dc;
      --line-tint: #b8ddd3;
      --brand: #0f5c4d;
      --brand-hover: #0b473b;
      --brand-ink: #ffffff;
      --accent-text: #0c5446;
      --danger: #b42318;
      --danger-soft: #fdf0ef;
      --warn: #9a5a00;
      --warn-soft: #fdf5e8;
      --exam: #b45309;
      --exam-soft: #fef3c7;
      --shadow-sm: 0 1px 2px rgba(16, 20, 18, 0.05);
      --shadow-xl: 0 1px 3px rgba(16, 20, 18, 0.05), 0 22px 48px -14px rgba(15, 36, 30, 0.12);
      --font: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
      --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      color-scheme: light;
    }
    :root[data-theme="dark"] {
      --bg: #111312;
      --surface: #181b19;
      --surface-muted: #202422;
      --surface-tint: rgba(79, 184, 161, 0.12);
      --ink: #f1f3f1;
      --muted: #a2aaa5;
      --faint: #6d7570;
      --line: #2a2f2c;
      --line-tint: rgba(79, 184, 161, 0.32);
      --brand: #4fb8a1;
      --brand-hover: #67c7b1;
      --brand-ink: #09201b;
      --accent-text: #7ad3be;
      --danger: #f07167;
      --danger-soft: #3a1d1b;
      --warn: #e0a33e;
      --warn-soft: #33281a;
      --exam: #f59e0b;
      --exam-soft: #332510;
      --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
      --shadow-xl: 0 2px 6px rgba(0, 0, 0, 0.45), 0 24px 54px -14px rgba(0, 0, 0, 0.7);
      color-scheme: dark;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #111312; --surface: #181b19; --surface-muted: #202422; --surface-tint: rgba(79, 184, 161, 0.12);
        --ink: #f1f3f1; --muted: #a2aaa5; --faint: #6d7570; --line: #2a2f2c; --line-tint: rgba(79, 184, 161, 0.32);
        --brand: #4fb8a1; --brand-hover: #67c7b1; --brand-ink: #09201b; --accent-text: #7ad3be;
        --danger: #f07167; --danger-soft: #3a1d1b; --warn: #e0a33e; --warn-soft: #33281a;
        --exam: #f59e0b; --exam-soft: #332510;
        --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
        --shadow-xl: 0 2px 6px rgba(0, 0, 0, 0.45), 0 24px 54px -14px rgba(0, 0, 0, 0.7);
        color-scheme: dark;
      }
    }

    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0; min-height: 100vh; display: flex; flex-direction: column;
      font-family: var(--font); background-color: var(--bg); color: var(--ink); line-height: 1.55;
      background-image:
        radial-gradient(75% 50% at 14% -4%, color-mix(in srgb, var(--brand) 12%, transparent), transparent 60%),
        radial-gradient(60% 45% at 88% 6%, color-mix(in srgb, var(--brand) 8%, transparent), transparent 60%);
      -webkit-font-smoothing: antialiased;
    }
    a { color: var(--accent-text); text-decoration: none; }
    button { font: inherit; color: inherit; cursor: pointer; }
    .wrap { max-width: 1100px; width: 100%; margin: 0 auto; padding: 0 24px; }

    /* Sticky Header */
    .nav {
      position: sticky; top: 0; z-index: 40; border-bottom: 1px solid var(--line);
      background: color-mix(in srgb, var(--bg) 84%, transparent); backdrop-filter: blur(12px);
    }
    .nav-in { display: flex; align-items: center; justify-content: space-between; height: 64px; gap: 16px; }
    .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 800; font-size: 16.5px; color: var(--ink); letter-spacing: -0.02em; }
    .brand svg { color: var(--brand); }
    .nav-links { display: flex; align-items: center; gap: 20px; font-size: 14px; font-weight: 500; }
    .nav-links a.nav-a { color: var(--muted); transition: color .15s ease; }
    .nav-links a.nav-a:hover { color: var(--ink); }
    .theme-btn {
      width: 34px; height: 34px; border-radius: 9px; border: 1px solid var(--line);
      background: var(--surface); display: grid; place-items: center; font-size: 14px;
    }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      padding: 10px 18px; border-radius: 12px; border: 1px solid var(--line);
      background: var(--surface); color: var(--ink); font-size: 14px; font-weight: 650;
      box-shadow: var(--shadow-sm); transition: background .15s ease, border-color .15s ease, transform .1s ease;
    }
    .btn:hover { background: var(--surface-muted); }
    .btn:active { transform: scale(.985); }
    .btn-lg { padding: 13px 22px; font-size: 15px; border-radius: 13px; }
    .btn-brand { background: var(--brand); border-color: var(--brand); color: var(--brand-ink); font-weight: 700; }
    .btn-brand:hover { background: var(--brand-hover); border-color: var(--brand-hover); }
    .btn-sm { padding: 7px 14px; font-size: 13.5px; border-radius: 9px; }

    main { flex: 1; padding: 44px 0 88px; }
    .stack { display: grid; gap: 88px; }

    /* Hero 12-Col */
    .hero-grid { display: grid; grid-template-columns: 7fr 5fr; align-items: center; gap: 44px; }
    .eyebrow {
      display: inline-flex; align-items: center; gap: 7px; padding: 5px 13px; border-radius: 999px;
      border: 1px solid var(--line-tint); background: var(--surface-tint);
      color: var(--accent-text); font-size: 12px; font-weight: 650;
    }
    h1 {
      margin: 18px 0 16px; font-size: clamp(2.35rem, 4.8vw, 3.55rem);
      line-height: 1.05; letter-spacing: -0.035em; font-weight: 820;
    }
    .hero-lead { margin: 0 0 20px; max-width: 560px; font-size: 16.5px; color: var(--muted); line-height: 1.6; }
    .num-pills { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
    .num-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
      border-radius: 9px; border: 1px solid var(--line); background: var(--surface);
      font-size: 12px; font-weight: 650; box-shadow: var(--shadow-sm);
    }
    .num-pill .n { font-family: var(--mono); color: var(--accent-text); font-weight: 700; }
    .cta-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    .trust-note { margin: 14px 0 0; font-size: 13px; color: var(--muted); }

    /* Interactive Workspace Card */
    .ws-card {
      border: 1px solid var(--line); border-radius: 18px; background: var(--surface);
      box-shadow: var(--shadow-xl); overflow: hidden; display: flex; flex-direction: column;
    }
    .ws-head {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 11px 14px; border-bottom: 1px solid var(--line); background: var(--surface-muted);
    }
    .ws-brand { display: inline-flex; align-items: center; gap: 7px; font-weight: 750; font-size: 13.5px; }
    .ws-brand svg { width: 18px; height: 18px; color: var(--brand); }
    .pill { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 650; background: var(--surface-tint); color: var(--accent-text); }
    .pill-danger { background: var(--danger-soft); color: var(--danger); }
    .tz-tag { font-family: var(--mono); font-size: 10.5px; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); }
    .ws-body { padding: 12px; min-height: 288px; display: grid; align-content: start; gap: 7px; background: var(--bg); }
    .ws-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-top: 1px solid var(--line); background: var(--surface); }
    .ws-tab {
      border: 0; border-right: 1px solid var(--line); background: transparent; padding: 9px 4px;
      text-align: center; transition: background .15s ease;
    }
    .ws-tab:last-child { border-right: 0; }
    .ws-tab:hover { background: var(--surface-muted); }
    .ws-tab .t-num { display: block; font-family: var(--mono); font-size: 10px; font-weight: 700; color: var(--faint); }
    .ws-tab .t-lbl { display: block; font-size: 11px; font-weight: 650; color: var(--muted); }
    .ws-tab.is-active { background: var(--surface-tint); }
    .ws-tab.is-active .t-num, .ws-tab.is-active .t-lbl { color: var(--accent-text); }

    /* Demo Cards inside Workspace */
    .d-card, .d-session-card, .d-grade-box, .d-upd-card {
      border: 1px solid var(--line); border-radius: 10px; background: var(--surface); padding: 9px 10px;
    }
    .d-card { padding: 0; overflow: hidden; }
    .d-card.is-overdue { border-left: 3px solid var(--danger); }
    .d-card.is-exam { border-left: 3px solid var(--exam); }
    .d-card.is-class { opacity: .9; }
    .d-card.is-done .d-title { text-decoration: line-through; color: var(--faint); }
    .d-row { display: flex; align-items: stretch; }
    .d-chk {
      width: 18px; height: 18px; margin: 11px 0 0 10px; border-radius: 5px;
      border: 1.5px solid var(--faint); background: var(--surface); font-size: 11px; font-weight: 700;
      display: grid; place-items: center; flex: none;
    }
    .d-chk.checked { background: var(--brand); border-color: var(--brand); color: var(--brand-ink); }
    .d-main { flex: 1; min-width: 0; padding: 8px 9px; display: grid; gap: 2px; }
    .d-top { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-bottom: 2px; }
    .c-chip { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 4px; }
    .slot-0 { background: rgba(15, 118, 110, .14); color: var(--accent-text); }
    .slot-1 { background: rgba(79, 70, 229, .14); color: #6366f1; }
    .slot-2 { background: rgba(180, 83, 9, .15); color: #d97706; }
    .bdg { font-size: 10px; font-weight: 650; padding: 1px 5px; border-radius: 4px; background: var(--surface-muted); color: var(--muted); border: 1px solid var(--line); }
    .bdg-danger { background: var(--danger-soft); color: var(--danger); border-color: transparent; }
    .bdg-ok { background: var(--surface-tint); color: var(--accent-text); border-color: transparent; }
    .bdg-warn { background: var(--warn-soft); color: var(--warn); border-color: transparent; }
    .bdg-exam { background: var(--exam-soft); color: var(--exam); border-color: transparent; }
    .bdg-subtle { background: transparent; color: var(--faint); }
    .d-title { font-size: 12.5px; font-weight: 650; line-height: 1.3; }
    .d-sub { font-size: 11.5px; color: var(--accent-text); font-weight: 550; }
    .d-meta { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .d-jump { display: flex; align-items: center; padding: 0 10px; border-left: 1px solid var(--line); font-size: 11px; font-weight: 650; color: var(--accent-text); white-space: nowrap; }

    .d-mod-box { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--surface-muted); border: 1px solid var(--line); display: grid; gap: 4px; }
    .d-mod-head { font-size: 10px; font-weight: 700; letter-spacing: .04em; color: var(--faint); }
    .d-mod-sec { font-size: 10.5px; font-weight: 700; color: var(--muted); margin-top: 3px; }
    .d-mod-row { display: flex; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--accent-text); font-weight: 550; }
    .d-mod-tag { color: var(--faint); font-size: 10.5px; }

    .d-grade-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
    .d-pct { font-size: 20px; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
    .d-pct.is-wi { color: var(--warn); }
    .d-grade-rows { margin-top: 8px; display: grid; gap: 5px; font-size: 12px; }
    .d-grade-r { display: flex; justify-content: space-between; align-items: center; padding: 4px 6px; border-radius: 6px; }
    .d-grade-r.is-wi-row { background: var(--surface-tint); border: 1px dashed var(--line-tint); }
    .d-mono { font-family: var(--mono); font-size: 11.5px; color: var(--muted); }
    .d-wi-label { display: inline-flex; align-items: center; gap: 4px; }
    .d-wi-inp { width: 48px; height: 24px; border: 1px solid var(--line-tint); border-radius: 5px; background: var(--surface); color: var(--ink); text-align: right; padding: 0 5px; font-family: var(--mono); font-size: 12px; }

    /* Section Headings */
    .sec-intro { max-width: 660px; margin-bottom: 28px; }
    .kicker { margin: 0 0 6px; font-size: 11.5px; font-weight: 750; text-transform: uppercase; letter-spacing: 0.07em; color: var(--accent-text); }
    .sec-intro h2 { margin: 0 0 10px; font-size: clamp(1.7rem, 3.2vw, 2.3rem); letter-spacing: -0.025em; font-weight: 800; line-height: 1.15; }
    .sec-intro p { margin: 0; font-size: 15.5px; color: var(--muted); }

    /* Tour Tabs */
    .tour-tabs { display: flex; overflow-x: auto; gap: 6px; border-bottom: 1px solid var(--line); margin-bottom: 20px; }
    .tour-tab {
      position: relative; border: 0; background: transparent; padding: 11px 16px;
      font-size: 14px; font-weight: 650; color: var(--muted); white-space: nowrap;
    }
    .tour-tab:hover { color: var(--ink); }
    .tour-tab[aria-selected="true"] { color: var(--ink); }
    .tour-tab[aria-selected="true"]::after {
      content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: var(--accent-text);
    }
    .tour-card {
      border: 1px solid var(--line); border-radius: 18px; background: var(--surface);
      padding: 24px 28px; box-shadow: var(--shadow-sm); display: grid; gap: 16px;
    }
    .tour-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 10px; }
    .tour-head h3 { margin: 0; font-size: 18px; font-weight: 750; letter-spacing: -0.015em; }
    .tour-head p { margin: 0; font-size: 14px; color: var(--muted); max-width: 600px; }
    .tour-highlights { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .tour-hl { padding: 14px 16px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface-muted); }
    .tour-hl strong { display: block; font-size: 13.5px; margin-bottom: 3px; }
    .tour-hl span { font-size: 12.5px; color: var(--muted); }

    /* 6-Card Capabilities Grid */
    .cap-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
    .cap-card {
      border: 1px solid var(--line); border-radius: 16px; background: var(--surface);
      padding: 22px 24px; transition: border-color .15s ease;
    }
    .cap-card:hover { border-color: var(--line-tint); }
    .cap-ic {
      width: 40px; height: 40px; border-radius: 11px; border: 1px solid var(--line-tint);
      background: var(--surface-tint); color: var(--accent-text); display: grid; place-items: center; margin-bottom: 14px;
    }
    .cap-card h3 { margin: 0 0 6px; font-size: 16.5px; font-weight: 750; letter-spacing: -0.01em; }
    .cap-card p { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.55; }

    /* Setup + Privacy Flow 2-Col */
    .split-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; }
    .box-card { border: 1px solid var(--line); border-radius: 18px; background: var(--surface); padding: 28px; display: flex; flex-direction: column; justify-content: space-between; gap: 20px; }
    .box-card h2 { margin: 4px 0 4px; font-size: 23px; font-weight: 800; letter-spacing: -0.02em; }
    .step-list { display: grid; gap: 12px; }
    .step-row {
      display: flex; align-items: flex-start; gap: 14px; padding: 14px 16px;
      border-radius: 13px; border: 1px solid var(--line); background: var(--surface-muted);
    }
    .step-row.is-tint { background: var(--surface-tint); border-color: var(--line-tint); }
    .step-num {
      width: 32px; height: 32px; border-radius: 9px; border: 1px solid var(--line-tint);
      background: var(--surface-tint); color: var(--accent-text); font-family: var(--mono);
      font-size: 12px; font-weight: 750; display: grid; place-items: center; flex: none;
    }
    .step-row h3 { margin: 0 0 2px; font-size: 14px; font-weight: 700; }
    .step-row p { margin: 0; font-size: 13px; color: var(--muted); }
    .no-srv-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; border-radius: 999px;
      border: 1px solid var(--line-tint); background: var(--surface-tint); color: var(--accent-text);
      font-size: 12px; font-weight: 650;
    }

    /* FAQ 2-Col Accordion */
    .faq-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; }
    details.faq-item {
      border: 1px solid var(--line); border-radius: 16px; background: var(--surface);
      padding: 18px 20px; transition: border-color .15s ease;
    }
    details.faq-item[open] { border-color: var(--line-tint); }
    details.faq-item summary {
      list-style: none; display: flex; align-items: flex-start; justify-content: space-between;
      gap: 14px; cursor: pointer; font-size: 15px; font-weight: 700;
    }
    details.faq-item summary::-webkit-details-marker { display: none; }
    .faq-chev { flex: none; margin-top: 3px; color: var(--muted); transition: transform .15s ease; }
    details.faq-item[open] .faq-chev { transform: rotate(180deg); }
    details.faq-item p { margin: 10px 0 0; font-size: 14px; color: var(--muted); line-height: 1.6; }

    /* Bottom Callout */
    .cta-banner {
      border: 1px solid var(--line-tint); border-radius: 24px; background: var(--surface-tint);
      padding: 36px 40px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px;
    }
    .cta-banner-left { display: flex; align-items: center; gap: 20px; max-width: 620px; }
    .cta-icon {
      width: 64px; height: 64px; border-radius: 16px; background: var(--surface); border: 1px solid var(--line-tint);
      display: grid; place-items: center; flex: none; color: var(--brand); box-shadow: var(--shadow-sm);
    }
    .cta-banner h2 { margin: 0 0 6px; font-size: 26px; font-weight: 800; letter-spacing: -0.02em; }
    .cta-banner p { margin: 0; font-size: 14.5px; color: var(--muted); }

    /* Footer */
    footer { border-top: 1px solid var(--line); background: color-mix(in srgb, var(--surface) 75%, transparent); padding: 28px 0; font-size: 13.5px; color: var(--muted); }
    .foot-in { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; }
    .foot-links { display: flex; flex-wrap: wrap; gap: 18px; }
    .foot-links a { color: var(--muted); }
    .foot-links a:hover { color: var(--ink); }

    /* Modal */
    dialog {
      border: 1px solid var(--line); border-radius: 16px; padding: 24px 26px; max-width: 440px; width: 92vw;
      background: var(--surface); color: var(--ink); box-shadow: var(--shadow-xl);
    }
    dialog::backdrop { background: rgba(0, 0, 0, .45); backdrop-filter: blur(3px); }
    dialog h3 { margin: 0 0 8px; font-size: 18px; }
    dialog p, dialog ol { font-size: 14px; color: var(--muted); }
    dialog ol { padding-left: 20px; margin: 10px 0 18px; }
    dialog code { font-family: var(--mono); font-size: 12.5px; background: var(--surface-muted); padding: 1px 5px; border-radius: 4px; color: var(--ink); }

    @media (max-width: 920px) {
      .hero-grid { grid-template-columns: 1fr; }
      .cap-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .split-2, .faq-grid, .tour-highlights { grid-template-columns: 1fr; }
    }
    @media (max-width: 620px) {
      .cap-grid { grid-template-columns: 1fr; }
      .nav-links .hide-sm { display: none; }
      .cta-banner { padding: 26px 24px; }
      .cta-banner-left { flex-direction: column; align-items: flex-start; }
    }
  </style>
</head>
<body>
  <header class="nav">
    <nav class="wrap nav-in" aria-label="IveDue primary navigation">
      <a class="brand" href="/">${INLINE_BRAND_SVG}<span>IveDue</span></a>
      <div class="nav-links">
        <a class="nav-a hide-sm" href="#tour">Workspace</a>
        <a class="nav-a hide-sm" href="#features">Features</a>
        <a class="nav-a hide-sm" href="#faq">FAQ</a>
        <a class="nav-a hide-sm" href="/privacy">Privacy</a>
        <button id="theme-btn" class="theme-btn" type="button" aria-label="Toggle theme" title="Light / Dark">◐</button>
        <button type="button" class="btn btn-brand btn-sm" data-open-install>${CHROME_SVG}<span>Add to Chrome</span></button>
      </div>
    </nav>
  </header>

  <main>
    <div class="wrap stack">
      <!-- Hero -->
      <section class="hero-grid">
        <div>
          <span class="eyebrow">✦ Free Ivey Canvas Due &amp; Grade Tracker · Chrome Extension</span>
          <h1>Never miss an Ivey deadline again.</h1>
          <p class="hero-lead">Unify your <code>learn.ivey.ca</code> assignments, exams, Session #N coursework, and weighted gradebooks into one calm, instant workspace.</p>
          <div class="num-pills">
            <span class="num-pill"><span class="n">01</span><span>Dues</span></span>
            <span class="num-pill"><span class="n">02</span><span>Session Hub</span></span>
            <span class="num-pill"><span class="n">03</span><span>Grades</span></span>
            <span class="num-pill"><span class="n">04</span><span>Updates</span></span>
          </div>
          <div class="cta-row">
            <button type="button" class="btn btn-brand btn-lg" data-open-install>${CHROME_SVG}<span>Add to Chrome — It’s Free</span></button>
            <a class="btn btn-lg" href="https://github.com/HangChicken/IveDue" target="_blank" rel="noopener noreferrer"><span>View on GitHub ↗</span></a>
          </div>
          <p class="trust-note">100% Local &amp; Private · Read-Only Canvas API · Zero telemetry</p>
        </div>

        <div class="ws-card" aria-label="Interactive IveDue workspace preview">
          <div class="ws-head">
            <span class="ws-brand">${INLINE_BRAND_SVG}<span>IveDue</span></span>
            <div style="display:flex;align-items:center;gap:6px">
              <span id="demo-urgent-pill" class="pill pill-danger">3 due soon</span>
              <span class="tz-tag" title="Locked to America/Toronto">EST</span>
            </div>
          </div>
          <div id="demo-body" class="ws-body"></div>
          <div class="ws-tabs" role="tablist" aria-label="Preview views">
            <button type="button" class="ws-tab is-active" role="tab" data-hero-tab="dues" aria-selected="true">
              <span class="t-num">01</span><span class="t-lbl">Dues</span>
            </button>
            <button type="button" class="ws-tab" role="tab" data-hero-tab="session" aria-selected="false">
              <span class="t-num">02</span><span class="t-lbl">Session #10</span>
            </button>
            <button type="button" class="ws-tab" role="tab" data-hero-tab="grades" aria-selected="false">
              <span class="t-num">03</span><span class="t-lbl">Grades</span>
            </button>
            <button type="button" class="ws-tab" role="tab" data-hero-tab="updates" aria-selected="false">
              <span class="t-num">04</span><span class="t-lbl">Updates</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Inside the Extension Tour -->
      <section id="tour">
        <div class="sec-intro">
          <p class="kicker">Inside the Extension</p>
          <h2>Everything Canvas scatters, in one clean workspace.</h2>
          <p>Switch effortlessly between your upcoming deadlines, Session #N reading lists, Smart Ungraded standing, and live course updates.</p>
        </div>
        <div class="tour-tabs" role="tablist" aria-label="Workspace tour">
          <button type="button" class="tour-tab" role="tab" data-tour-tab="t-dues" aria-selected="true">Dues &amp; Calendar</button>
          <button type="button" class="tour-tab" role="tab" data-tour-tab="t-grades" aria-selected="false">Grades &amp; What-If</button>
          <button type="button" class="tour-tab" role="tab" data-tour-tab="t-sessions" aria-selected="false">Session #N Hub</button>
          <button type="button" class="tour-tab" role="tab" data-tour-tab="t-updates" aria-selected="false">Updates &amp; .ics</button>
        </div>

        <div data-tour-panel="t-dues" class="tour-card">
          <div class="tour-head">
            <h3>All your deadlines. One timeline.</h3>
            <p>Every graded hand-in, quiz, and exam sorted across Agenda and Month Calendar views — with routine lectures neatly separated from urgent badge counts.</p>
          </div>
          <div class="tour-highlights">
            <div class="tour-hl"><strong>Exam vs. Class Separation</strong><span>Final exams stand out in warm amber while routine lectures never inflate your toolbar badge.</span></div>
            <div class="tour-hl"><strong>1-Click Group Check-Off</strong><span>Clear team submissions stuck as red “Missing” locally — atomic state ensures they never bounce back.</span></div>
            <div class="tour-hl"><strong>Instant Search (<code>/</code>)</strong><span>Press <code>/</code> to filter across every course, room number, session topic, or assignment in milliseconds.</span></div>
          </div>
        </div>

        <div data-tour-panel="t-grades" class="tour-card" hidden>
          <div class="tour-head">
            <h3>True standing. Zero panic.</h3>
            <p>Supports both weighted syllabus categories and 100-point Ivey courses — with Smart Ungraded math and classroom privacy mode.</p>
          </div>
          <div class="tour-highlights">
            <div class="tour-hl"><strong>Smart Ungraded Standing</strong><span>Pending 35-point finals or participation grades never drag a 91% standing down to 32%.</span></div>
            <div class="tour-hl"><strong>Live What-If Simulator</strong><span>Type a hypothetical score on any upcoming memo or exam to preview your exact course outcome.</span></div>
            <div class="tour-hl"><strong>Classroom Privacy Mask</strong><span>One click masks numeric percentages (<code>•••%</code>) when opening IveDue in an amphitheatre.</span></div>
          </div>
        </div>

        <div data-tour-panel="t-sessions" class="tour-card" hidden>
          <div class="tour-head">
            <h3>Straight to Session #10. Zero detours.</h3>
            <p>Canvas calendar events usually trap you in a modal telling you to “go to Modules.” IveDue maps each session straight to its real materials.</p>
          </div>
          <div class="tour-highlights">
            <div class="tour-hl"><strong>Anchor Deep-Links</strong><span>Jumps straight to <code>#context_module</code> for that exact Session #N, or directly to Session Summary LTI.</span></div>
            <div class="tour-hl"><strong>Inline Prep &amp; Post Work</strong><span>Expand any class card to click straight into that day’s cases, slides, and progress checks.</span></div>
            <div class="tour-hl"><strong>Room &amp; Time Range</strong><span>Shows exact start–end times and amphitheatre room numbers right on the collapsed card.</span></div>
          </div>
        </div>

        <div data-tour-panel="t-updates" class="tour-card" hidden>
          <div class="tour-head">
            <h3>Every shift surfaced. Zero surprises.</h3>
            <p>Catch deadline extensions, newly posted grades, professor comments, and Canvas Inbox messages right from the toolbar popup.</p>
          </div>
          <div class="tour-highlights">
            <div class="tour-hl"><strong>Unified Updates Feed</strong><span>Merges Announcements, Grade postings, DDL changes, and Inbox messages with zero duplicates.</span></div>
            <div class="tour-hl"><strong>1-Click .ics Export</strong><span>Export open deadlines and exams to Apple Calendar, Google Calendar, Notion, or Outlook.</span></div>
            <div class="tour-hl"><strong>Locked to Toronto Time</strong><span>Travelling across time zones? <code>11:59 PM</code> deadlines stay anchored to the right Eastern calendar day.</span></div>
          </div>
        </div>
      </section>

      <!-- Capabilities Grid -->
      <section id="features">
        <div class="sec-intro">
          <p class="kicker">Capabilities</p>
          <h2>Built for how Ivey courses actually work</h2>
          <p>From learning-team hand-ins to custom Session Summary tools and 100-point syllabi — tailored around daily life on <code>learn.ivey.ca</code>.</p>
        </div>
        <div class="cap-grid">
          <article class="cap-card">
            <div class="cap-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg></div>
            <h3>Ivey Due &amp; Exam Calendar</h3>
            <p>Consolidates assignments, quizzes, and calendar-only exams into one Agenda or monthly grid — auto-muting Career and Community shells.</p>
          </article>
          <article class="cap-card">
            <div class="cap-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18M8 16v-5M13 16V7M18 16v-8"/></svg></div>
            <h3>Smart Grade &amp; What-If Tracker</h3>
            <p>Computes your real standing across weighted groups or total points, with instant local What-If score testing and one-click score masking.</p>
          </article>
          <article class="cap-card">
            <div class="cap-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h6v6M10 14L21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></div>
            <h3>Session #N &amp; LTI Deep-Links</h3>
            <p>Bypasses extra Canvas calendar popups to jump straight to Session #N modules, Prep/Post Work items, or Session Summary.</p>
          </article>
          <article class="cap-card">
            <div class="cap-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg></div>
            <h3>Group “Missing” Check-Off</h3>
            <p>Teammate uploaded the report? Check it off locally in one click so false red Canvas Missing badges disappear for good.</p>
          </article>
          <article class="cap-card">
            <div class="cap-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 10v4h3l7 4V6L7 10zM17.5 9.5a3.5 3.5 0 0 1 0 5"/></svg></div>
            <h3>Grades, DDL &amp; Inbox Updates</h3>
            <p>Surfaces new scores, professor feedback, deadline extensions, and Canvas Inbox messages right inside the toolbar popup.</p>
          </article>
          <article class="cap-card">
            <div class="cap-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
            <h3>100% Client-Side Privacy</h3>
            <p>Queries <code>learn.ivey.ca</code> read-only from your own browser. Zero external servers, zero passwords touched, zero tracking.</p>
          </article>
        </div>
      </section>

      <!-- Quick Setup + Privacy Data Flow -->
      <section class="split-2">
        <div class="box-card">
          <div>
            <p class="kicker">Quick Setup</p>
            <h2>Install in seconds</h2>
            <p style="margin:0 0 18px;font-size:14px;color:var(--muted)">No sign-up forms, no external accounts, and zero manual course entry.</p>
            <div class="step-list">
              <div class="step-row">
                <span class="step-num">01</span>
                <div>
                  <h3>Add the Chrome Extension</h3>
                  <p>Install from Chrome Web Store (or load unpacked from GitHub in 15 seconds while review completes).</p>
                </div>
              </div>
              <div class="step-row">
                <span class="step-num">02</span>
                <div>
                  <h3>Sign into learn.ivey.ca normally</h3>
                  <p>Log into Canvas as usual — IveDue never asks for or sees your Western/Ivey password or Duo 2FA.</p>
                </div>
              </div>
              <div class="step-row">
                <span class="step-num">03</span>
                <div>
                  <h3>Open from any tab in 0 ms</h3>
                  <p>Deadlines, Session #N readings, and grade standings stay cached locally right in your toolbar.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="box-card">
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:18px">
              <div>
                <p class="kicker">Privacy Architecture</p>
                <h2 style="margin-bottom:0">How your data flows</h2>
              </div>
              <span class="no-srv-pill">✓ No Backend</span>
            </div>
            <div class="step-list">
              <div class="step-row">
                <span class="step-num">1</span>
                <div>
                  <h3>Your Chrome Session</h3>
                  <p>Uses your existing logged-in Canvas cookie directly in-browser</p>
                </div>
              </div>
              <div class="step-row">
                <span class="step-num">2</span>
                <div>
                  <h3>Direct Read-Only Canvas API</h3>
                  <p><code>https://learn.ivey.ca/api/v1/*</code> (strictly GET only)</p>
                </div>
              </div>
              <div class="step-row is-tint">
                <span class="step-num">3</span>
                <div>
                  <h3>Local Browser Storage Only</h3>
                  <p>Zero passwords stored · Zero external servers · Zero analytics</p>
                </div>
              </div>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-top:14px;border-top:1px solid var(--line)">
            <span style="font-size:12.5px;color:var(--muted)">Sanitized locally via <a href="https://github.com/cure53/DOMPurify" target="_blank" rel="noopener noreferrer">DOMPurify</a></span>
            <a class="btn btn-sm" href="/privacy">Read Privacy Policy →</a>
          </div>
        </div>
      </section>

      <!-- FAQ -->
      <section id="faq">
        <div class="sec-intro">
          <p class="kicker">FAQ</p>
          <h2>Common questions</h2>
        </div>
        <div class="faq-grid">
          <details class="faq-item">
            <summary><span>What is IveDue — a due tracker, grade tracker, or session hub?</span><span class="faq-chev">▾</span></summary>
            <p>All four in one free Chrome extension for <code>learn.ivey.ca</code>: an assignment &amp; exam calendar, a Session #N coursework hub, a Smart Ungraded grade &amp; What-If calculator, and a unified course Updates feed.</p>
          </details>
          <details class="faq-item">
            <summary><span>Does IveDue ever see my Western/Ivey password or Duo 2FA?</span><span class="faq-chev">▾</span></summary>
            <p>Never. IveDue runs 100% locally inside Chrome and reuses your existing signed-in Canvas session solely to send read-only GET requests to <code>learn.ivey.ca</code>. Nothing ever leaves your device.</p>
          </details>
          <details class="faq-item">
            <summary><span>Why does Canvas still show “Missing” after my group submitted?</span><span class="faq-chev">▾</span></summary>
            <p>When a group assignment is set up without Canvas Group Sets, only the teammate who uploaded the file shows as submitted. Check it off once in IveDue — your local override stays cleared across syncs.</p>
          </details>
          <details class="faq-item">
            <summary><span>How are grades calculated when finals aren’t graded yet?</span><span class="faq-chev">▾</span></summary>
            <p>IveDue uses Smart Ungraded standing across both weighted syllabus groups and 100-point courses so ungraded finals don’t distort your current average, plus interactive What-If inputs to test future scores.</p>
          </details>
          <details class="faq-item">
            <summary><span>What happens to 11:59 PM deadlines when I travel?</span><span class="faq-chev">▾</span></summary>
            <p>IveDue locks date bucketing to <code>America/Toronto</code> by default (including across DST shifts), so an 11:59 PM Eastern deadline never slips onto the wrong calendar day when you fly home or abroad.</p>
          </details>
          <details class="faq-item">
            <summary><span>Is IveDue free, and which browsers are supported?</span><span class="faq-chev">▾</span></summary>
            <p>Yes — completely free and open source under the MIT License with zero ads or paywalls. Works in Google Chrome, Arc, Brave, and Edge (regular profiles; Incognito uses a separate cookie jar).</p>
          </details>
        </div>
      </section>

      <!-- Bottom Callout -->
      <section class="cta-banner">
        <div class="cta-banner-left">
          <div class="cta-icon">${INLINE_BRAND_SVG}</div>
          <div>
            <h2>Install IveDue in seconds.</h2>
            <p>Unify your Ivey Canvas deadlines, Session #N readings, and grade standings in Chrome — 100% private and free.</p>
          </div>
        </div>
        <div class="cta-row">
          <button type="button" class="btn btn-brand btn-lg" data-open-install>${CHROME_SVG}<span>Add to Chrome — It’s Free</span></button>
          <a class="btn btn-lg" href="/privacy">Privacy Policy</a>
        </div>
      </section>
    </div>
  </main>

  <footer>
    <div class="wrap foot-in">
      <div>
        <strong style="color:var(--ink)">IveDue</strong> · Independent student project, not affiliated with Ivey Business School, Western University, or Instructure · © 2026
      </div>
      <div class="foot-links">
        <a href="https://github.com/HangChicken/IveDue" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="https://hangchicken.com">Made by Steve Jin</a>
      </div>
    </div>
  </footer>

  <dialog id="install-modal" aria-labelledby="modal-title">
    <h3 id="modal-title">Chrome Web Store review in progress</h3>
    <p>IveDue has been submitted to the Chrome Web Store — the one-click install button goes live as soon as review finishes.</p>
    <p><strong>Want it right now?</strong> Load from GitHub in 15 seconds:</p>
    <ol>
      <li>Download or clone <a href="https://github.com/HangChicken/IveDue" target="_blank" rel="noopener noreferrer">HangChicken/IveDue</a></li>
      <li>Open <code>chrome://extensions</code> and turn on <strong>Developer mode</strong></li>
      <li>Click <strong>Load unpacked</strong> and select the <code>extension/</code> folder</li>
    </ol>
    <button type="button" class="btn btn-brand" data-close-install style="width:100%">Got it</button>
  </dialog>

  <script src="/demo.js" defer></script>
</body>
</html>
`;

const PRIVACY_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Privacy Policy — IveDue</title>
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <style>
    body { max-width: 680px; margin: 48px auto; padding: 0 20px; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; color: #161817; background: #fcfbf8; }
    h1 { font-size: 26px; margin-bottom: 4px; }
    h2 { font-size: 18px; margin-top: 32px; }
    .muted { color: #5a5e5a; font-size: 14px; }
    li { margin: 6px 0; }
    a { color: #0f5c4d; }
    @media (prefers-color-scheme: dark) {
      body { background: #111312; color: #f1f3f1; }
      .muted { color: #a2aaa5; }
      a { color: #7ad3be; }
    }
  </style>
</head>
<body>
  <p class="muted"><a href="/">← Back to IveDue</a></p>
  <h1>Privacy Policy</h1>
  <p class="muted">IveDue · Chrome extension · Last updated: November 28, 2026</p>

  <p>IveDue is an independent student tool. It is not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).</p>

  <h2>Summary</h2>
  <p>The extension has no server. Everything it reads stays in your own browser. Nothing is sold, shared, or sent to the developer or any third party.</p>

  <h2>What the extension reads</h2>
  <p>When you are signed in to <code>learn.ivey.ca</code>, the extension uses your existing browser session to make <strong>read-only</strong> requests to the Canvas API on <code>https://learn.ivey.ca</code> only. It reads:</p>
  <ul>
    <li>Your Canvas user ID and display name (to keep data separate if a different person signs in on the same browser profile).</li>
    <li>Your courses, their navigation tabs, and module outlines.</li>
    <li>Assignments, due dates, submission status, assignment group weights and scores, calendar events, planner items, course announcements, recent activity notifications, and Canvas Inbox message summaries.</li>
  </ul>
  <p>It never submits, edits, deletes or marks anything in Canvas. It does not read your password and only accesses <code>learn.ivey.ca</code> (and the Canvas file storage domain it redirects to when an assignment description contains a Canvas-hosted image).</p>

  <h2>Where the data is stored</h2>
  <ul>
    <li>All data is stored locally in your browser using <code>chrome.storage.local</code>.</li>
    <li>This includes your own check-offs and settings (enabled courses, toolbar badge mode, grade privacy toggle, time zone, theme).</li>
    <li>No data is transmitted to the developer or any other server. There are no analytics, tracking, advertising or remote code.</li>
    <li>Images from external websites inside assignment descriptions are not loaded automatically; they are shown as links instead.</li>
  </ul>

  <h2>Your control</h2>
  <ul>
    <li>Settings → Data lets you clear cached Canvas data at any time, with or without your check-offs.</li>
    <li>Uninstalling the extension removes all of its stored data from your browser.</li>
  </ul>

  <h2>Permissions</h2>
  <ul>
    <li><code>storage</code> — save your due list and settings locally.</li>
    <li><code>alarms</code> — refresh in the background at most every 30 minutes.</li>
    <li>Host access to <code>https://learn.ivey.ca/*</code> — read your Canvas data with your existing sign-in.</li>
  </ul>

  <h2>Limited Use</h2>
  <p>The use of information received from Canvas adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to show you your own schedule and course standing and is never transferred, sold, or used for any other purpose.</p>

  <h2>Contact</h2>
  <p>Questions: Steve (Qihang) Jin — <a href="mailto:sjin.msc2027@ivey.ca">sjin.msc2027@ivey.ca</a> · <a href="https://x.com/Hangchicken" rel="noopener noreferrer">x.com/Hangchicken</a></p>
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
  <style>
    body { max-width: 680px; margin: 48px auto; padding: 0 20px; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; color: #161817; background: #fcfbf8; }
    h1 { font-size: 26px; margin-bottom: 4px; }
    h2 { font-size: 18px; margin-top: 28px; }
    .muted { color: #5a5e5a; font-size: 14px; }
    a { color: #0f5c4d; }
    @media (prefers-color-scheme: dark) {
      body { background: #111312; color: #f1f3f1; }
      .muted { color: #a2aaa5; }
      a { color: #7ad3be; }
    }
  </style>
</head>
<body>
  <p class="muted"><a href="/">← Back to IveDue</a></p>
  <h1>Terms of Use</h1>
  <p class="muted">IveDue · Last updated: November 28, 2026</p>
  <p>IveDue is a free, open-source student helper provided “as is” under the <a href="https://github.com/HangChicken/IveDue/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>, without warranty of any kind.</p>
  <h2>Academic Responsibility</h2>
  <p>Always verify official deadlines, exam rooms, and final syllabus grading rules directly on <code>learn.ivey.ca</code>. Local check-offs and What-If grade simulations are personal planning aids and do not modify official university records.</p>
  <h2>Non-Affiliation</h2>
  <p>IveDue is an independent student project and is not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure Inc.</p>
</body>
</html>
`;

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);

    if (pathname === "/" || pathname === "/index.html") {
      return new Response(HOME_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
          "cache-control": "public, max-age=1800"
        }
      });
    }

    if (pathname === "/demo.js") {
      return new Response(DEMO_JS, {
        headers: {
          "content-type": "application/javascript; charset=utf-8",
          "x-content-type-options": "nosniff",
          "cache-control": "public, max-age=1800"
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

    if (pathname === "/privacy" || pathname === "/privacy/") {
      return new Response(PRIVACY_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
          "cache-control": "public, max-age=3600"
        }
      });
    }

    if (pathname === "/terms" || pathname === "/terms/") {
      return new Response(TERMS_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
          "cache-control": "public, max-age=3600"
        }
      });
    }

    return new Response("Not found", { status: 404 });
  }
};
