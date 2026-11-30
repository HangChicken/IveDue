// Local learn.ivey.ca simulator for visual end-to-end checks of the IveDue extension.
//
//   node tests/sim/server.mjs            # https://127.0.0.1:8443
//
// Launch Chrome with:
//   --host-resolver-rules="MAP learn.ivey.ca 127.0.0.1:8443, MAP rooms.ivey.test 127.0.0.1:8443"
//   --ignore-certificate-errors --load-extension=<repo>/extension
//
// learn.ivey.ca serves Canvas-shaped pages and /api/v1 JSON. rooms.ivey.test serves a
// stand-in for the cross-origin Breakout Rooms LTI tool (real DOM unknown; layout copied
// from a screenshot of the real tool).

import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as F from "./fixtures.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.SIM_PORT || 8443);

const json = (res, data) => {
  res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
};
const html = (res, body) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(body);
};

function api(url, res) {
  const p = url.pathname;
  let m;
  if (p === "/api/v1/users/self") return json(res, { id: "100001", name: "Steve Jin", short_name: "Steve", sortable_name: "Jin, Steve" });
  if (p === "/api/v1/courses") return json(res, F.courses());
  if ((m = p.match(/^\/api\/v1\/courses\/(\d+)\/tabs$/))) return json(res, F.tabs(m[1]));
  if ((m = p.match(/^\/api\/v1\/courses\/(\d+)\/modules$/))) return json(res, F.modules(m[1]));
  if ((m = p.match(/^\/api\/v1\/courses\/(\d+)\/assignment_groups$/))) return json(res, F.assignmentGroups(m[1]));
  if ((m = p.match(/^\/api\/v1\/courses\/(\d+)\/folders$/))) return json(res, F.folders(m[1]));
  if ((m = p.match(/^\/api\/v1\/courses\/(\d+)\/files$/))) return json(res, F.files(m[1]));
  if ((m = p.match(/^\/api\/v1\/courses\/(\d+)\/students\/submissions$/))) return json(res, F.submissions(m[1]));
  if (p === "/api/v1/planner/items") return json(res, F.plannerItems());
  if (p === "/api/v1/announcements") return json(res, F.announcements());
  if (p === "/api/v1/users/self/activity_stream") return json(res, F.activityStream());
  if (p === "/api/v1/conversations") return json(res, F.conversations());
  if (p === "/api/v1/users/self/groups") return json(res, F.groups());
  if ((m = p.match(/^\/api\/v1\/groups\/(\d+)\/users$/))) return json(res, F.groups()[0].users);
  if ((m = p.match(/^\/api\/v1\/files\/(\d+)$/))) return json(res, { id: m[1], display_name: `file-${m[1]}.pdf`, size: 1000, url: "" });
  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ errors: [{ message: "not found" }] }));
}

// ---------- Canvas chrome ----------
const ICON = {
  dashboard: '<path d="M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z"/>',
  courses: '<path d="M4 4h12a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zm3 14h10v-2H7a1 1 0 0 0 0 2z"/>',
  groups: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2 20c0-3 3-5 6-5s6 2 6 5zm10 0c0-2 1-4 4-5 3 0 6 2 6 5z"/>',
  calendar: '<path d="M4 5h16v15H4zM4 9h16M8 3v4M16 3v4" fill="none" stroke="currentColor" stroke-width="2"/>',
  inbox: '<path d="M3 4h18v16H3zm0 9h5l2 3h4l2-3h5" fill="none" stroke="currentColor" stroke-width="2"/>',
  history: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 3" fill="none" stroke="currentColor" stroke-width="2"/>',
  tool: '<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/>',
  help: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7v.5M12 17h.01" fill="none" stroke="currentColor" stroke-width="2"/>',
  rooms: '<path d="M3 20V8l9-5 9 5v12zM9 20v-6h6v6" fill="none" stroke="currentColor" stroke-width="2"/>'
};
const svg = (k) => `<svg class="ic-icon-svg menu-item__icon" viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true">${ICON[k]}</svg>`;

