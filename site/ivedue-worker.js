/**
 * Cloudflare Worker for https://ivedue.hangchicken.com
 * Distinctive Editorial Case-Brief design built specifically for Ivey (`learn.ivey.ca`).
 *
 * Routes:
 *   GET /          -> IveDue editorial masthead, animated 4-slide page-flip deck, Ivey ledger & Q&A
 *   GET /demo.js   -> Page-flip stage controller & live interactive slide widgets (strict CSP `script-src 'self'`)
 *   GET /icon.svg  -> Crisp vector app icon for Chrome Omnibox & tabs
 *   GET /privacy   -> Chrome Web Store compliant Privacy Policy
 *   GET /terms     -> Lightweight student-friendly Terms of Use
 */

const APP_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="6" fill="#0d5245"/><rect x="6.5" y="6.2" width="11" height="2.1" rx="1.05" fill="#a7f3d0"/><path d="M7.5 13.2l3 3 6-6.2" fill="none" stroke="#ffffff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const INLINE_BRAND_SVG = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="6" fill="currentColor"/><rect x="6.5" y="6.2" width="11" height="2.1" rx="1.05" fill="#a7f3d0"/><path d="M7.5 13.2l3 3 6-6.2" fill="none" stroke="#ffffff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const CHROME_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0C8.21 0 4.831 1.757 2.632 4.501l3.953 6.848A5.454 5.454 0 0 1 12 6.545h10.691A12 12 0 0 0 12 0zM1.931 5.47A11.943 11.943 0 0 0 0 12c0 6.012 4.42 10.991 10.189 11.864l3.953-6.847a5.45 5.45 0 0 1-6.827-2.277L1.931 5.47zm14.835 4.318A5.453 5.453 0 0 1 13.91 17.455l5.345 9.258A12 12 0 0 0 24 12c0-.663-.054-1.314-.158-1.947H16.766v-.265zM12 7.636a4.364 4.364 0 1 0 0 8.728 4.364 4.364 0 0 0 0-8.728z"/></svg>`;

const CWS_URL = "https://chromewebstore.google.com/detail/ivedue/pjfgkhmjfdfnjiclomdpcolddppcjeio";

