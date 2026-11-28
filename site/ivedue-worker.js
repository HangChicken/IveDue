/**
 * Cloudflare Worker for https://ivedue.hangchicken.com
 * Routes:
 *   GET /          -> IveDue overview & interactive demo
 *   GET /demo.js   -> Interactive demo logic (strict CSP `script-src 'self'`)
 *   GET /privacy   -> Chrome Web Store compliant Privacy Policy
 */

const ICON_SVG = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="6" fill="currentColor"/><rect x="6.5" y="6.2" width="11" height="2.1" rx="1.05" fill="#a7f3d0"/><path d="M7.5 13.2l3 3 6-6.2" fill="none" stroke="#ffffff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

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

  const items = [
    {
      id: "dt-handbook",
      course: "9047-2 DT",
      slot: "0",
      title: "DIGITAL LEADERSHIP HANDBOOK",
      dueLabel: "Today · 11:59 PM",
      relLabel: "in 8h",
      pts: "35 pts",
      subType: "File upload",
      hub: "Session Summary",
      jumpLabel: "Open ↗",
      isGroup: true,
      missing: true,
      checked: false,
      expanded: true,
      day: 29,
      desc: "Prepare an actionable team handbook synthesizing frameworks from Sessions 1–10. One member uploads on behalf of the learning team."
    },
    {
      id: "de1-memo",
      course: "9073-1 DE1",
      slot: "1",
      title: "CLOUD ANALYTICS CASE MEMO",
      dueLabel: "Mon, Nov 30 · 11:59 PM",
      relLabel: "tomorrow",
      pts: "20 pts",
      subType: "File upload",
      hub: "Modules",
      jumpLabel: "Open ↗",
      isNew: true,
      ddlChanged: "Moved from Nov 28 → Nov 30",
      checked: false,
      expanded: false,
      day: 30,
      desc: "2-page executive memo evaluating unit economics and migration risk."
    },
    {
      id: "ief-class",
      course: "9084-2 IEF",
      slot: "2",
      title: "9084-Ivey Essentials Finance (Session 10)",
      dueLabel: "Mon, Nov 30 · 9:40 AM – 11:00 AM",
      relLabel: "tomorrow",
      pts: "1340",
      subType: "",
      hub: "Modules",
      jumpLabel: "Modules ↗",
      kind: "class",
      checked: false,
      expanded: false,
      day: 30,
      desc: "Jumps straight to Modules instead of forcing an extra click through the Canvas Calendar."
    },
    {
      id: "dt-exam",
      course: "9047-2 DT",
      slot: "0",
      title: "9047-2 Final Exam",
      dueLabel: "Thu, Dec 3 · 2:00 PM – 5:00 PM",
      relLabel: "in 4 days",
      pts: "Room 1340",
      subType: "",
      hub: "Syllabus",
      jumpLabel: "Calendar ↗",
      kind: "exam",
      checked: false,
      expanded: false,
      day: 3,
      desc: "Pulled automatically from your Canvas calendar and highlighted as an Exam so it never blends in with regular classes."
    }
  ];

  let mode = "agenda";
  let filter = "all";
  let selectedDay = 29;
  const demoBody = document.getElementById("demo-body");
  const urgentPill = document.getElementById("demo-urgent-pill");

  function renderDemo() {
    if (!demoBody) return;
    const urgentItems = items.filter((i) => !i.checked && i.kind !== "class");
    const hasMissing = items.some((i) => i.missing && !i.checked);
    if (urgentPill) {
      urgentPill.textContent = urgentItems.length ? urgentItems.length + " due soon" : "All clear";
      urgentPill.className = "pill" + (hasMissing ? " pill-danger" : "");
    }

    document.querySelectorAll("[data-demo-mode]").forEach((b) => {
      const active = b.getAttribute("data-demo-mode") === mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });

    demoBody.textContent = "";

    if (mode === "calendar") {
      const calWrap = document.createElement("div");
      calWrap.className = "cal-demo";
      const days = [
        { d: 29, m: "Nov" },
        { d: 30, m: "Nov" },
        { d: 1, m: "Dec" },
        { d: 2, m: "Dec" },
        { d: 3, m: "Dec" },
        { d: 4, m: "Dec" },
        { d: 5, m: "Dec" }
      ];
      const strip = document.createElement("div");
      strip.className = "cal-strip";
      days.forEach((cell) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cal-cell" + (cell.d === selectedDay ? " sel" : "") + (cell.d === 29 ? " today" : "");
        const num = document.createElement("span");
        num.className = "cal-num";
        num.textContent = cell.m + " " + cell.d;
        btn.appendChild(num);

        items.filter((it) => it.day === cell.d).forEach((it) => {
          const chip = document.createElement("span");
          chip.className = "cal-chip slot-" + it.slot + (it.kind === "exam" ? " exam" : "") + (it.checked ? " done" : "");
          chip.textContent = it.kind === "exam" ? "Exam · " + it.course : it.course;
          btn.appendChild(chip);
        });

        btn.addEventListener("click", () => {
          selectedDay = cell.d;
          renderDemo();
        });
        strip.appendChild(btn);
      });
      calWrap.appendChild(strip);

      const dayItems = items.filter((it) => it.day === selectedDay);
      if (dayItems.length === 0) {
        const empty = document.createElement("p");
        empty.className = "demo-empty";
        empty.textContent = "Nothing due on this day.";
        calWrap.appendChild(empty);
      } else {
        dayItems.forEach((it) => calWrap.appendChild(buildCard(it)));
      }
      demoBody.appendChild(calWrap);
      return;
    }

    const filterRow = document.createElement("div");
    filterRow.className = "f-bar";
    const taskCount = items.filter((i) => i.kind !== "class").length;
    const classCount = items.filter((i) => i.kind === "class").length;
    [
      ["all", "All " + items.length],
      ["tasks", "Due & Exams " + taskCount],
      ["classes", "Classes " + classCount]
    ].forEach(([key, label]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "f-pill" + (filter === key ? " active" : "");
      b.textContent = label;
      b.addEventListener("click", () => {
        filter = key;
        renderDemo();
      });
      filterRow.appendChild(b);
    });
    demoBody.appendChild(filterRow);

    const visible = items.filter((it) => {
      if (filter === "tasks") return it.kind !== "class";
      if (filter === "classes") return it.kind === "class";
      return true;
    });
    visible.forEach((it) => demoBody.appendChild(buildCard(it)));
  }

  function badge(text, cls) {
    const s = document.createElement("span");
    s.className = "bdg " + (cls || "");
    s.textContent = text;
    return s;
  }

  function buildCard(it) {
    const card = document.createElement("div");
    card.className =
      "d-card" +
      (it.checked ? " is-done" : "") +
      (it.missing && !it.checked ? " is-overdue" : "") +
      (it.kind === "exam" && !it.checked ? " is-exam" : "") +
      (it.kind === "class" && !it.checked ? " is-class" : "");

    const row = document.createElement("div");
    row.className = "d-row";

    const chk = document.createElement("button");
    chk.type = "button";
    chk.className = "d-chk" + (it.checked ? " checked" : "");
    chk.setAttribute("aria-label", "Check off " + it.title);
    chk.title = it.checked ? "Uncheck" : "Mark as done locally";
    chk.textContent = it.checked ? "✓" : "";
    chk.addEventListener("click", (e) => {
      e.stopPropagation();
      it.checked = !it.checked;
      renderDemo();
    });

    const main = document.createElement("button");
    main.type = "button";
    main.className = "d-main";
    main.addEventListener("click", () => {
      it.expanded = !it.expanded;
      it.isNew = false;
      renderDemo();
    });

    const top = document.createElement("div");
    top.className = "d-top";
    const chip = document.createElement("span");
    chip.className = "c-chip slot-" + it.slot;
    chip.textContent = it.course;
    top.appendChild(chip);

    if (it.kind === "exam") top.appendChild(badge("Exam", "bdg-exam"));
    if (it.kind === "class") top.appendChild(badge("Class", "bdg-subtle"));
    if (it.isGroup) top.appendChild(badge("Group", ""));
    if (it.missing && !it.checked) top.appendChild(badge("Missing", "bdg-danger"));
    if (it.checked && it.missing) top.appendChild(badge("Checked off", "bdg-ok"));
    if (it.isNew && !it.checked) top.appendChild(badge("New", "bdg-ok"));
    if (it.ddlChanged) top.appendChild(badge("DDL changed", "bdg-warn"));

    const title = document.createElement("div");
    title.className = "d-title";
    title.textContent = it.title;

    const meta = document.createElement("div");
    meta.className = "d-meta";
    meta.textContent = [it.dueLabel, !it.checked ? it.relLabel : "Cleared", it.pts, it.subType].filter(Boolean).join(" · ");

    main.append(top, title, meta);

    const jump = document.createElement("span");
    jump.className = "d-jump";
    jump.textContent = it.jumpLabel || "Open ↗";

    row.append(chk, main, jump);
    card.appendChild(row);

    if (it.expanded) {
      const drawer = document.createElement("div");
      drawer.className = "d-drawer";
      if (it.ddlChanged) {
        const note = document.createElement("div");
        note.className = "d-ddl-note";
        const span = document.createElement("span");
        span.textContent = "Deadline updated: " + it.ddlChanged;
        const ack = document.createElement("button");
        ack.type = "button";
        ack.className = "d-ack";
        ack.textContent = "Got it";
        ack.addEventListener("click", () => {
          it.ddlChanged = null;
          renderDemo();
        });
        note.append(span, ack);
        drawer.appendChild(note);
      }
      const p = document.createElement("p");
      p.textContent = it.desc;
      const foot = document.createElement("div");
      foot.className = "d-foot";
      const b1 = document.createElement("span");
      b1.className = "d-btn-primary";
      b1.textContent = (it.kind === "class" ? "Open Modules" : it.kind === "exam" ? "Open in Calendar" : "Open Assignment") + " ↗";
      const b2 = document.createElement("span");
      b2.className = "d-btn-sec";
      b2.textContent = "Open " + it.hub + " ↗";
      foot.append(b1, b2);
      drawer.append(p, foot);
      card.appendChild(drawer);
    }

    return card;
  }

  document.querySelectorAll("[data-demo-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      mode = btn.getAttribute("data-demo-mode");
      renderDemo();
    });
  });

  renderDemo();
})();
`;

const HOME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>IveDue — Never miss an Ivey deadline again</title>
  <meta name="description" content="A clean, private Chrome extension that puts all your Ivey Canvas assignments, exams, and classes in one click." />
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect x='2' y='2' width='20' height='20' rx='6' fill='%230f5c4d'/%3E%3Crect x='6.5' y='6.2' width='11' height='2.1' rx='1.05' fill='%23a7f3d0'/%3E%3Cpath d='M7.5 13.2l3 3 6-6.2' fill='none' stroke='%23fff' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E" />
  <style>
    :root {
      --bg: #fbfbfa;
      --surface: #ffffff;
      --surface-2: #f4f4f2;
      --ink: #171817;
      --muted: #5a5d58;
      --faint: #8b8e88;
      --line: #e5e6e2;
      --accent: #0f5c4d;
      --accent-hover: #0b463b;
      --accent-soft: #e6f2ef;
      --accent-text: #0d5244;
      --danger: #b42318;
      --danger-soft: #fdf0ef;
      --warn: #9a5a00;
      --warn-soft: #fdf5e8;
      --exam: #b45309;
      --exam-soft: #fef3c7;
      --shadow: 0 1px 2px rgba(16,18,16,.05), 0 14px 38px -12px rgba(16,24,20,.10);
      --font: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Inter, sans-serif;
      --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      color-scheme: light;
    }
    :root[data-theme="dark"] {
      --bg: #0f1110;
      --surface: #171a18;
      --surface-2: #1f2321;
      --ink: #ecefec;
      --muted: #a3aaa5;
      --faint: #6f7772;
      --line: #292e2b;
      --accent: #4fb8a1;
      --accent-hover: #6bc9b4;
      --accent-soft: #15302a;
      --accent-text: #7fd3bf;
      --danger: #f07167;
      --danger-soft: #3a1d1b;
      --warn: #e0a33e;
      --warn-soft: #33281a;
      --exam: #f59e0b;
      --exam-soft: #332510;
      --shadow: 0 1px 2px rgba(0,0,0,.4), 0 20px 48px -14px rgba(0,0,0,.65);
      color-scheme: dark;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #0f1110; --surface: #171a18; --surface-2: #1f2321;
        --ink: #ecefec; --muted: #a3aaa5; --faint: #6f7772; --line: #292e2b;
        --accent: #4fb8a1; --accent-hover: #6bc9b4; --accent-soft: #15302a; --accent-text: #7fd3bf;
        --danger: #f07167; --danger-soft: #3a1d1b; --warn: #e0a33e; --warn-soft: #33281a;
        --exam: #f59e0b; --exam-soft: #332510;
        --shadow: 0 1px 2px rgba(0,0,0,.4), 0 20px 48px -14px rgba(0,0,0,.65);
        color-scheme: dark;
      }
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body { margin: 0; font-family: var(--font); background: var(--bg); color: var(--ink); line-height: 1.55; -webkit-font-smoothing: antialiased; }
    a { color: var(--accent-text); text-decoration: none; }
    a:hover { text-decoration: underline; }
    button { font: inherit; color: inherit; cursor: pointer; }
    .wrap { max-width: 920px; margin: 0 auto; padding: 0 22px; }

    /* Navbar */
    .nav {
      position: sticky; top: 0; z-index: 20; border-bottom: 1px solid var(--line);
      background: color-mix(in srgb, var(--bg) 86%, transparent); backdrop-filter: blur(12px);
    }
    .nav-in { display: flex; align-items: center; justify-content: space-between; height: 58px; gap: 16px; }
    .brand { display: inline-flex; align-items: center; gap: 9px; font-weight: 700; font-size: 16px; color: var(--ink); letter-spacing: -0.01em; }
    .brand:hover { text-decoration: none; }
    .brand svg { color: var(--accent); }
    .nav-links { display: flex; align-items: center; gap: 18px; font-size: 14px; color: var(--muted); }
    .nav-links a { color: var(--muted); }
    .nav-links a:hover { color: var(--ink); text-decoration: none; }
    .theme-btn {
      width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--line);
      background: var(--surface); display: grid; place-items: center; font-size: 14px;
    }

    /* Hero */
    .hero { padding: 64px 0 34px; text-align: center; }
    .eyebrow {
      display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent-text); font-size: 12.5px; font-weight: 600;
    }
    h1 {
      margin: 16px auto 14px; max-width: 680px; font-size: clamp(2rem, 5vw, 3.1rem);
      line-height: 1.08; letter-spacing: -0.03em; font-weight: 760;
    }
    .lead { margin: 0 auto 26px; max-width: 560px; font-size: 16.5px; color: var(--muted); }
    .cta-row { display: flex; justify-content: center; flex-wrap: wrap; gap: 12px; }
    .btn {
      display: inline-flex; align-items: center; gap: 8px; min-height: 42px; padding: 0 18px;
      border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
      color: var(--ink); font-size: 14px; font-weight: 600; text-decoration: none;
      transition: transform .12s ease, background .15s ease;
    }
    .btn:hover { background: var(--surface-2); text-decoration: none; }
    .btn:active { transform: scale(.98); }
    .btn-primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    :root[data-theme="dark"] .btn-primary { color: #08221c; }
    .btn-primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); }
    .hero-note { margin-top: 12px; font-size: 12.5px; color: var(--faint); }

    /* Interactive Demo Window */
    .demo-wrap { margin: 20px auto 58px; }
    .demo-caption { text-align: center; font-size: 12.5px; color: var(--muted); margin-bottom: 10px; }
    .demo-win {
      border: 1px solid var(--line); border-radius: 14px; background: var(--surface);
      box-shadow: var(--shadow); overflow: hidden; text-align: left;
    }
    .demo-bar {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;
      padding: 12px 16px; border-bottom: 1px solid var(--line); background: var(--surface-2);
    }
    .demo-bar-left, .demo-bar-right { display: flex; align-items: center; gap: 10px; }
    .demo-brand { display: inline-flex; align-items: center; gap: 7px; font-weight: 700; font-size: 14px; }
    .demo-brand svg { color: var(--accent); width: 18px; height: 18px; }
    .pill { padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; background: var(--accent-soft); color: var(--accent-text); }
    .pill-danger { background: var(--danger-soft); color: var(--danger); }
    .tz-tag { font-family: var(--mono); font-size: 11px; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); }
    .seg { display: inline-flex; padding: 2px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); }
    .seg button { border: 0; background: transparent; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; color: var(--muted); }
    .seg button.active { background: var(--accent-soft); color: var(--accent-text); }

    .f-bar { display: inline-flex; gap: 3px; padding: 3px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface-2); justify-self: start; margin-bottom: 2px; }
    .f-pill { border: 0; background: transparent; padding: 3px 9px; border-radius: 6px; font-size: 11.5px; font-weight: 500; color: var(--muted); }
    .f-pill.active { background: var(--surface); color: var(--ink); font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,.06); }

    .demo-body { padding: 14px; display: grid; gap: 8px; }
    .d-card { border: 1px solid var(--line); border-radius: 10px; background: var(--bg); overflow: hidden; }
    .d-card.is-overdue { border-left: 3px solid var(--danger); }
    .d-card.is-exam { border-left: 3px solid var(--exam); }
    .d-card.is-class { opacity: .92; }
    .d-card.is-done .d-title { text-decoration: line-through; color: var(--faint); }
    .d-row { display: flex; align-items: stretch; }
    .d-chk {
      width: 20px; height: 20px; margin: 13px 0 0 12px; border-radius: 6px;
      border: 1.5px solid var(--faint); background: var(--surface); font-size: 12px; font-weight: 700;
      display: grid; place-items: center; flex: none;
    }
    .d-chk.checked { background: var(--accent); border-color: var(--accent); color: #fff; }
    .d-main { flex: 1; min-width: 0; border: 0; background: transparent; text-align: left; padding: 10px 12px; display: grid; gap: 3px; }
    .d-top { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .c-chip { font-size: 11px; font-weight: 700; padding: 1px 6px; border-radius: 4px; }
    .slot-0 { background: rgba(15,118,110,.14); color: var(--accent-text); }
    .slot-1 { background: rgba(79,70,229,.14); color: #6366f1; }
    .slot-2 { background: rgba(180,83,9,.15); color: #d97706; }
    .bdg { font-size: 11px; font-weight: 600; padding: 1px 6px; border-radius: 4px; background: var(--surface-2); color: var(--muted); border: 1px solid var(--line); }
    .bdg-danger { background: var(--danger-soft); color: var(--danger); border-color: transparent; }
    .bdg-ok { background: var(--accent-soft); color: var(--accent-text); border-color: transparent; }
    .bdg-warn { background: var(--warn-soft); color: var(--warn); border-color: transparent; }
    .bdg-exam { background: var(--exam-soft); color: var(--exam); border-color: transparent; }
    .bdg-subtle { background: transparent; color: var(--faint); }
    .d-title { font-size: 14px; font-weight: 620; }
    .d-meta { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .d-jump { display: flex; align-items: center; padding: 0 14px; border-left: 1px solid var(--line); font-size: 12px; font-weight: 600; color: var(--accent-text); white-space: nowrap; }
    .d-drawer { border-top: 1px solid var(--line); padding: 12px 16px 14px 44px; background: var(--surface); font-size: 13px; color: var(--muted); display: grid; gap: 10px; }
    .d-drawer p { margin: 0; color: var(--ink); }
    .d-ddl-note { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px; border-radius: 6px; background: var(--warn-soft); color: var(--warn); font-size: 12px; font-weight: 500; }
    .d-ack { border: 0; border-radius: 5px; padding: 3px 8px; background: var(--surface); color: var(--ink); font-size: 11.5px; font-weight: 600; }
    .d-foot { display: flex; flex-wrap: wrap; gap: 8px; }
    .d-btn-primary, .d-btn-sec { padding: 5px 11px; border-radius: 6px; font-size: 12px; font-weight: 600; }
    .d-btn-primary { background: var(--accent); color: #fff; }
    :root[data-theme="dark"] .d-btn-primary { color: #08221c; }
    .d-btn-sec { border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); }

    .cal-strip { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; margin-bottom: 10px; }
    .cal-cell { border: 1px solid var(--line); border-radius: 8px; background: var(--bg); padding: 8px 6px; min-height: 70px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
    .cal-cell.sel { box-shadow: inset 0 0 0 1.5px var(--accent); }
    .cal-num { font-size: 11px; font-weight: 600; color: var(--muted); }
    .cal-cell.today .cal-num { color: var(--accent-text); font-weight: 700; }
    .cal-chip { font-size: 10.5px; font-weight: 600; padding: 1px 5px; border-radius: 4px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cal-chip.exam { background: var(--exam-soft); color: var(--exam); }
    .cal-chip.done { opacity: .45; text-decoration: line-through; }
    .demo-empty { text-align: center; color: var(--faint); font-size: 13px; margin: 16px 0; }

    /* Sections */
    .sec { padding: 48px 0; border-top: 1px solid var(--line); }
    .sec-head { max-width: 560px; margin-bottom: 24px; }
    .sec-head h2 { margin: 0 0 6px; font-size: 22px; letter-spacing: -0.02em; }
    .sec-head p { margin: 0; color: var(--muted); font-size: 14.5px; }

    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .f-card { padding: 18px 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
    .f-card h3 { margin: 0 0 5px; font-size: 15.5px; letter-spacing: -0.01em; }
    .f-card p { margin: 0; font-size: 13.5px; color: var(--muted); }

    /* Footer */
    footer { padding: 34px 0 48px; border-top: 1px solid var(--line); font-size: 13px; color: var(--faint); }
    .foot-row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
    .foot-links { display: flex; gap: 16px; }

    /* Modal */
    dialog {
      border: 1px solid var(--line); border-radius: 14px; padding: 22px 24px; max-width: 440px; width: 92vw;
      background: var(--surface); color: var(--ink); box-shadow: var(--shadow);
    }
    dialog::backdrop { background: rgba(0,0,0,.45); backdrop-filter: blur(3px); }
    dialog h3 { margin: 0 0 8px; font-size: 17px; }
    dialog p, dialog ol { font-size: 14px; color: var(--muted); }
    dialog ol { padding-left: 20px; margin: 10px 0 18px; }
    dialog code { font-family: var(--mono); font-size: 12.5px; background: var(--surface-2); padding: 1px 5px; border-radius: 4px; color: var(--ink); }

    @media (max-width: 680px) {
      .grid-2, .grid-3 { grid-template-columns: 1fr; }
      .cal-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .d-jump { display: none; }
      .d-drawer { padding-left: 16px; }
      .nav-links .hide-sm { display: none; }
    }
  </style>
</head>
<body>
  <header class="nav">
    <div class="wrap nav-in">
      <a class="brand" href="/">${ICON_SVG}<span>IveDue</span></a>
      <nav class="nav-links" aria-label="Primary">
        <a class="hide-sm" href="#features">Features</a>
        <a class="hide-sm" href="#privacy-design">Privacy</a>
        <a href="/privacy">Policy</a>
        <a href="https://github.com/HangChicken/IveDue" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
        <button id="theme-btn" class="theme-btn" type="button" aria-label="Toggle theme" title="Light / Dark">◐</button>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <section class="hero">
      <span class="eyebrow">Free &amp; Open Source · Built for Ivey Canvas</span>
      <h1>Never miss an Ivey deadline again.</h1>
      <p class="lead">All your Canvas assignments, exams, and classes in one clean Chrome popup and calendar — with direct jumps to session pages and one-click group check-offs.</p>
      <div class="cta-row">
        <button type="button" class="btn btn-primary" data-open-install>Add to Chrome · Review Pending</button>
        <a class="btn" href="https://github.com/HangChicken/IveDue" target="_blank" rel="noopener noreferrer">View on GitHub ↗</a>
      </div>
      <p class="hero-note">Runs locally in Chrome · Strictly read-only · Inspired by UWaterloo’s WatToDue</p>
    </section>

    <section class="demo-wrap" aria-label="Interactive preview">
      <p class="demo-caption">↓ Live preview (sample courses) — filter tasks, check off a group hand-in, or click any item</p>
      <div class="demo-win">
        <div class="demo-bar">
          <div class="demo-bar-left">
            <span class="demo-brand">${ICON_SVG}<span>IveDue</span></span>
            <span id="demo-urgent-pill" class="pill pill-danger">3 due soon</span>
          </div>
          <div class="demo-bar-right">
            <div class="seg" role="tablist" aria-label="Demo layout">
              <button type="button" role="tab" data-demo-mode="agenda" aria-selected="true" class="active">Agenda</button>
              <button type="button" role="tab" data-demo-mode="calendar" aria-selected="false">Calendar</button>
            </div>
            <span class="tz-tag" title="Locked to America/Toronto">EST</span>
          </div>
        </div>
        <div id="demo-body" class="demo-body"></div>
      </div>
    </section>

    <section id="features" class="sec">
      <div class="sec-head">
        <h2>Made for how Ivey courses actually run</h2>
        <p>Less hunting through tabs and calendars, more knowing what’s due next.</p>
      </div>
      <div class="grid-2">
        <article class="f-card">
          <h3>Everything due, separated from clutter</h3>
          <p>Highlights exams and graded assignments while keeping routine class sessions filterable and out of your urgent badge count.</p>
        </article>
        <article class="f-card">
          <h3>One click to the right course page</h3>
          <p>Jumps straight to assignments, session details, Session Summary, or Modules — without extra detours through the Canvas calendar.</p>
        </article>
        <article class="f-card">
          <h3>Clear group “Missing” badges</h3>
          <p>When a teammate uploads your group report, check it off locally in one click so false red Missing badges stay cleared.</p>
        </article>
        <article class="f-card">
          <h3>Stays on Toronto time</h3>
          <p>Travelling or home for break? <code>11:59 PM</code> deadlines stay on the right Toronto calendar day automatically.</p>
        </article>
      </div>
    </section>

    <section id="privacy-design" class="sec">
      <div class="sec-head">
        <h2>Private by design</h2>
        <p>Your courses, deadlines, and sign-in stay in your own browser.</p>
      </div>
      <div class="grid-3">
        <article class="f-card">
          <h3>No external servers</h3>
          <p>Everything is stored locally in Chrome. No accounts to create, no analytics, and nothing sent to third parties.</p>
        </article>
        <article class="f-card">
          <h3>Read-only access</h3>
          <p>Uses your existing <code>learn.ivey.ca</code> session to read schedules only. Never edits, submits, or alters Canvas pages.</p>
        </article>
        <article class="f-card">
          <h3>100% open source</h3>
          <p>Lightweight vanilla JavaScript with zero external scripts — every line is public and auditable on GitHub.</p>
        </article>
      </div>
    </section>
  </main>

  <footer>
    <div class="wrap">
      <div class="foot-row">
        <span>Built by <a href="https://hangchicken.com">Steve Jin</a></span>
        <div class="foot-links">
          <a href="https://hangchicken.com/#projects">All Projects</a>
          <a href="/privacy">Privacy Policy</a>
          <a href="https://github.com/HangChicken/IveDue" target="_blank" rel="noopener noreferrer">GitHub</a>
        </div>
      </div>
      <p style="margin:0">IveDue is an independent student project and is not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure.</p>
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
    <button type="button" class="btn btn-primary" data-close-install style="width:100%;justify-content:center">Got it</button>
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
  <style>
    body { max-width: 680px; margin: 48px auto; padding: 0 20px; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1a1a1a; background: #fbfbfa; }
    h1 { font-size: 26px; margin-bottom: 4px; }
    h2 { font-size: 18px; margin-top: 32px; }
    .muted { color: #6b6b66; font-size: 14px; }
    li { margin: 6px 0; }
    a { color: #0f5c4d; }
    @media (prefers-color-scheme: dark) {
      body { background: #0f1110; color: #ecefec; }
      .muted { color: #9aa19c; }
      a { color: #6bc9b4; }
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
    <li>Assignments, due dates, submission status and scores, calendar events, planner items, course announcements, recent activity notifications, and Canvas Inbox message summaries.</li>
  </ul>
  <p>It never submits, edits, deletes or marks anything in Canvas. It does not read your password and only accesses <code>learn.ivey.ca</code> (and the Canvas file storage domain it redirects to when an assignment description contains a Canvas-hosted image).</p>

  <h2>Where the data is stored</h2>
  <ul>
    <li>All data is stored locally in your browser using <code>chrome.storage.local</code>.</li>
    <li>This includes your own check-offs and settings (enabled courses, toolbar badge mode, time zone, theme).</li>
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
  <p>The use of information received from Canvas adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to show you your own due dates and is never transferred, sold, or used for any other purpose.</p>

  <h2>Contact</h2>
  <p>Questions: Steve (Qihang) Jin — <a href="mailto:sjin.msc2027@ivey.ca">sjin.msc2027@ivey.ca</a> · <a href="https://x.com/Hangchicken" rel="noopener noreferrer">x.com/Hangchicken</a></p>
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

    if (pathname === "/privacy" || pathname === "/privacy/") {
      return new Response(PRIVACY_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
          "cache-control": "public, max-age=3600"
        }
      });
    }

    return new Response("Not found", { status: 404 });
  }
};