const NAV = [
  { id: "global_nav_dashboard_link", href: "/", label: "Dashboard", icon: "dashboard", key: "dashboard" },
  { id: "global_nav_courses_link", href: "/courses", label: "Courses", icon: "courses", key: "courses" },
  { id: "global_nav_groups_link", href: "/groups", label: "Groups", icon: "groups", key: "groups" },
  { id: "global_nav_calendar_link", href: "/calendar", label: "Calendar", icon: "calendar", key: "calendar" },
  { id: "global_nav_conversations_link", href: "/conversations", label: "Inbox", icon: "inbox", key: "inbox", badge: 2 },
  { id: "global_nav_history_link", href: "#", label: "History", icon: "history", key: "history" },
  { href: "/accounts/1/external_tools/735?launch_type=global_navigation", label: "Breakout Rooms", icon: "rooms", key: "rooms", tool: true },
  { href: "/accounts/1/external_tools/410?launch_type=global_navigation", label: "Ivey Library", icon: "tool", key: "lib", tool: true },
  { href: "/accounts/1/external_tools/412?launch_type=global_navigation", label: "Career Management", icon: "tool", key: "career", tool: true },
  { href: "/accounts/1/external_tools/415?launch_type=global_navigation", label: "Student Services", icon: "tool", key: "ss", tool: true },
  { href: "/accounts/1/external_tools/420?launch_type=global_navigation", label: "Studio", icon: "tool", key: "studio", tool: true },
  { id: "global_nav_help_link", href: "#", label: "Help", icon: "help", key: "help" }
];

function navHtml(active) {
  const items = NAV.map((n) => `
      <li class="${n.tool ? "globalNavExternalTool " : ""}menu-item ic-app-header__menu-list-item${active === n.key ? " ic-app-header__menu-list-item--active" : ""}">
        <a ${n.id ? `id="${n.id}"` : ""} href="${n.href}" class="ic-app-header__menu-list-link">
          <div class="menu-item-icon-container" aria-hidden="true">${svg(n.icon)}${n.badge ? `<span class="menu-item__badge">${n.badge}</span>` : ""}</div>
          <div class="menu-item__text">${n.label}</div>
        </a>
      </li>`).join("");
  return `
  <header id="header" class="ic-app-header no-print">
    <div class="ic-app-header__main-navigation" role="region" aria-label="Global Navigation">
      <div class="ic-app-header__logomark-container"><a href="/" class="ic-app-header__logomark"><span class="screenreader-only">Dashboard</span></a></div>
      <ul id="menu" class="ic-app-header__menu-list">
        <li class="menu-item ic-app-header__menu-list-item">
          <a id="global_nav_profile_link" role="button" href="/profile/settings" class="ic-app-header__menu-list-link">
            <div class="menu-item-icon-container"><div class="ic-avatar"><img src="/avatar.svg" alt="Steve Jin"></div></div>
            <div class="menu-item__text">Account</div>
          </a>
        </li>${items}
      </ul>
    </div>
    <div class="ic-app-header__secondary-navigation">
      <ul class="ic-app-header__menu-list"><li class="menu-item ic-app-header__menu-list-item"><button id="primaryNavToggle" class="ic-app-header__menu-list-link" aria-label="Minimize global navigation">⇥</button></li></ul>
    </div>
  </header>`;
}