const STRUCTURED_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "IveDue",
      alternateName: [
        "Ivey Canvas Due Tracker",
        "Ivey Session & Grade Helper",
        "learn.ivey.ca Chrome Extension"
      ],
      applicationCategory: "EducationalApplication",
      operatingSystem: "Chrome, Chromium (macOS, Windows, Linux)",
      url: "https://ivedue.hangchicken.com/",
      downloadUrl: CWS_URL,
      installUrl: CWS_URL,
      sameAs: ["https://github.com/HangChicken/IveDue", CWS_URL],
      description:
        "Free Chrome extension for learn.ivey.ca — untangles Ivey deadlines, Session #N casework, team Missing badges, and syllabus/Contribution grade estimates locally in your browser.",
      keywords:
        "IveDue, ivey due tracker, ivey canvas extension, learn.ivey.ca, ivey session summary, ivey grade calculator, western ivey canvas",
      audience: {
        "@type": "EducationalAudience",
        educationalRole: "student",
        audienceType: "Ivey Business School students"
      },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      author: { "@type": "Person", name: "Steve Jin", url: "https://hangchicken.com" }
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "Why doesn’t Canvas show my true Ivey grade — especially Class Contribution?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "At Ivey, 30%–50% of a course grade often comes from Class Contribution and outline weights written only in a PDF syllabus. IveDue lets you save your course outline weights once per course locally so your standing stays accurate."
          }
        },
        {
          "@type": "Question",
          name: "Why does Canvas keep showing Missing after my Learning Team already uploaded our report?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "When an assignment isn’t bound to a Canvas Group Set, only the teammate who uploaded the file turns green. Checking it off in IveDue saves a local override that stays cleared across background syncs."
          }
        },
        {
          "@type": "Question",
          name: "Does IveDue ever see my Western/Ivey password, Duo 2FA, or send data to a server?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Never. IveDue has no backend server and zero analytics. It runs inside your browser and makes read-only requests directly to learn.ivey.ca using your existing session."
          }
        },
        {
          "@type": "Question",
          name: "How do Session #N direct links work?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "IveDue matches calendar events like (Session 10) to that session’s module so one click takes you straight to Prep/Post Work or Session Summary instead of dropping you on a generic calendar entry."
          }
        }
      ]
    }
  ]
});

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

  // =========================================================================
  // Animated 4-Page Flip Stage (#deck)
  // =========================================================================
  const deckEl = document.getElementById("deck");
  const track = document.getElementById("deck-track");
  const slides = Array.from(document.querySelectorAll(".deck-slide"));
  const tabs = Array.from(document.querySelectorAll("[data-slide-to]"));
  const counterEl = document.getElementById("deck-counter");
  const barFill = document.getElementById("deck-progress-fill");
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
      s.inert = !on;
      if (on) s.removeAttribute("inert");
      else s.setAttribute("inert", "");
    });
    tabs.forEach((t, i) => {
      const on = i === activeIndex;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (counterEl) counterEl.textContent = (activeIndex + 1) + " / " + total;
    if (barFill) barFill.style.width = ((activeIndex + 1) / total) * 100 + "%";
  }

  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      goToSlide(Number(btn.getAttribute("data-slide-to")) || 0);
    });
  });
  if (prevBtn) prevBtn.addEventListener("click", () => goToSlide(activeIndex - 1));
  if (nextBtn) nextBtn.addEventListener("click", () => goToSlide(activeIndex + 1));

  if (deckEl) {
    deckEl.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goToSlide(activeIndex + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goToSlide(activeIndex - 1);
      }
    });
  }

  const copyBtn = document.getElementById("copy-store-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const url = copyBtn.getAttribute("data-url") || "";
      if (!url) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url);
        }
        copyBtn.textContent = "Copied ✓";
        setTimeout(() => { copyBtn.textContent = "Copy store link"; }, 2000);
      } catch {}
    });
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // --- Slide 1 Widget: Live Dues & Learning Team Check-Off ---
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
      title: "9047-2 Final Assessment",
      meta: "Thu, Dec 3 · 2:00 – 5:00 PM · Rm 1340",
      jump: "Details ↗",
      kind: "exam",
      checked: false
    },
    {
      id: "ief-s10",
      course: "9084-2 IEF",
      slot: "2",
      title: "9084-Ivey Essentials Finance (Session 10)",
      meta: "Mon, Nov 30 · 9:40 – 11:00 AM · Rm 1340",
      jump: "Session #10 ↗",
      kind: "class",
      checked: false
    }
  ];

  const duesHost = document.getElementById("demo-dues-list");
  const urgentPill = document.getElementById("demo-urgent-pill");

  function renderDuesSlide() {
    if (!duesHost) return;
    const urgentCount = dues.filter((d) => !d.checked && d.kind !== "class").length;
    const hasMissing = dues.some((d) => d.missing && !d.checked);
    if (urgentPill) {
      urgentPill.textContent = urgentCount ? urgentCount + " due soon" : "All clear";
      urgentPill.className = "w-pill" + (hasMissing ? " w-pill-danger" : "");
    }
    duesHost.textContent = "";
    dues.forEach((it) => {
      const card = el(
        "div",
        "d-card" +
          (it.checked ? " is-done" : "") +
          (it.missing && !it.checked ? " is-overdue" : "") +
          (it.kind === "exam" && !it.checked ? " is-exam" : "") +
          (it.kind === "class" && !it.checked ? " is-class" : "")
      );
      const chk = el("button", "d-chk" + (it.checked ? " checked" : ""), it.checked ? "✓" : "");
      chk.type = "button";
      chk.setAttribute("aria-label", "Check off " + it.title);
      chk.addEventListener("click", () => {
        it.checked = !it.checked;
        renderDuesSlide();
      });

      const body = el("div", "d-main");
      const top = el("div", "d-top");
      top.appendChild(el("span", "c-tag slot-" + it.slot, it.course));
      if (it.kind === "exam") top.appendChild(el("span", "bdg bdg-exam", "Exam"));
      if (it.kind === "class") top.appendChild(el("span", "bdg bdg-faint", "Class"));
      if (it.isGroup) top.appendChild(el("span", "bdg", "Learning Team"));
      if (it.missing && !it.checked) top.appendChild(el("span", "bdg bdg-danger", "Missing"));
      if (it.missing && it.checked) top.appendChild(el("span", "bdg bdg-ok", "Cleared locally"));
      if (it.isNew && !it.checked) top.appendChild(el("span", "bdg bdg-ok", "New"));

      body.append(top, el("div", "d-title", it.title), el("div", "d-meta", it.meta));
      card.append(chk, body, el("span", "d-jump", it.jump));
      duesHost.appendChild(card);
    });
  }

  // --- Slide 3 Widget: Ivey Contribution % + What-If Simulator ---
  const contribWeightInp = document.getElementById("sim-contrib-w");
  const contribScoreInp = document.getElementById("sim-contrib-s");
  const examWhatIfInp = document.getElementById("sim-exam-s");
  const simPctOut = document.getElementById("sim-pct-out");
  const simSubOut = document.getElementById("sim-sub-out");

  function renderGradeSim() {
    if (!simPctOut || !simSubOut) return;
    // Written coursework: Case Memo 27/30 (90%), Final Exam out of 35 (ungraded unless What-If)
    const cwRaw = contribWeightInp ? contribWeightInp.value.trim() : "35";
    const csRaw = contribScoreInp ? contribScoreInp.value.trim() : "84";
    const exRaw = examWhatIfInp ? examWhatIfInp.value.trim() : "";

    const cw = cwRaw === "" ? 0 : Math.max(0, Math.min(80, Number(cwRaw)));
    const writtenWeight = 100 - cw;

    let earnedWritten = 27;
    let possibleWritten = 30;
    let hasWhatIf = false;
    if (exRaw !== "" && Number.isFinite(Number(exRaw))) {
      earnedWritten += Math.max(0, Math.min(35, Number(exRaw)));
      possibleWritten += 35;
      hasWhatIf = true;
    }
    const writtenPct = (earnedWritten / possibleWritten) * 100;

    let activeWeight = writtenWeight;
    let weightedSum = writtenPct * writtenWeight;
    if (cw > 0 && csRaw !== "" && Number.isFinite(Number(csRaw))) {
      const cs = Math.max(0, Math.min(100, Number(csRaw)));
      weightedSum += cs * cw;
      activeWeight += cw;
      hasWhatIf = true;
    }

    const finalPct = activeWeight > 0 ? Math.round((weightedSum / activeWeight) * 10) / 10 : 90;
    simPctOut.textContent = String(finalPct).replace(/\\.0$/, "") + "%";
    simPctOut.classList.toggle("is-wi", hasWhatIf);
    simSubOut.textContent =
      cw > 0
        ? writtenWeight + "% Canvas coursework + " + cw + "% Syllabus Contribution"
        : "Canvas graded points only (Contribution not set)";
  }

  [contribWeightInp, contribScoreInp, examWhatIfInp].forEach((inp) => {
    if (inp) inp.addEventListener("input", renderGradeSim);
  });

  // --- Slide 4 Widget: Updates Filter ---
  const updates = [
    { cat: "grade", course: "9084-2 IEF", slot: "2", tag: "Grade", cls: "bdg-ok", title: "Case Analysis 1 · 18.5 / 20", desc: "“Clear WACC sensitivity breakdown.”" },
    { cat: "due", course: "9073-1 DE1", slot: "1", tag: "Due date changed", cls: "bdg-exam", title: "DE1 Extended to Dec 11 · 11:55 PM", desc: "Extended by two weeks across all modules." },
    { cat: "inbox", course: "9047-2 DT", slot: "0", tag: "Inbox", cls: "bdg", title: "Learning Team 4 · Final Deck", desc: "Uploaded latest slides to shared folder." }
  ];
  let updCat = "all";
  const updHost = document.getElementById("demo-upd-list");
  function renderUpdatesSlide() {
    if (!updHost) return;
    updHost.textContent = "";
    updates
      .filter((u) => updCat === "all" || u.cat === updCat)
      .forEach((u) => {
        const c = el("div", "d-upd-card");
        const top = el("div", "d-top");
        top.append(el("span", "c-tag slot-" + u.slot, u.course), el("span", "bdg " + u.cls, u.tag));
        c.append(top, el("div", "d-title", u.title), el("div", "d-meta", u.desc));
        updHost.appendChild(c);
      });
  }
  document.querySelectorAll("[data-upd-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      updCat = btn.getAttribute("data-upd-filter") || "all";
      document.querySelectorAll("[data-upd-filter]").forEach((b) => {
        b.classList.toggle("is-on", b.getAttribute("data-upd-filter") === updCat);
      });
      renderUpdatesSlide();
    });
  });

  // =========================================================================
  // 24-second Product Tour Video Modal (#demo-video-modal)
  // =========================================================================
  const openVideoBtn = document.getElementById("watch-demo-btn");
  const videoModal = document.getElementById("demo-video-modal");
  const closeVideoBtn = document.getElementById("close-demo-btn");
  const demoVideo = document.getElementById("demo-video-el");

  function openDemoModal() {
    if (!videoModal) return;
    if (typeof videoModal.showModal === "function" && !videoModal.open) {
      videoModal.showModal();
    } else {
      videoModal.setAttribute("open", "");
    }
    if (demoVideo && typeof demoVideo.play === "function") {
      try { demoVideo.play().catch(() => {}); } catch {}
    }
  }

  function closeDemoModal() {
    if (!videoModal) return;
    if (demoVideo && typeof demoVideo.pause === "function") {
      try { demoVideo.pause(); } catch {}
    }
    if (typeof videoModal.close === "function" && videoModal.open) {
      videoModal.close();
    } else {
      videoModal.removeAttribute("open");
    }
  }

  if (openVideoBtn) openVideoBtn.addEventListener("click", openDemoModal);
  if (closeVideoBtn) closeVideoBtn.addEventListener("click", closeDemoModal);
  if (videoModal) {
    videoModal.addEventListener("click", (ev) => {
      if (ev.target === videoModal) closeDemoModal();
    });
    videoModal.addEventListener("close", () => {
      if (demoVideo && typeof demoVideo.pause === "function") {
        try { demoVideo.pause(); } catch {}
      }
    });
  }

  renderDuesSlide();
  renderGradeSim();
  renderUpdatesSlide();
  goToSlide(0);
})();`;

const HOME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>IveDue — Free Ivey Canvas Due Tracker, Grade Tracker &amp; Session Hub</title>
  <meta name="description" content="Untangle learn.ivey.ca: unified case deadlines, Session #N direct jumps, Learning Team Missing overrides, and syllabus-aware standing — 100% local in Chrome." />
  <meta name="keywords" content="IveDue, ivey due tracker, ivey canvas extension, learn.ivey.ca, ivey session summary, ivey grade calculator, western ivey" />
  <link rel="canonical" href="https://ivedue.hangchicken.com/" />
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <meta name="theme-color" content="#f7f5f0" media="(prefers-color-scheme: light)" />
  <meta name="theme-color" content="#101412" media="(prefers-color-scheme: dark)" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="IveDue" />
  <meta property="og:title" content="IveDue — Built for how Ivey courses actually run" />
  <meta property="og:description" content="Cases, Session #N modules, deadlines, team Missing check-offs, and syllabus-aware standing for learn.ivey.ca." />
  <meta property="og:url" content="https://ivedue.hangchicken.com/" />
  <meta name="twitter:card" content="summary" />
  <script type="application/ld+json">${STRUCTURED_DATA}</script>
  <style>
    :root {
      color-scheme: light dark;
      --paper: #fafaf8;
      --paper-2: #f1f0eb;
      --card: #ffffff;
      --card-muted: #f4f4f1;
      --ink: #161817;
      --ink-2: #464a47;
      --ink-3: #5d635e;
      --rule: #e4e4df;
      --rule-strong: #cdd0ca;
      --ivey: #0d5245;
      --ivey-hover: #093d33;
      --ivey-soft: rgba(13, 82, 69, 0.085);
      --ivey-line: rgba(13, 82, 69, 0.28);
      --ivey-ink: #0d5245;
      --slot-1-ink: #4338ca;
      --danger: #be123c;
      --danger-soft: rgba(190, 18, 60, 0.1);
      --amber: #92400e;
      --amber-soft: rgba(180, 83, 9, 0.12);
      --shadow: 0 20px 48px -20px rgba(17, 24, 20, 0.14), 0 2px 8px rgba(17, 24, 20, 0.04);
      --serif: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Charter, Georgia, serif;
      --sans: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    }

    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --paper: #121413;
        --paper-2: #171a18;
        --card: #181a19;
        --card-muted: #1f2220;
        --ink: #eceee9;
        --ink-2: #b6bab4;
        --ink-3: #939892;
        --rule: #282c2a;
        --rule-strong: #3a403d;
        --ivey: #197461;
        --ivey-hover: #146353;
        --ivey-soft: rgba(79, 184, 161, 0.12);
        --ivey-line: rgba(79, 184, 161, 0.36);
        --ivey-ink: #7fd3bf;
        --slot-1-ink: #a5b4fc;
        --danger: #fb7185;
        --danger-soft: rgba(251, 113, 133, 0.15);
        --amber: #fbbf24;
        --amber-soft: rgba(251, 191, 36, 0.15);
        --shadow: 0 26px 56px -20px rgba(0, 0, 0, 0.65);
      }
    }

    :root[data-theme="dark"] {
      --paper: #121413;
      --paper-2: #171a18;
      --card: #181a19;
      --card-muted: #1f2220;
      --ink: #eceee9;
      --ink-2: #b6bab4;
      --ink-3: #939892;
      --rule: #282c2a;
      --rule-strong: #3a403d;
      --ivey: #197461;
      --ivey-hover: #146353;
      --ivey-soft: rgba(79, 184, 161, 0.12);
      --ivey-line: rgba(79, 184, 161, 0.36);
      --ivey-ink: #7fd3bf;
      --slot-1-ink: #a5b4fc;
      --danger: #fb7185;
      --danger-soft: rgba(251, 113, 133, 0.15);
      --amber: #fbbf24;
      --amber-soft: rgba(251, 191, 36, 0.15);
      --shadow: 0 26px 56px -20px rgba(0, 0, 0, 0.65);
    }

    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: var(--sans);
      background-color: var(--paper);
      background-image:
        linear-gradient(to right, color-mix(in srgb, var(--rule) 42%, transparent) 1px, transparent 1px),
        radial-gradient(900px 420px at 50% 0%, var(--ivey-soft), transparent 72%);
      background-size: 96px 100%, 100% 100%;
      color: var(--ink);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    a { color: inherit; text-decoration: none; }
    button, input { font: inherit; color: inherit; }
    button { cursor: pointer; }
    :focus-visible { outline: 2px solid var(--ivey-ink); outline-offset: 2px; border-radius: 5px; }

    .wrap { max-width: 1040px; margin: 0 auto; padding: 0 24px; }

    /* Top Editorial Bar */
    .topbar {
      position: sticky; top: 0; z-index: 30;
      border-bottom: 1px solid var(--rule);
      background: color-mix(in srgb, var(--paper) 84%, transparent);
      backdrop-filter: blur(12px);
    }
    .topbar-in {
      height: 58px; display: flex; align-items: center; justify-content: space-between; gap: 16px;
    }
    .brand { display: inline-flex; align-items: center; gap: 9px; font-weight: 750; font-size: 16.5px; letter-spacing: -0.02em; }
    .brand svg { color: var(--ivey); }
    .loc-chip {
      font-family: var(--mono); font-size: 11px; color: var(--ink-3);
      padding-left: 10px; border-left: 1px solid var(--rule);
    }
    .nav-r { display: flex; align-items: center; gap: 18px; font-size: 13.5px; }
    .nav-a { color: var(--ink-2); font-weight: 500; }
    .nav-a:hover { color: var(--ink); }
    .icon-btn {
      width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--rule);
      background: var(--card); color: var(--ink-2); display: grid; place-items: center;
    }
    .icon-btn:hover { color: var(--ink); border-color: var(--rule-strong); }

    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      padding: 10px 18px; border-radius: 9px; font-size: 14px; font-weight: 600;
      border: 1px solid var(--rule-strong); background: var(--card); color: var(--ink);
      transition: transform .12s ease, background .12s ease, border-color .12s ease;
    }
    .btn:hover { border-color: var(--ivey-line); transform: translateY(-1px); }
    .btn-ivey { background: var(--ivey); border-color: var(--ivey); color: #ffffff; }
    .btn-ivey:hover { background: var(--ivey-hover); border-color: var(--ivey-hover); }
    .btn-sm { padding: 6px 13px; font-size: 13px; border-radius: 8px; }

    /* Centered Editorial Masthead */
    .masthead {
      padding: 64px 0 38px; text-align: center; max-width: 760px; margin: 0 auto;
    }
    .status-banner {
      display: inline-flex; align-items: center; gap: 8px; padding: 5px 13px;
      border-radius: 999px; border: 1px solid var(--ivey-line); background: var(--card);
      font-size: 12px; color: var(--ink-2); margin-bottom: 20px;
    }
    .pulse-dot { width: 7px; height: 7px; border-radius: 99px; background: var(--ivey); box-shadow: 0 0 0 3px var(--ivey-soft); }
    .masthead h1 {
      margin: 0 0 16px;
      font-family: var(--serif);
      font-weight: 600;
      font-size: clamp(2.4rem, 5.2vw, 3.75rem);
      line-height: 1.07;
      letter-spacing: -0.025em;
    }
    .masthead h1 em { font-style: italic; color: var(--ivey-ink); font-weight: 500; }
    .masthead-sub {
      margin: 0 auto 26px; max-width: 610px; font-size: 17px; color: var(--ink-2); line-height: 1.6;
    }
    .masthead-sub code {
      font-family: var(--mono); font-size: 14px; padding: 1px 6px; border-radius: 5px;
      background: var(--card); border: 1px solid var(--rule); color: var(--ink);
    }
    .cta-bar { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; margin-bottom: 16px; }
    .mobile-install-note {
      display: none; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap;
      margin: 0 auto 18px; padding: 8px 12px; border-radius: 9px;
      border: 1px solid var(--rule); background: var(--card); font-size: 12.5px; color: var(--ink-2);
    }
    .copy-link-btn {
      padding: 4px 10px; border-radius: 6px; border: 1px solid var(--rule-strong);
      background: var(--card-muted); color: var(--ivey-ink); font-size: 12px; font-weight: 600;
    }
    .specs-strip {
      display: inline-flex; flex-wrap: wrap; justify-content: center; gap: 8px 18px;
      font-family: var(--mono); font-size: 11.5px; color: var(--ink-3);
    }

    /* uwloo.ca-inspired Swiss editorial action index */
    .quick-routes {
      margin: 22px auto 0; max-width: 680px; text-align: left;
      display: grid; gap: 11px; padding-top: 18px; border-top: 1px solid var(--rule);
    }
    .quick-route {
      display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 18px;
      padding: 4px 0; background: transparent; border: 0; text-align: left; width: 100%;
    }
    .quick-route-title {
      font-size: 14.5px; font-weight: 700; color: var(--ink);
      border-bottom: 2px solid var(--ivey); padding-bottom: 2px;
      white-space: nowrap; flex: none;
      transition: color .12s ease;
    }
    .quick-route:hover .quick-route-title { color: var(--ivey-ink); }
    .quick-route-sub { font-size: 12.5px; color: var(--ink-3); }

    /* Lazy-loaded video modal */
    dialog.demo-dialog {
      max-width: min(920px, 94vw); width: 100%; padding: 0;
      border: 1px solid var(--rule-strong); border-radius: 16px;
      background: var(--card); color: var(--ink); box-shadow: var(--shadow);
    }
    dialog.demo-dialog::backdrop { background: rgba(0, 0, 0, 0.72); backdrop-filter: blur(4px); }
    .demo-dialog-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 12px 16px; border-bottom: 1px solid var(--rule);
    }
    .demo-dialog video { display: block; width: 100%; height: auto; background: #121413; }

    /* ======================================================================
       Centerpiece: Animated 4-Page Flip Deck (#deck)
       ====================================================================== */
    .deck-sec { padding: 10px 0 68px; }
    .deck-frame {
      border: 1px solid var(--rule-strong); border-radius: 18px; background: var(--card);
      box-shadow: var(--shadow); overflow: hidden;
    }
    .deck-chrome {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
      padding: 11px 16px; border-bottom: 1px solid var(--rule); background: var(--card-muted);
    }
    .win-dots { display: flex; align-items: center; gap: 6px; }
    .win-dots span { width: 10px; height: 10px; border-radius: 99px; background: var(--rule-strong); }
    .deck-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
    .deck-tab {
      border: 1px solid transparent; background: transparent; padding: 5px 11px;
      border-radius: 7px; font-size: 12.5px; font-weight: 600; color: var(--ink-2);
      transition: background .15s ease, color .15s ease, border-color .15s ease;
    }
    .deck-tab:hover { color: var(--ink); background: var(--paper); }
    .deck-tab.is-active {
      background: var(--card); color: var(--ivey-ink); border-color: var(--ivey-line);
    }
    .deck-nav { display: flex; align-items: center; gap: 8px; }
    .deck-count { font-family: var(--mono); font-size: 11.5px; color: var(--ink-3); min-width: 36px; text-align: center; }
    .flip-btn {
      width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--rule-strong);
      background: var(--card); color: var(--ink); display: grid; place-items: center; font-size: 13px;
      transition: background .12s ease, transform .12s ease;
    }
    .flip-btn:hover { background: var(--ivey-soft); border-color: var(--ivey-line); }
    .flip-btn:active { transform: scale(0.95); }

    .deck-progress { height: 2px; background: var(--rule); width: 100%; }
    .deck-progress-fill {
      height: 100%; width: 25%; background: var(--ivey);
      transition: width 420ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .deck-viewport { overflow: hidden; width: 100%; }
    .deck-track {
      display: flex; width: 100%;
      transition: transform 460ms cubic-bezier(0.22, 1, 0.36, 1);
      will-change: transform;
    }
    @media (prefers-reduced-motion: reduce) {
      .deck-track, .deck-progress-fill, .deck-slide { transition: none !important; }
    }

    .deck-slide {
      flex: 0 0 100%; width: 100%; min-width: 100%; max-width: 100%; overflow: hidden;
      display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 28px;
      padding: 30px 32px; align-items: center;
      opacity: 0.45; transform: scale(0.99);
      transition: opacity 360ms ease, transform 420ms ease;
    }
    .deck-slide > * { min-width: 0; }
    .deck-slide.is-active { opacity: 1; transform: scale(1); }

    .slide-copy .chap {
      font-family: var(--mono); font-size: 11px; text-transform: uppercase;
      letter-spacing: 0.08em; color: var(--ivey-ink); margin: 0 0 8px; font-weight: 700;
    }
    .slide-copy h2 {
      font-family: var(--serif); font-size: 26px; font-weight: 600;
      line-height: 1.2; margin: 0 0 10px; letter-spacing: -0.015em;
    }
    .slide-copy p { margin: 0 0 14px; font-size: 14.5px; color: var(--ink-2); line-height: 1.6; }
    .slide-hint {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px;
      border-radius: 8px; background: var(--ivey-soft); border: 1px solid var(--ivey-line);
      font-size: 12px; color: var(--ivey-ink); font-weight: 550;
    }
    .honest-box {
      margin-top: 10px; padding: 10px 12px; border-radius: 9px;
      border: 1px dashed var(--rule-strong); background: var(--card-muted);
      font-size: 12.5px; color: var(--ink-2); line-height: 1.5;
    }
    .honest-box strong { color: var(--ink); }

    /* Interactive Mini-Surfaces inside Slides */
    .widget-box {
      border: 1px solid var(--rule); border-radius: 13px; background: var(--card-muted);
      overflow: hidden;
    }
    .w-head {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
      padding: 10px 14px; border-bottom: 1px solid var(--rule); background: var(--card);
      font-size: 12.5px; font-weight: 650;
    }
    .w-pill {
      font-size: 11px; font-weight: 650; padding: 2px 8px; border-radius: 999px;
      background: var(--ivey-soft); color: var(--ivey-ink);
    }
    .w-pill-danger { background: var(--danger-soft); color: var(--danger); }
    .w-body { padding: 12px; display: grid; gap: 8px; }

    .d-card, .d-upd-card {
      border: 1px solid var(--rule); border-radius: 9px; background: var(--card);
    }
    .d-card { display: flex; align-items: stretch; overflow: hidden; }
    .d-card.is-overdue { border-left: 3px solid var(--danger); }
    .d-card.is-exam { border-left: 3px solid var(--amber); }
    .d-card.is-class { opacity: 0.88; }
    .d-card.is-done .d-title { text-decoration: line-through; color: var(--ink-3); }
    .d-chk {
      width: 18px; height: 18px; margin: 12px 0 0 11px; border-radius: 5px;
      border: 1.5px solid var(--rule-strong); background: var(--card);
      font-size: 11px; font-weight: 700; display: grid; place-items: center; flex: none;
    }
    .d-chk.checked { background: var(--ivey); border-color: var(--ivey); color: #fff; }
    .d-main { flex: 1; min-width: 0; padding: 8px 10px; display: grid; gap: 2px; }
    .d-top { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
    .c-tag { font-family: var(--mono); font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 4px; }
    .slot-0 { background: var(--ivey-soft); color: var(--ivey-ink); }
    .slot-1 { background: rgba(79, 70, 229, 0.12); color: var(--slot-1-ink); }
    .slot-2 { background: var(--amber-soft); color: var(--amber); }
    .bdg { font-size: 10px; font-weight: 650; padding: 1px 6px; border-radius: 4px; border: 1px solid var(--rule); color: var(--ink-2); }
    .bdg-danger { background: var(--danger-soft); color: var(--danger); border-color: transparent; }
    .bdg-ok { background: var(--ivey-soft); color: var(--ivey-ink); border-color: transparent; }
    .bdg-exam { background: var(--amber-soft); color: var(--amber); border-color: transparent; }
    .bdg-faint { border-color: transparent; color: var(--ink-3); }
    .d-title { font-size: 12.5px; font-weight: 650; }
    .d-meta { font-size: 11px; color: var(--ink-2); font-variant-numeric: tabular-nums; }
    .d-jump { display: flex; align-items: center; padding: 0 10px; border-left: 1px solid var(--rule); font-size: 11px; font-weight: 650; color: var(--ivey-ink); white-space: nowrap; }

    /* Session Slide */
    .ses-box { padding: 14px; display: grid; gap: 10px; }
    .ses-links { border: 1px solid var(--rule); border-radius: 9px; background: var(--card); padding: 10px 12px; display: grid; gap: 6px; }
    .ses-sec { font-family: var(--mono); font-size: 10px; font-weight: 700; text-transform: uppercase; color: var(--ink-3); margin-top: 2px; }
    .ses-item { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; font-weight: 550; color: var(--ivey-ink); padding: 3px 0; border-bottom: 1px dashed var(--rule); }
    .ses-item:last-child { border-bottom: 0; }
    .ses-kind { font-family: var(--mono); font-size: 10.5px; color: var(--ink-3); }

    /* Grades + Contribution Simulator Slide */
    .sim-box { padding: 14px; display: grid; gap: 10px; }
    .sim-top { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 8px; border-bottom: 1px solid var(--rule); }
    .sim-pct { font-family: var(--serif); font-size: 28px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .sim-pct.is-wi { color: var(--amber); }
    .sim-row {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding: 6px 9px; border-radius: 7px; background: var(--card); border: 1px solid var(--rule); font-size: 12.5px;
    }
    .sim-row.is-contrib { border-color: var(--ivey-line); background: var(--ivey-soft); }
    .sim-inp {
      width: 52px; height: 25px; border: 1px solid var(--rule-strong); border-radius: 5px;
      background: var(--card); text-align: right; padding: 0 5px; font-family: var(--mono); font-size: 12px;
    }
    .d-upd-card { padding: 9px 11px; display: grid; gap: 3px; }
    .upd-filters { display: flex; flex-wrap: wrap; gap: 5px; }
    .upd-f { border: 1px solid var(--rule); background: var(--card-muted); border-radius: 6px; padding: 2px 8px; font-size: 11px; font-weight: 600; color: var(--ink-2); }
    .upd-f.is-on { background: var(--ivey); border-color: var(--ivey); color: #fff; }

    /* ======================================================================
       Section 2: Editorial Ivey Case Ledger (#ivey)
       ====================================================================== */
    .sec { padding: 56px 0; border-top: 1px solid var(--rule); }
    .sec-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 16px; margin-bottom: 28px; }
    .sec-head h2 { margin: 0; font-family: var(--serif); font-size: clamp(1.75rem, 3vw, 2.25rem); font-weight: 600; letter-spacing: -0.02em; }
    .sec-head p { margin: 0; max-width: 460px; font-size: 14.5px; color: var(--ink-2); }

    .ledger {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
      border: 1px solid var(--rule-strong); border-radius: 16px; background: var(--card); overflow: hidden;
    }
    .ledger-cell { padding: 24px 26px; border-right: 1px solid var(--rule); border-bottom: 1px solid var(--rule); }
    .ledger-cell:nth-child(2n) { border-right: 0; }
    .ledger-cell:nth-last-child(-n+2) { border-bottom: 0; }
    .l-tag { font-family: var(--mono); font-size: 11px; color: var(--ivey-ink); text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 6px; display: block; }
    .ledger-cell h3 { margin: 0 0 6px; font-size: 16.5px; font-weight: 700; letter-spacing: -0.01em; }
    .ledger-cell p { margin: 0; font-size: 14px; color: var(--ink-2); line-height: 1.58; }

    /* Compact Architecture & Install Strip */
    .arch-strip {
      margin-top: 20px; padding: 20px 24px; border-radius: 14px;
      border: 1px solid var(--ivey-line); background: var(--card);
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px;
    }
    .arch-flow { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-family: var(--mono); font-size: 12px; }
    .arch-node { padding: 5px 10px; border-radius: 7px; border: 1px solid var(--rule-strong); background: var(--card-muted); font-weight: 600; }
    .arch-arrow { color: var(--ivey-ink); font-weight: 700; }

    /* ======================================================================
       Section 3: Single-Column Editorial Q&A (#faq)
       ====================================================================== */
    .qa-wrap { display: grid; grid-template-columns: 4fr 8fr; gap: 36px; align-items: start; }
    .qa-intro h2 { margin: 0 0 8px; font-family: var(--serif); font-size: 28px; font-weight: 600; }
    .qa-intro p { margin: 0; font-size: 14.5px; color: var(--ink-2); }
    .qa-list { border-top: 1px solid var(--rule-strong); }
    details.qa-row { border-bottom: 1px solid var(--rule); padding: 16px 4px; }
    details.qa-row summary {
      list-style: none; display: flex; align-items: baseline; justify-content: space-between;
      gap: 16px; cursor: pointer; font-size: 15.5px; font-weight: 650;
    }
    details.qa-row summary::-webkit-details-marker { display: none; }
    .qa-plus { font-family: var(--mono); font-size: 16px; color: var(--ivey-ink); transition: transform .15s ease; }
    details.qa-row[open] .qa-plus { transform: rotate(45deg); }
    details.qa-row p { margin: 10px 0 2px; font-size: 14px; color: var(--ink-2); line-height: 1.65; max-width: 620px; }

    /* Footer */
    footer { border-top: 1px solid var(--rule); padding: 28px 0 36px; font-size: 13px; color: var(--ink-2); }
    .foot-in { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; }
    .foot-links { display: flex; flex-wrap: wrap; gap: 18px; }
    .foot-links a:hover { color: var(--ink); text-decoration: underline; }

    @media (max-width: 860px) {
      .deck-slide { grid-template-columns: 1fr; padding: 22px 20px; }
      .ledger { grid-template-columns: 1fr; }
      .ledger-cell { border-right: 0 !important; border-bottom: 1px solid var(--rule) !important; }
      .ledger-cell:last-child { border-bottom: 0 !important; }
      .qa-wrap { grid-template-columns: 1fr; gap: 20px; }
      .loc-chip, .hide-sm { display: none; }
    }
    @media (max-width: 640px) {
      .mobile-install-note { display: inline-flex; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <nav class="wrap topbar-in" aria-label="Primary">
      <div style="display:flex;align-items:center;gap:10px">
        <a class="brand" href="/">${INLINE_BRAND_SVG}<span>IveDue</span></a>
        <span class="loc-chip">London, ON · learn.ivey.ca</span>
      </div>
      <div class="nav-r">
        <a class="nav-a hide-sm" href="#deck">Flip Tour</a>
        <a class="nav-a hide-sm" href="#ivey">Why Ivey</a>
        <a class="nav-a hide-sm" href="#faq">Q&amp;A</a>
        <a class="nav-a hide-sm" href="/privacy">Privacy</a>
        <button id="theme-btn" class="icon-btn" type="button" aria-label="Switch light or dark theme" title="Light / Dark">◐</button>
        <a class="btn btn-ivey btn-sm" href="${CWS_URL}" target="_blank" rel="noopener noreferrer">${CHROME_SVG}<span>Install</span></a>
      </div>
    </nav>
  </header>

  <main class="wrap">
    <!-- Centered Editorial Masthead -->
    <section class="masthead">
      <div class="status-banner">
        <span class="pulse-dot" aria-hidden="true"></span>
        <span>Free on Chrome Web Store · Built for learn.ivey.ca</span>
      </div>
      <h1>Built for how Ivey courses <em>actually</em> run.</h1>
      <p class="masthead-sub">
        <code>learn.ivey.ca</code> scatters cases across Session Summaries, Modules, and Calendars, leaves Learning Team uploads stuck as <em>Missing</em>, and keeps grading splits in PDF outlines. IveDue puts everything in one click.
      </p>
      <div class="cta-bar">
        <a class="btn btn-ivey" href="${CWS_URL}" target="_blank" rel="noopener noreferrer">${CHROME_SVG}<span>Add to Chrome — Free</span></a>
        <button id="watch-demo-btn" class="btn" type="button">▶ Watch 24s demo</button>
        <a class="btn" href="https://github.com/HangChicken/IveDue" target="_blank" rel="noopener noreferrer"><span>Source on GitHub ↗</span></a>
      </div>
      <div class="mobile-install-note">
        <span>On your phone? Chrome extensions install on desktop.</span>
        <button id="copy-store-btn" class="copy-link-btn" type="button" data-url="${CWS_URL}">Copy store link</button>
      </div>
      <div class="specs-strip">
        <span>Read-only</span>
        <span>·</span>
        <span>Zero external servers</span>
        <span>·</span>
        <span>Course Files ZIP · Breakout Gaps · Dark Mode</span>
      </div>
      <div class="quick-routes" aria-label="Quick highlights">
        <a class="quick-route" href="#deck">
          <span class="quick-route-title">Try the interactive workspace tour →</span>
          <span class="quick-route-sub">Check off team reports, test grades &amp; filter updates</span>
        </a>
        <a class="quick-route" href="#ivey">
          <span class="quick-route-title">See Better Canvas tools for learn.ivey.ca →</span>
          <span class="quick-route-sub">Breakout 2h free gaps, matte dark mode &amp; sidebar labels</span>
        </a>
        <a class="quick-route" href="#faq">
          <span class="quick-route-title">Read privacy &amp; grading Q&amp;A →</span>
          <span class="quick-route-sub">No passwords seen, automatic Winter rollover</span>
        </a>
      </div>
    </section>

    <!-- Animated 4-Page Flip Deck -->
    <section id="deck" class="deck-sec" aria-label="Interactive feature flipbook">
      <div class="deck-frame">
        <div class="deck-chrome">
          <div class="win-dots" aria-hidden="true"><span></span><span></span><span></span></div>
          <div class="deck-tabs" role="tablist" aria-label="IveDue views">
            <button type="button" class="deck-tab is-active" role="tab" data-slide-to="0" aria-selected="true">1 · Agenda &amp; Teams</button>
            <button type="button" class="deck-tab" role="tab" data-slide-to="1" aria-selected="false">2 · Files ZIP &amp; Teams</button>
            <button type="button" class="deck-tab" role="tab" data-slide-to="2" aria-selected="false">3 · Grades &amp; What-If</button>
            <button type="button" class="deck-tab" role="tab" data-slide-to="3" aria-selected="false">4 · Better Canvas &amp; Updates</button>
          </div>
          <div class="deck-nav">
            <button type="button" id="deck-prev" class="flip-btn" aria-label="Previous slide" title="Previous (←)">←</button>
            <span id="deck-counter" class="deck-count">1 / 4</span>
            <button type="button" id="deck-next" class="flip-btn" aria-label="Next slide" title="Next (→)">→</button>
          </div>
        </div>
        <div class="deck-progress" aria-hidden="true"><div id="deck-progress-fill" class="deck-progress-fill"></div></div>

        <div class="deck-viewport">
          <div id="deck-track" class="deck-track">
            <!-- Slide 1 -->
            <article class="deck-slide is-active" aria-hidden="false">
              <div class="slide-copy">
                <p class="chap">Page 01 · Agenda &amp; Teams</p>
                <h2>Clear false “Missing” badges in one click.</h2>
                <p>Routine classes stay on your schedule without inflating your toolbar badge. When a Learning Team mate submits a report for the group, one check-off clears Canvas’s red Missing warning locally.</p>
                <span class="slide-hint">Try clicking the checkbox on the group handbook →</span>
              </div>
              <div class="widget-box">
                <div class="w-head">
                  <span>IveDue Toolbar Popup</span>
                  <span id="demo-urgent-pill" class="w-pill w-pill-danger">3 due soon</span>
                </div>
                <div id="demo-dues-list" class="w-body"></div>
              </div>
            </article>

            <!-- Slide 2 -->
            <article class="deck-slide" aria-hidden="true" inert>
              <div class="slide-copy">
                <p class="chap">Page 02 · Sessions, Files ZIP &amp; Teams</p>
                <h2>Straight to Session #N cases, batch ZIP &amp; teammates.</h2>
                <p>Search slides across all courses with <code>ivey /</code>, pack selected files locally into a structured <code>.zip</code>, jump directly to <code>(Session 10)</code> Prep Work, and copy Learning Team contacts in one click.</p>
                <span class="slide-hint">Skips 3 extra Canvas menu hops per class</span>
              </div>
              <div class="widget-box">
                <div class="w-head">
                  <span>9084-2 IEF · Session #10 &amp; Course Files</span>
                  <span class="w-pill">Download ZIP (3 · 14 MB)</span>
                </div>
                <div class="ses-box">
                  <div style="font-size:13px;font-weight:700">Capital Structure &amp; WACC in Practice</div>
                  <div class="ses-links">
                    <div class="ses-sec">Session Prep &amp; Batch ZIP</div>
                    <div class="ses-item"><span>Case: Teletech Corp. (A)</span><span class="ses-kind">PDF File ↗</span></div>
                    <div class="ses-item"><span>Session 10 — WACC Model.xlsx</span><span class="ses-kind">Included in ZIP</span></div>
                    <div class="ses-sec">Learning Team 4</div>
                    <div class="ses-item"><span>Alex Chen, Priya Patel, Daniel Kim</span><span class="ses-kind">Copy emails</span></div>
                  </div>
                </div>
              </div>
            </article>

            <!-- Slide 3 -->
            <article class="deck-slide" aria-hidden="true" inert>
              <div class="slide-copy">
                <p class="chap">Page 03 · Grades &amp; What-If</p>
                <h2>Factor in Class Contribution &amp; What-Ifs.</h2>
                <p>Canvas’s gradebook often leaves out <strong>Class Contribution (30%–50%)</strong> and outline weights from PDF syllabi. Enter your Contribution percentage once per course locally, and test final exam scenarios without touching your live record.</p>
                <span class="slide-hint">Try changing the Contribution or Final Exam scores →</span>
              </div>
              <div class="widget-box">
                <div class="w-head">
                  <span>9047-2 Digital Transformation</span>
                  <span class="w-pill">Graded work only</span>
                </div>
                <div class="sim-box">
                  <div class="sim-top">
                    <span id="sim-sub-out" class="d-meta">65% Canvas coursework + 35% Syllabus Contribution</span>
                    <span id="sim-pct-out" class="sim-pct">87.9%</span>
                  </div>
                  <div class="sim-row">
                    <span>Case Memo 1 (Graded on Canvas)</span>
                    <span style="font-family:var(--mono);font-size:12px">27 / 30 (90%)</span>
                  </div>
                  <div class="sim-row">
                    <span>Final Assessment (What-If / 35)</span>
                    <input id="sim-exam-s" class="sim-inp" type="number" min="0" max="35" placeholder="—" aria-label="Final assessment What-If score" />
                  </div>
                  <div class="sim-row is-contrib">
                    <span><strong>Course outline Contribution %</strong> &amp; Est.</span>
                    <span style="display:inline-flex;align-items:center;gap:5px;font-family:var(--mono);font-size:11.5px">
                      <input id="sim-contrib-w" class="sim-inp" type="number" min="0" max="80" value="35" aria-label="Contribution weight percent" />% @
                      <input id="sim-contrib-s" class="sim-inp" type="number" min="0" max="100" value="84" aria-label="Estimated contribution score" />
                    </span>
                  </div>
                </div>
              </div>
            </article>

            <!-- Slide 4 -->
            <article class="deck-slide" aria-hidden="true" inert>
              <div class="slide-copy">
                <p class="chap">Page 04 · Better Canvas &amp; Updates</p>
                <h2>Breakout room gaps, dark mode &amp; professor feedback.</h2>
                <p>Spot 2-hour gaps between classes inside Canvas Breakout Rooms, toggle a matte charcoal dark theme with clean sidebar labels on <code>learn.ivey.ca</code>, and read submission feedback, grade posts, and <code>.ics</code> schedules noise-free.</p>
                <span class="slide-hint">Press / inside Full view to search files, teams &amp; dues</span>
              </div>
              <div class="widget-box">
                <div class="w-head">
                  <span>Updates</span>
                  <div class="upd-filters">
                    <button type="button" class="upd-f is-on" data-upd-filter="all">All</button>
                    <button type="button" class="upd-f" data-upd-filter="grade">Grades</button>
                    <button type="button" class="upd-f" data-upd-filter="due">Due dates</button>
                    <button type="button" class="upd-f" data-upd-filter="inbox">Inbox</button>
                  </div>
                </div>
                <div id="demo-upd-list" class="w-body"></div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>

    <!-- Editorial Ledger -->
    <section id="ivey" class="sec">
      <div class="sec-head">
        <h2>Designed around how Ivey runs Canvas.</h2>
        <p>No accounts to register, no scripts injected into web pages, and zero telemetry.</p>
      </div>

      <div class="ledger">
        <div class="ledger-cell">
          <span class="l-tag">01 · Learning Teams</span>
          <h3>Local check-offs that survive every sync</h3>
          <p>Group assignments submitted by one teammate stay marked Missing for the other five. Check them off once in IveDue; your override never bounces back.</p>
        </div>
        <div class="ledger-cell">
          <span class="l-tag">02 · Travel &amp; Time Zones</span>
          <h3>Toronto time by default — or follow your clock</h3>
          <p>Flying to Vancouver, New York, or Shanghai for interviews won’t shift an <code>11:59 PM EST</code> submission onto the wrong day, and each card shows your local time when you travel.</p>
        </div>
        <div class="ledger-cell">
          <span class="l-tag">03 · Course Outlines &amp; Target Solver</span>
          <h3>Add Class Contribution &amp; solve target grades</h3>
          <p>Because Ivey syllabi keep Contribution weights in PDF outlines, enter your percentage once per course, see real standing, and calculate what average you need on remaining work.</p>
        </div>
        <div class="ledger-cell">
          <span class="l-tag">04 · Classroom Privacy</span>
          <h3>Hide grades everywhere &amp; search with ivey /</h3>
          <p>Mask percentages as <code>•••%</code> across Grades, Updates, and the popup before opening your laptop in class, or hit <code>/</code> to search cases, slides, and teams.</p>
        </div>
        <div class="ledger-cell">
          <span class="l-tag">05 · Course Files &amp; Teams</span>
          <h3>Batch ZIP decks &amp; copy Learning Team emails</h3>
          <p>Filter slides, Excel models, and PDFs across enabled courses and bundle them locally into one <code>.zip</code>, or copy your Learning Team roster in one click.</p>
        </div>
        <div class="ledger-cell">
          <span class="l-tag">06 · learn.ivey.ca Better Canvas</span>
          <h3>Breakout 2h gaps, dark mode &amp; tidy sidebar</h3>
          <p>Overlays your daily class schedule and 2-hour free windows above Canvas Breakout Rooms, adds readable sidebar labels, and offers a toggleable matte dark theme.</p>
        </div>
      </div>

      <div class="arch-strip">
        <div>
          <strong style="font-size:14.5px;display:block;margin-bottom:2px">Direct browser-to-Canvas architecture</strong>
          <span style="font-size:13px;color:var(--ink-2)">IveDue never sees your password or Duo 2FA. Cached course data stays in your browser.</span>
        </div>
        <div class="arch-flow" aria-label="Data flow">
          <span class="arch-node">Your Chrome</span>
          <span class="arch-arrow">⇄ read-only ⇄</span>
          <span class="arch-node">learn.ivey.ca</span>
          <span class="arch-node" style="border-style:dashed;color:var(--ink-3)">0 middle servers</span>
        </div>
      </div>
    </section>

    <!-- Single-Column Editorial Q&A -->
    <section id="faq" class="sec">
      <div class="qa-wrap">
        <div class="qa-intro">
          <h2>Common questions</h2>
          <p>Quick answers on privacy, group hand-ins, and Ivey grading.</p>
        </div>
        <div class="qa-list">
          <details class="qa-row" open>
            <summary>
              <span>Why doesn’t Canvas know my Class Contribution weight — and how does IveDue handle it?</span>
              <span class="qa-plus" aria-hidden="true">+</span>
            </summary>
            <p>Many Ivey courses leave Canvas assignment group weights at <code>0%</code> and state the real allocation (including 30%–50% Class Contribution) inside a PDF course outline. Open any course in <strong>Grades</strong> and click <strong>Course outline weights</strong> to save your split once locally.</p>
          </details>
          <details class="qa-row">
            <summary>
              <span>Does IveDue ever see my Western/Ivey login or Duo 2FA?</span>
              <span class="qa-plus" aria-hidden="true">+</span>
            </summary>
            <p>Never. You sign in to <code>learn.ivey.ca</code> in Chrome as usual. IveDue reuses your browser’s existing session for read-only requests directly to Canvas — nothing is proxied or sent anywhere else. Whenever you open a Canvas page, IveDue refreshes automatically.</p>
          </details>
          <details class="qa-row">
            <summary>
              <span>Why does Canvas still say “Missing” after my teammate uploaded our group report?</span>
              <span class="qa-plus" aria-hidden="true">+</span>
            </summary>
            <p>When an assignment is created as an individual Canvas submission rather than linked to a Canvas Group Set, only the uploader’s account turns green. Checking it off in IveDue clears it locally without altering Canvas.</p>
          </details>
          <details class="qa-row">
            <summary>
              <span>What happens when a new term like Winter starts?</span>
              <span class="qa-plus" aria-hidden="true">+</span>
            </summary>
            <p>IveDue switches terms automatically: upcoming courses appear within 14 days of their start date while Fall finals finish, then past-term courses turn off once the new term begins. You can also toggle any course manually in Settings.</p>
          </details>
          <details class="qa-row">
            <summary>
              <span>Can IveDue modify, submit, or mark anything on my Canvas account?</span>
              <span class="qa-plus" aria-hidden="true">+</span>
            </summary>
            <p>No. IveDue is strictly read-only. Check-offs, read states, custom outline weights, and What-If scores stay inside your browser.</p>
          </details>
          <details class="qa-row">
            <summary>
              <span>Which browsers are supported, and is it open source?</span>
              <span class="qa-plus" aria-hidden="true">+</span>
            </summary>
            <p>Works in Google Chrome, Arc, Brave, and Edge (regular profiles signed in to Canvas). Free and open source under the MIT License.</p>
          </details>
        </div>
      </div>
    </section>
  </main>

  <footer>
    <div class="wrap foot-in">
      <div>
        <strong>IveDue</strong> · Built by <a href="https://hangchicken.com" target="_blank" rel="noopener noreferrer">Steve Jin</a> · Sanitization by <a href="https://github.com/cure53/DOMPurify" target="_blank" rel="noopener noreferrer">DOMPurify (@cure53)</a> · ZIP bundling by <a href="https://github.com/101arrowz/fflate" target="_blank" rel="noopener noreferrer">fflate (@101arrowz)</a>.
        <div style="font-size:12px;color:var(--ink-3);margin-top:3px">Independent student project — not affiliated with or endorsed by Ivey Business School, Western University, or Instructure.</div>
      </div>
      <div class="foot-links">
        <a href="${CWS_URL}" target="_blank" rel="noopener noreferrer">Chrome Web Store</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="https://github.com/HangChicken/IveDue" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a href="https://hangchicken.com" target="_blank" rel="noopener noreferrer">hangchicken.com</a>
      </div>
    </div>
  </footer>

  <dialog id="demo-video-modal" class="demo-dialog" aria-label="IveDue 24-second product tour">
    <div class="demo-dialog-head">
      <strong style="font-size:14px">IveDue v1.3 · 24-second product tour</strong>
      <button id="close-demo-btn" class="btn btn-sm" type="button" aria-label="Close video">Close</button>
    </div>
    <video id="demo-video-el" controls playsinline preload="none" poster="/ivedue-demo-poster.jpg">
      <source src="/ivedue-demo.mp4" type="video/mp4" />
    </video>
  </dialog>

  <script src="/demo.js?v=1.3.0"></script>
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
    body { max-width: 680px; margin: 48px auto; padding: 0 20px; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; color: #161817; background: #f7f5f0; }
    h1 { font-size: 26px; margin-bottom: 4px; }
    h2 { font-size: 18px; margin-top: 32px; }
    .muted { color: #5a5e5a; font-size: 14px; }
    li { margin: 6px 0; }
    a { color: #0d5245; }
    @media (prefers-color-scheme: dark) {
      body { background: #101412; color: #edf1ee; }
      .muted { color: #a5afa9; }
      a { color: #6ee7cb; }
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
    <li>Your courses, their navigation tabs, module outlines, course files/folders, and Learning Team memberships.</li>
    <li>Assignments, due dates, submission status, instructor submission comments, assignment group weights and scores, calendar events, planner items, course announcements, recent activity notifications, and Canvas Inbox message summaries.</li>
  </ul>
  <p>Optional page enhancements on <code>learn.ivey.ca/*</code> (dark mode, sidebar labels, and the Breakout Rooms free-gap assistant) run strictly locally inside your browser without altering external forms or auto-submitting bookings. IveDue never reads your password and only accesses <code>learn.ivey.ca</code>.</p>

  <h2>Where the data is stored</h2>
  <ul>
    <li>All data is stored locally in your browser using <code>chrome.storage.local</code>.</li>
    <li>This includes your own check-offs and settings (enabled courses, toolbar badge mode, local syllabus/Contribution weights, grade privacy toggle, time zone, theme).</li>
    <li>No data is transmitted to the developer or any other server. There are no analytics, tracking, advertising or remote code.</li>
    <li>Images from external websites inside assignment descriptions are not loaded automatically; they are shown as links instead.</li>
  </ul>

  <h2>Your control</h2>
  <ul>
    <li>Settings → Data lets you clear cached Canvas data (with or without check-offs) or use <strong>Sign out of IveDue</strong> at any time.</li>
    <li>If your Canvas session stays signed out for 7 days, IveDue automatically clears cached Canvas data.</li>
    <li>Uninstalling the extension removes all of its stored data from your browser.</li>
  </ul>

  <h2>Permissions</h2>
  <ul>
    <li><code>storage</code> — save your due list and settings locally.</li>
    <li><code>alarms</code> — refresh in the background at most every 20 minutes.</li>
    <li>Host access to <code>https://learn.ivey.ca/*</code> — read your Canvas data with your existing sign-in.</li>
  </ul>

  <h2>Limited Use</h2>
  <p>The use of information received from Canvas adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to show you your own schedule and course standing and is never transferred, sold, or used for any other purpose.</p>

  <h2>Contact</h2>
  <p>Questions: Steve (Qihang) Jin — <a href="mailto:sjin.msc2027@ivey.ca">sjin.msc2027@ivey.ca</a> · <a href="https://github.com/HangChicken/IveDue/issues" rel="noopener noreferrer">GitHub Issues</a> · <a href="https://x.com/Hangchicken" rel="noopener noreferrer">x.com/Hangchicken</a></p>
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
    body { max-width: 680px; margin: 48px auto; padding: 0 20px; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; color: #161817; background: #f7f5f0; }
    h1 { font-size: 26px; margin-bottom: 4px; }
    h2 { font-size: 18px; margin-top: 28px; }
    .muted { color: #5a5e5a; font-size: 14px; }
    a { color: #0d5245; }
    @media (prefers-color-scheme: dark) {
      body { background: #101412; color: #edf1ee; }
      .muted { color: #a5afa9; }
      a { color: #6ee7cb; }
    }
  </style>
</head>
<body>
  <p class="muted"><a href="/">← Back to IveDue</a></p>
  <h1>Terms of Use</h1>
  <p class="muted">IveDue · Last updated: November 28, 2026</p>
  <p>IveDue is a free, open-source student helper provided “as is” under the <a href="https://github.com/HangChicken/IveDue/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>, without warranty of any kind.</p>
  <h2>Academic Responsibility</h2>
  <p>Always verify official deadlines, exam rooms, and final syllabus grading rules directly on <code>learn.ivey.ca</code>. Local check-offs, syllabus/Contribution weights, and What-If simulations are personal planning aids and do not modify official university records.</p>
  <h2>Non-Affiliation</h2>
  <p>IveDue is an independent student project and is not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure Inc.</p>
</body>
</html>
`;

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (
      (pathname === "/ivedue-demo.mp4" || pathname === "/ivedue-demo-poster.jpg") &&
      env?.ASSETS &&
      typeof env.ASSETS.fetch === "function"
    ) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === "/" || pathname === "/index.html") {
      return new Response(HOME_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; media-src 'self'; base-uri 'none'; form-action 'none'",
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
          "cache-control": "public, max-age=0, must-revalidate"
        }
      });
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

    if (pathname === "/privacy" || pathname === "/privacy/") {
      return new Response(PRIVACY_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
          "cache-control": "public, max-age=0, must-revalidate"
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
          "cache-control": "public, max-age=0, must-revalidate"
        }
      });
    }

    return new Response("Not found", { status: 404 });
  }
};