// Emulates Canvas base CSS + InstUI emotion classes (inline styled, white surfaces).
const CANVAS_CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; font-family: "Lato", "Helvetica Neue", Arial, sans-serif; color: #2d3b45; background: #fff; font-size: 16px; }
a { color: #0374b5; }
.screenreader-only { position: absolute; left: -9999px; }
.ic-app-header { position: fixed; top: 0; left: 0; bottom: 0; width: 84px; background: #00352b; z-index: 100; display: flex; flex-direction: column; justify-content: space-between; }
.ic-app-header__logomark-container { height: 85px; background: #fff; display: flex; align-items: center; justify-content: center; }
.ic-app-header__logomark { display: block; width: 74px; height: 40px; background: url(/ivey-logo.svg) center/contain no-repeat; }
.ic-app-header__menu-list { list-style: none; margin: 0; padding: 0; }
.ic-app-header__menu-list-item { position: relative; }
.ic-app-header__menu-list-link { display: block; padding: 8px 0; text-align: center; color: #fff; text-decoration: none; background: none; border: 0; width: 100%; cursor: pointer; font-size: 14px; }
.ic-app-header__menu-list-item--active .ic-app-header__menu-list-link { background: #fff; color: #00352b; }
.menu-item-icon-container { position: relative; display: inline-block; }
.menu-item__text { font-size: 12px; line-height: 1.2; margin-top: 2px; padding: 0 4px; }
.menu-item__badge { position: absolute; top: -4px; right: -10px; background: #fff; color: #00352b; border-radius: 10px; font-size: 11px; padding: 1px 6px; font-weight: 700; }
.ic-avatar { width: 34px; height: 34px; border-radius: 50%; overflow: hidden; border: 2px solid #fff; }
.ic-avatar img { width: 100%; height: 100%; display: block; }
#wrapper { margin-left: 84px; }
.ic-app-nav-toggle-and-crumbs { display: flex; align-items: center; gap: 16px; height: 64px; padding: 0 24px; border-bottom: 1px solid #c7cdd1; }
.ic-app-crumbs a { color: #0374b5; text-decoration: none; }
#main { display: flex; }
#left-side { width: 200px; padding: 16px 0 16px 24px; }
#section-tabs { list-style: none; margin: 0; padding: 0; }
#section-tabs a { display: block; padding: 6px 12px; color: #0374b5; text-decoration: none; border-left: 2px solid transparent; }
#section-tabs a.active { color: #2d3b45; border-left-color: #2d3b45; font-weight: 700; }
#content { flex: 1; padding: 24px 32px; min-width: 0; }
.ic-Dashboard-header__layout { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #c7cdd1; padding: 0 0 12px; margin-bottom: 20px; }
.ic-Dashboard-header__title { font-size: 2.2rem; margin: 0; font-weight: 700; color: #2d3b45; }
/* InstUI emotion-like classes */
.css-1ttozhp-view--inlineBlock-baseButton { background: #f5f5f5; border: 1px solid #c7cdd1; color: #2d3b45; border-radius: 4px; padding: 6px 14px; font: inherit; font-size: 14px; cursor: pointer; }
.css-9mvx2d-view--inlineBlock-baseButton { background: transparent; border: 0; color: #2d3b45; padding: 6px; cursor: pointer; }
.css-9mvx2d-view--inlineBlock-baseButton svg { width: 22px; height: 22px; fill: currentColor; }
.PlannerHeader-styles__root { display: flex; gap: 8px; align-items: center; }
.Day-styles__root { margin: 0 0 28px; }
.Day-styles__dayHeader { font-size: 1.6rem; margin: 0; font-weight: 700; }
.Day-styles__secondary { font-size: 1.1rem; font-weight: 700; margin: 0 0 10px; }
.Grouping-styles__root { display: flex; border-top: 1px solid #e8eaec; padding: 12px 0; }
.Grouping-styles__hero { position: relative; width: 240px; padding: 12px; text-decoration: none; color: #2d3b45; }
.Grouping-styles__title { font-weight: 700; text-transform: uppercase; font-size: 13px; text-decoration: underline; position: relative; display: block; text-align: center; padding-bottom: 8px; }
.Grouping-styles__overlay { position: absolute; left: 12px; right: 12px; bottom: 6px; height: 4px; background: linear-gradient(to right, #fff, #d0d6da, #fff); box-shadow: 0 1px 2px rgba(0,0,0,.2); }
.Grouping-styles__items { list-style: none; margin: 0; padding: 0; flex: 1; }
.PlannerItem-styles__root { display: flex; align-items: center; gap: 16px; padding: 10px 12px; border-bottom: 1px solid #e8eaec; background: #fff; }
.css-1ehq3ap-checkbox__facade { width: 22px; height: 22px; border: 2px solid #8b969e; border-radius: 4px; background: #fff; display: inline-block; cursor: pointer; }
.PlannerItem-styles__type { font-size: 12px; color: #6b7780; text-transform: uppercase; letter-spacing: .03em; }
.PlannerItem-styles__title a { color: #0374b5; font-size: 18px; }
.PlannerItem-styles__icon svg { width: 22px; height: 22px; color: #2d3b45; }
.context_module { border: 1px solid #c7cdd1; border-radius: 4px; margin: 0 0 18px; background: #fff; }
.context_module .ig-header { background: #f5f5f5; padding: 10px 14px; font-weight: 700; border-bottom: 1px solid #c7cdd1; }
.ig-row { padding: 10px 14px; border-bottom: 1px solid #e8eaec; }
.btn { background: #f5f5f5; border: 1px solid #c7cdd1; padding: 6px 12px; border-radius: 4px; color: #2d3b45; font: inherit; }
.btn-primary { background: #0374b5; color: #fff; border-color: #0374b5; }
.tool_content_wrapper { height: calc(100vh - 64px); }
#tool_content { width: 100%; height: 100%; border: 0; display: block; }
body.full-width #content { padding: 0; }
`;

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect x="2" y="8" width="18" height="24" rx="3" fill="#4f2683"/><text x="26" y="29" font-family="Georgia" font-size="24" fill="#4f2683">Ivey</text></svg>`;
const AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#c9a27e"/><circle cx="20" cy="16" r="8" fill="#5b3a29"/><rect x="8" y="28" width="24" height="14" rx="7" fill="#1f4e79"/></svg>`;

function page({ title, active, crumbs, body, leftSide = "", bodyClass = "" }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><style>${CANVAS_CSS}</style></head>
<body class="${bodyClass}">
<div id="application" class="ic-app">
  ${navHtml(active)}
  <div id="wrapper" class="ic-Layout-wrapper">
    <div class="ic-app-nav-toggle-and-crumbs no-print"><nav id="breadcrumbs" class="ic-app-crumbs">${crumbs || ""}</nav></div>
    <div id="main" class="ic-Layout-columns">
      ${leftSide}
      <div id="not_right_side" class="ic-app-main-content"><div id="content-wrapper" class="ic-Layout-contentWrapper"><div id="content" class="ic-Layout-contentMain" role="main">${body}</div></div></div>
    </div>
  </div>
</div>
<script>
// Simulate a React-style re-render of the global nav a few times after load:
// any foreign nodes injected into #menu get wiped, the same way Canvas can.
(function(){var menu=document.getElementById('menu');var tpl=menu.innerHTML;var n=0;var t=setInterval(function(){menu.innerHTML=tpl;if(++n>=4)clearInterval(t);},1200);})();
</script>
</body></html>`;
}

const ICON_ASSIGN = '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const ICON_ANN = '<svg viewBox="0 0 24 24"><path d="M3 10v4h4l6 4V6L7 10zM16 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const ICON_CAL = '<svg viewBox="0 0 24 24"><path d="M4 5h16v15H4zM4 9h16M8 3v4M16 3v4" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

function plannerItem(type, course, title, icon, color) {
  return `<li class="PlannerItem-styles__root">
    <span class="css-1ehq3ap-checkbox__facade" style="border-color:${color}" role="checkbox" aria-checked="false" tabindex="0"></span>
    <span class="PlannerItem-styles__icon">${icon}</span>
    <div class="PlannerItem-styles__layout"><div class="PlannerItem-styles__type">${course} ${type}</div><div class="PlannerItem-styles__title"><a href="#">${title}</a></div></div>
  </li>`;
}

function dashboard() {
  const body = `
  <div class="ic-Dashboard-header__layout">
    <h1 class="ic-Dashboard-header__title">Dashboard</h1>
    <div class="PlannerHeader-styles__root">
      <button class="css-1ttozhp-view--inlineBlock-baseButton" type="button">Today</button>
      <button class="css-9mvx2d-view--inlineBlock-baseButton" type="button" aria-label="Add To Do"><svg viewBox="0 0 24 24"><path d="M11 4h2v16h-2zM4 11h16v2H4z"/></svg></button>
      <button class="css-9mvx2d-view--inlineBlock-baseButton" type="button" aria-label="Show My Grades"><svg viewBox="0 0 24 24"><path d="M4 20V10h3v10zm6 0V4h3v16zm6 0v-7h3v7z"/></svg></button>
      <button class="css-9mvx2d-view--inlineBlock-baseButton" type="button" aria-label="Opportunities"><svg viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 1 6 6v5l2 3H4l2-3V9a6 6 0 0 1 6-6zm-2 16h4a2 2 0 0 1-4 0z"/></svg></button>
      <button class="css-1ttozhp-view--inlineBlock-baseButton" type="button">Switch to new dashboard view</button>
    </div>
  </div>
  <div class="PlannerApp">
    <div class="Day-styles__root">
      <h2 class="Day-styles__dayHeader">Today</h2><div class="Day-styles__secondary">November 29</div>
      <div class="Grouping-styles__root"><a class="Grouping-styles__hero" href="/courses/6881"><span class="Grouping-styles__title">9047-Digital Transformation</span><span class="Grouping-styles__overlay"></span></a>
        <ol class="Grouping-styles__items">${plannerItem("Assignment", "9047-Digital Transformation", "DIGITAL LEADERSHIP HANDBOOK", ICON_ASSIGN, "#127a1b")}</ol></div>
      <div class="Grouping-styles__root"><a class="Grouping-styles__hero" href="/courses/6885"><span class="Grouping-styles__title">9073-Digital Essentials 1</span><span class="Grouping-styles__overlay"></span></a>
        <ol class="Grouping-styles__items">${plannerItem("Announcement", "9073-Digital Essentials 1", "Digital Essentials 2 Coursera Content is now available for early access!", ICON_ANN, "#bd0a5b")}</ol></div>
    </div>
    <div class="Day-styles__root">
      <h2 class="Day-styles__dayHeader" style="font-size:1.2rem">Tomorrow, November 30</h2>
      <div class="Grouping-styles__root"><a class="Grouping-styles__hero" href="/courses/6888"><span class="Grouping-styles__title">9084-Ivey Essentials Finance</span><span class="Grouping-styles__overlay"></span></a>
        <ol class="Grouping-styles__items">${plannerItem("Calendar Event", "9084-Ivey Essentials Finance", "9084-Ivey Essentials Finance (Session 10)", ICON_CAL, "#0b6bcb")}</ol></div>
      <div class="Grouping-styles__root"><a class="Grouping-styles__hero" href="/courses/6889"><span class="Grouping-styles__title">9085-Ivey Essentials Leadership</span><span class="Grouping-styles__overlay"></span></a>
        <ol class="Grouping-styles__items">${plannerItem("Calendar Event", "9085-Ivey Essentials Leadership", "9085-Ivey Essentials Leadership (Session 10)", ICON_CAL, "#8a6d00")}</ol></div>
    </div>
  </div>`;
  return page({ title: "Dashboard", active: "dashboard", body });
}

function coursePage(cid) {
  const c = F.COURSES.find((x) => x.id === cid) || F.COURSES[2];
  const left = `<div id="left-side" class="ic-app-course-menu"><nav><ul id="section-tabs">
    ${["Home", "Announcements", "Modules", "Assignments", "Files", "Grades", "People"].map((t, i) => `<li class="section"><a href="#" class="${i === 2 ? "active" : ""}">${t}</a></li>`).join("")}
  </ul></nav></div>`;
  const mods = F.modules(cid).slice(0, 3).map((m) => `
    <div class="context_module"><div class="ig-header"><span class="name">${m.name}</span></div>
      <ul class="ig-list" style="list-style:none;margin:0;padding:0">${m.items.map((it) => `<li class="context_module_item"><div class="ig-row"><a class="ig-title" href="#">${it.title}</a></div></li>`).join("")}</ul>
    </div>`).join("");
  const body = `<div class="header-bar" style="display:flex;justify-content:space-between;margin-bottom:16px"><h2 style="margin:0">Modules</h2><div><button class="btn">Collapse All</button> <button class="btn btn-primary">View Progress</button></div></div>${mods}`;
  return page({ title: c.name, active: "courses", crumbs: `<a href="#">${c.name}</a> › Modules`, body, leftSide: left });
}

function breakoutPage() {
  const body = `<div class="tool_content_wrapper"><iframe id="tool_content" name="tool_content" class="tool_launch" title="Tool Content" src="https://rooms.ivey.test/book" allow="clipboard-write"></iframe></div>`;
  return page({ title: "Breakout Rooms", active: "rooms", crumbs: "Breakout Rooms", body, bodyClass: "full-width" });
}

// ---------- Fake cross-origin Breakout Rooms tool ----------
function roomsTool() {
  const rooms = ["0122", "0123", "1204", "1206", "1212", "1218", "1224", "1226", "1231", "1232", "1237", "1238", "1239", "1244"];
  const hours = [15, 16, 17, 18, 19, 20, 21, 22];
  const lbl = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const rows = rooms.map((r) => `<tr><th scope="row">${r}</th>${hours.map((h) => {
    const free = rnd() > 0.3;
    return `<td class="${free ? "slot available" : "slot booked"}" data-room="${r}" data-hour="${h}" title="${free ? "Available" : "Booked"}"></td>`;
  }).join("")}</tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body{font-family:Helvetica,Arial,sans-serif;margin:0;padding:20px 24px;color:#333;background:#fff}
  h2{font-weight:400;font-size:26px;margin:0 0 16px;padding-bottom:12px;border-bottom:1px solid #ddd}
  .tabs{display:flex;gap:16px;margin-bottom:16px}.tabs button{width:230px;padding:8px;border:1px solid #ccc;background:#f5f5f5;font-size:14px}
  table.grid{border-collapse:separate;border-spacing:2px;font-size:13px}th{font-weight:400;padding:4px 10px;text-align:left}
  td.slot{width:56px;height:26px}td.available{background:#004a3a;cursor:pointer}td.booked{background:#aaa}td.mine{background:#d4a017}
  .legend{font-size:13px;margin-top:8px}.legend i{display:inline-block;width:12px;height:12px;background:#004a3a;margin-right:6px;vertical-align:middle}
  dialog{border:1px solid #ccc;padding:20px}
  </style></head><body>
  <h2>Breakout Rooms - Book a Room</h2>
  <div class="tabs"><button>Book a Room</button><button id="mine">My Bookings</button><button>Building Maps</button></div>
  <p>Reservations can be made 14 days in advance for a maximum of 2 hours per day.</p>
  <table class="grid"><thead><tr><th></th>${hours.map((h) => `<th>${lbl(h)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>
  <div class="legend"><i></i>Available - To book, click on any available time slot.</div>
  <dialog id="dlg"><p id="q"></p><button id="ok">Confirm booking</button> <button id="no">Cancel</button></dialog>
  <script>
  var pending=null;document.querySelectorAll('td.available').forEach(function(td){td.addEventListener('click',function(){pending=td;document.getElementById('q').textContent='Book room '+td.dataset.room+' at '+td.dataset.hour+':00 for 1 hour?';document.getElementById('dlg').showModal();});});
  document.getElementById('ok').onclick=function(){pending.className='slot mine';pending.title='Your booking';document.getElementById('dlg').close();};
  document.getElementById('no').onclick=function(){document.getElementById('dlg').close();};
  </script></body></html>`;
}

const server = https.createServer(
  { key: fs.readFileSync(path.join(here, "certs/key.pem")), cert: fs.readFileSync(path.join(here, "certs/cert.pem")) },
  (req, res) => {
    const host = String(req.headers.host || "").split(":")[0];
    const url = new URL(req.url, `https://${host || "learn.ivey.ca"}`);
    if (host === "rooms.ivey.test") return html(res, roomsTool());
    if (url.pathname.startsWith("/api/v1/")) return api(url, res);
    if (url.pathname === "/ivey-logo.svg") { res.writeHead(200, { "content-type": "image/svg+xml" }); return res.end(LOGO_SVG); }
    if (url.pathname === "/avatar.svg") { res.writeHead(200, { "content-type": "image/svg+xml" }); return res.end(AVATAR_SVG); }
    if (url.pathname === "/" || url.pathname === "/dashboard") return html(res, dashboard());
    let m;
    if ((m = url.pathname.match(/^\/courses\/(\d+)/))) return html(res, coursePage(m[1]));
    if (/^\/accounts\/1\/external_tools\/735/.test(url.pathname)) return html(res, breakoutPage());
    return html(res, page({ title: "Canvas", active: "", body: `<h1>${url.pathname}</h1><p>Simulated page.</p>` }));
  }
);
server.listen(PORT, "127.0.0.1", () => console.log(`learn.ivey.ca simulator on https://127.0.0.1:${PORT}`));
