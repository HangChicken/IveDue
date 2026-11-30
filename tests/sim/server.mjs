// Local learn.ivey.ca simulator for visual end-to-end checks of the IveDue extension.
//
//   node tests/sim/server.mjs            # https://127.0.0.1:8443
//
// Launch Chrome with:
//   --host-resolver-rules="MAP learn.ivey.ca 127.0.0.1:8443, MAP apps2.ivey.ca 127.0.0.1:8443"
//   --ignore-certificate-errors --load-extension=<repo>/extension
//
// learn.ivey.ca serves Canvas-shaped pages and /api/v1 JSON. apps2.ivey.ca serves the
// Breakout Rooms LTI tool with the real DOM shape and endpoints (SelectRoom, AddRoomBooking,
// MyBookings) as captured from the live tool on 2026-11-29.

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
#not_right_side { flex: 1; min-width: 0; }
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
body:not(.primary-nav-expanded) .ic-app-header { width: 54px; }
body:not(.primary-nav-expanded) #wrapper { margin-left: 54px; }
body:not(.primary-nav-expanded) .menu-item__text { display: none; }
body:not(.primary-nav-expanded) .ic-app-header__logomark-container { height: 54px; }
`;

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect x="2" y="8" width="18" height="24" rx="3" fill="#4f2683"/><text x="26" y="29" font-family="Georgia" font-size="24" fill="#4f2683">Ivey</text></svg>`;
const AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#c9a27e"/><circle cx="20" cy="16" r="8" fill="#5b3a29"/><rect x="8" y="28" width="24" height="14" rx="7" fill="#1f4e79"/></svg>`;

function page({ title, active, crumbs, body, leftSide = "", bodyClass = "" }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><style>${CANVAS_CSS}</style></head>
<body class="primary-nav-expanded ${bodyClass}">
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
document.getElementById('primaryNavToggle').onclick=function(){document.body.classList.toggle('primary-nav-expanded');};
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
  // Real Canvas launches the tool with a hidden form POST into an about:blank iframe; a GET is enough here.
  const body = `<div class="tool_content_wrapper"><iframe src="https://apps2.ivey.ca/lti/RoomBooking/provider/tool" name="tool_content_351" id="tool_content_351" class="tool_launch" title="Breakout Rooms" style="height: 606px; width: 100%; border: 0;" allow="clipboard-write *"></iframe></div>`;
  return page({ title: "Breakout Rooms", active: "rooms", crumbs: "Breakout Rooms", body, bodyClass: "full-width" });
}

// ---------- Breakout Rooms LTI tool (shape copied from apps2.ivey.ca/lti/RoomBooking) ----------
const ROOMS = ["0122", "0123", "1204", "1206", "1212", "1218", "1224", "1226", "1231", "1232", "1237", "1238", "1239", "1244"];
const BOOKINGS = []; // { id, room, day: "MM/DD/YYYY", hour }
const torontoNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: `${p.month}/${p.day}/${p.year}`, hour: Number(p.hour) % 24, minute: Number(p.minute) };
};
const addDaysUS = (day, n) => { const [m, d, y] = day.split("/").map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return `${String(t.getUTCMonth() + 1).padStart(2, "0")}/${String(t.getUTCDate()).padStart(2, "0")}/${t.getUTCFullYear()}`; };
const hourLbl = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
function seededFree(day, room, hour) {
  let x = 0;
  for (const ch of `${day}|${room}|${hour}`) x = (x * 31 + ch.charCodeAt(0)) % 1000003;
  return x % 100 > (hour >= 18 ? 25 : 55); // evenings are freer, like the real grid
}
function selectRoomPartial(day, startHour) {
  const now = torontoNow();
  const first = Math.max(6, startHour);
  const hours = [];
  for (let h = first; h <= 22; h += 1) hours.push(h);
  const booked = (room, h) => BOOKINGS.some((b) => b.day === day && b.room === room && b.hour === h);
  const mine = BOOKINGS.filter((b) => b.day === day).length * 60;
  const rows = ROOMS.map((room) => `<tr><td class="headerRoomCell">${room}</td>${hours.map((h) => {
    const past = day === now.day && h < now.hour;
    return !past && !booked(room, h) && seededFree(day, room, h)
      ? `<td class="selectRoomCell bookableRoom" data-r="r-${room}" data-h="${h}" data-m="00" data-n="${room}" title="Room ${room} @ ${hourLbl(h)}">&nbsp;</td>`
      : `<td class="selectRoomCell" title="Room ${room} @ ${hourLbl(h)}">&nbsp;</td>`;
  }).join("")}</tr>`).join("");
  const [m, d, y] = day.split("/").map(Number);
  const days = [];
  for (let i = 0; i <= 14; i += 1) days.push(addDaysUS(now.day, i));
  const cal = days.map((k) => `<a href="#" class="dp-day${k === day ? " ui-state-active" : ""}" data-day="${k}">${Number(k.split("/")[1])}</a>`).join("");
  return `<div id="dpBookARoom" class="hasDatepicker"><div class="ui-datepicker ui-widget ui-widget-content">${cal}</div></div>
<p>Reservations can be made 14 days in advance for a maximum of 2 hours per day.</p>
<div class="bookARoomGridContainer"><div class="bookARoomGrid"><div class="ic-Form-view-container">
<table class="ic-Table ic-Table--condensed hdr"><tr><td></td>${hours.map((h) => `<td>${hourLbl(h)}</td>`).join("")}</tr></table>
<div class="roomOptionContainer"><table class="ic-Table ic-Table--condensed"><tbody>${rows}</tbody></table></div>
<div class="roomFooter"><div class="selectRoomCell bookableRoom roomFooterBlock">&nbsp;</div><span>Available - To book, click on any available time slot.</span></div>
<input type="hidden" id="st" value="${mine}"><input type="hidden" id="fst" value="${m}/${d}/${y} ${hourLbl(first).replace(/(am|pm)/, ":00:00 $1").toUpperCase()}">
<input type="hidden" id="fstm" value="${m}/${d}/${y} 6:00:00 AM"><input type="hidden" id="fstmx" value="${m}/${d}/${y} 11:00:00 PM"><input type="hidden" id="cd" value="0d">
<input type="hidden" id="hdnMinDate" value="${now.day} 8:46:56 PM"><input type="hidden" id="hdnMaxDate" value="${addDaysUS(now.day, 14)} 8:46:56 PM">
</div></div></div>`;
}
const TOOL_CSS = `body{font-family:"Lato","Helvetica Neue",Arial,sans-serif;margin:0;padding:16px 24px;color:#2d3b45;background:#fff}
h1{font-weight:400;font-size:28px;margin:0 0 12px;padding-bottom:12px;border-bottom:1px solid #c7cdd1}
.grid-row{display:flex;gap:24px;margin:0 0 16px}.btn{flex:1;max-width:420px;padding:10px;border:1px solid #c7cdd1;background:#f5f5f5;font-size:16px;color:#2d3b45;border-radius:4px}
.ui-datepicker{display:flex;flex-wrap:wrap;gap:4px;width:300px;padding:8px;border:1px solid #c7cdd1;margin-bottom:12px}.dp-day{width:34px;padding:6px 0;text-align:center;border:1px solid #ddd;color:#2d3b45;text-decoration:none}.dp-day.ui-state-active{background:#00352b;color:#fff}
.bookARoomGrid{overflow-x:auto}.ic-Table{border-collapse:separate;border-spacing:2px}.hdr td{width:100px;text-align:center;font-size:14px}.hdr td:first-child{width:90px}
td.headerRoomCell{width:90px;padding:8px}td.selectRoomCell{width:100px;height:34px;background:#a8a99e}td.bookableRoom{background:#00473a;cursor:pointer}
.roomFooter{display:flex;gap:8px;align-items:center;margin-top:10px}.roomFooterBlock{width:24px;height:16px;background:#00473a}
#errorContainer{background:#fde8e8;padding:10px;margin:8px 0}#successContainer{background:#e6f4ea;padding:10px;margin:8px 0}`;
// Just enough jQuery for the tool's own script (and IveDue's page-world hook) to run.
const JQ_SHIM = `(function(){function W(n){this.n=n}W.prototype.val=function(){return this.n[0]?this.n[0].value:undefined};
W.prototype.html=function(h){this.n.forEach(function(e){e.innerHTML=h});return this};W.prototype.text=function(t){this.n.forEach(function(e){e.textContent=t});return this};
W.prototype.show=function(){this.n.forEach(function(e){e.style.display=''});return this};W.prototype.hide=function(){this.n.forEach(function(e){e.style.display='none'});return this};
W.prototype.off=function(){this.n.forEach(function(e){if(e.__h)e.removeEventListener('click',e.__h);e.__h=null});return this};
W.prototype.on=function(ev,fn){this.n.forEach(function(e){e.__h=function(x){fn.call(e,x)};e.addEventListener(ev,e.__h)});return this};
W.prototype.attr=function(k){return this.n[0]?this.n[0].getAttribute(k):undefined};W.prototype.removeClass=function(c){this.n.forEach(function(e){e.classList.remove(c)});return this};
W.prototype.prop=function(){return this};W.prototype.datepicker=function(){return this};W.prototype.ajaxComplete=function(fn){$.__done.push(fn);return this};
function $(s){if(typeof s==='function'){document.readyState==='loading'?document.addEventListener('DOMContentLoaded',s):s();return}return new W(typeof s==='string'?Array.from(document.querySelectorAll(s)):[s])}
$.__done=[];$.ajax=function(o){var x=new XMLHttpRequest();var q=new URLSearchParams(o.data||{}).toString();var u=new URL(o.url,location.href);if(o.type==='GET'&&q)u.search=q;
x.open(o.type,u);if(o.beforeSend)o.beforeSend(x);if(o.type==='POST')x.setRequestHeader('content-type','application/x-www-form-urlencoded');
x.onload=function(){var body=x.responseText;if(/json/.test(x.getResponseHeader('content-type')||'')){try{body=JSON.parse(body)}catch(e){}}if(x.status<400){o.success&&o.success(body)}else{o.error&&o.error(x)}o.complete&&o.complete();$.__done.forEach(function(f){f({},x,{url:u.toString()})})};x.send(o.type==='POST'?q:null)};
window.jQuery=window.$=$})();`;
// Mirrors apps2.ivey.ca/lti/RoomBooking/js/availableroombookings.js, including its start-hour bug.
const TOOL_JS = `function dayOrTimeChange(day){var now=new Date();$.ajax({type:'GET',url:'../Provider/SelectRoom',data:{studentDetailId:$('#hml').val(),day:day,startHour:now.getHours(),startMinute:now.getMinutes(),dayChange:true},
beforeSend:function(r){r.setRequestHeader('token',$('#token').val());r.setRequestHeader('SessionValues',$('#hdnSessionValues').val())},success:function(res){$('#selectRoom').html(res);bind()}})}
function triggerAddRoomBooking(){var td=this;if(Number($('#st').val())>=120){$('#errorMsg').html('You have already booked the maximum amount of time for this day.');$('#errorContainer').show();return}
$.ajax({type:'POST',url:'../Provider/AddRoomBooking',data:{studentDetailId:$('#hml').val(),roomId:td.getAttribute('data-r'),day:document.querySelector('#dpBookARoom .ui-state-active').dataset.day,hour:td.getAttribute('data-h'),minute:'00',roomName:td.getAttribute('data-n'),duration:60},
beforeSend:function(r){r.setRequestHeader('token',$('#token').val());r.setRequestHeader('SessionValues',$('#hdnSessionValues').val())},
success:function(res){if(res&&res!=='Timeslot Booked Successfully'){$('#errorMsg').html(res);$('#errorContainer').show();return}$('#successContainerMessage span').text('You have successfully booked '+td.getAttribute('data-n'));$('#successContainer').show();td.classList.remove('bookableRoom');td.removeEventListener('click',td.__h)}})}
function bind(){$('td.bookableRoom').off().on('click',triggerAddRoomBooking);document.querySelectorAll('.dp-day').forEach(function(a){a.onclick=function(e){e.preventDefault();dayOrTimeChange(a.dataset.day)}})}
$(bind);`;
function toolShell(inner, heading) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${TOOL_CSS}</style><script src="/lti/CanvasStyle/jq-shim.js"></script></head><body>
<div class="lti-wrapper"><div>
<input type="hidden" value="tok%2Fabc%3D%3D" id="token"><input type="hidden" value="sv%2Fxyz" id="hdnSessionValues">
<div class="ic-Action-header header-bar"><h1 class="ic-Action-header__Heading">Breakout Rooms - ${heading}</h1></div>
<div class="grid-row"><button type="button" class="btn btn-default" onclick="location='/lti/RoomBooking/provider/tool'">Book a Room</button><button type="button" class="btn btn-default" onclick="location='/lti/RoomBooking/MyBookings/MyBookings?token='+$('#token').val()+'&sessionValues='+$('#hdnSessionValues').val()">My Bookings</button><button type="button" class="btn btn-default">Building Maps</button></div>
<div id="errorContainer" class="ic-flash-error" style="display:none"><div id="errorMsg"></div></div>
<div id="successContainer" class="ic-notification" style="display:none"><div id="successContainerMessage"><span></span></div></div>
${inner}
</div></div></body></html>`;
}
function myBookingsPage() {
  const byDay = new Map();
  for (const b of BOOKINGS) { if (!byDay.has(b.day)) byDay.set(b.day, []); byDay.get(b.day).push(b); }
  const fmt = (h) => `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`;
  const groups = [...byDay.entries()].map(([day, list]) => {
    const [m, d, y] = day.split("/").map(Number);
    const title = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
    return `<div class="item-group"><div class="ig-header"><h2 class="ig-header-title element_toggler"><i class="icon-mini-arrow-down"></i> ${title}</h2></div><ul class="ig-list">${list.map((b) =>
      `<li><div class="ig-row"><div class="ig-row__layout"><div class="ig-info"><div class="ig-title">${b.room}</div><div class="ig-details"><div class="ig-details__item">${fmt(b.hour)} - ${fmt(b.hour + 1)}</div></div></div><div class="ig-admin"><button type="button" class="btn btn-default deleteRoomBooking" data-rb="${b.id}">Delete</button></div></div></div></li>`).join("")}</ul></div>`;
  }).join("");
  // Mirrors deleteroombooking.js: Delete opens a jQuery UI confirm; its Delete posts, then the page reloads.
  const del = `<div id="dialogConfirmDeleteRoomBooking" class="ui-dialog" style="display:none;position:fixed;top:30%;left:35%;padding:16px;background:#fff;border:1px solid #888"><p>Are you sure you want to delete this room booking?</p><div class="ui-dialog-buttonpane"><button type="button" class="Button" id="dlgCancel">Cancel</button> <button type="button" class="Button Button--primary" id="dlgDelete">Delete</button></div></div>
<script>var rb=null;document.querySelectorAll('button.deleteRoomBooking').forEach(function(b){b.addEventListener('click',function(){rb=b.getAttribute('data-rb');document.getElementById('dialogConfirmDeleteRoomBooking').style.display='block';});});
document.getElementById('dlgCancel').onclick=function(){document.getElementById('dialogConfirmDeleteRoomBooking').style.display='none';};
document.getElementById('dlgDelete').onclick=function(){document.getElementById('dialogConfirmDeleteRoomBooking').style.display='none';var x=new XMLHttpRequest();x.open('POST','../MyBookings/DeleteRoomBooking?resourceBookingId='+rb+'&studentDetailId='+document.getElementById('mlid').value);x.setRequestHeader('token',document.getElementById('token').value);x.onload=function(){location.reload();};x.send();};</script>`;
  return toolShell(`<div class="grid-row row-spacer"><div class="col-md-12"><input type="hidden" id="mlid" value="m-1">${groups || "<span>Currently you do not have any room bookings.</span>"}</div></div>${del}`, "My Bookings");
}
function roomsTool(url, req, res) {
  const p = url.pathname.toLowerCase();
  if (p === "/lti/canvasstyle/jq-shim.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(JQ_SHIM); }
  if (p === "/lti/roombooking/js/tool.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(TOOL_JS); }
  if (p === "/lti/roombooking/provider/tool") {
    const now = torontoNow();
    return html(res, toolShell(`<div id="selectRoom">${selectRoomPartial(now.day, now.hour)}</div><input type="hidden" id="hml" value="m-1"><script src="/lti/RoomBooking/js/tool.js"></script>`, "Book a Room"));
  }
  if (p === "/lti/roombooking/provider/selectroom") {
    if (!req.headers.token) { res.writeHead(401); return res.end(); }
    // SIM_SELECTROOM_MS mimics the real tool's ~2 s per day (measured Nov 30, 2026)
    const body = selectRoomPartial(url.searchParams.get("day"), Number(url.searchParams.get("startHour")) || 6);
    return setTimeout(() => html(res, body), Number(process.env.SIM_SELECTROOM_MS || 0));
  }
  if (p === "/lti/roombooking/provider/addroombooking" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => (body += c));
    return req.on("end", () => {
      const f = new URLSearchParams(body);
      const day = f.get("day");
      // Likely real behaviour (ASP.NET): a JSON-encoded string, which jQuery parses before the tool compares it.
      if (BOOKINGS.filter((b) => b.day === day).length >= 2) return json(res, "You have already booked the maximum amount of time for this day.");
      BOOKINGS.push({ id: crypto.randomUUID(), room: f.get("roomName"), day, hour: Number(f.get("hour")) });
      json(res, "Timeslot Booked Successfully");
    });
  }
  if (p === "/lti/roombooking/mybookings/mybookings") return html(res, myBookingsPage());
  if (p === "/lti/roombooking/mybookings/deleteroombooking" && req.method === "POST") {
    const i = BOOKINGS.findIndex((b) => b.id === url.searchParams.get("resourceBookingId"));
    if (i >= 0) BOOKINGS.splice(i, 1);
    return html(res, "");
  }
  if (p === "/lti/courseoutline/provider/tool") {
    // Ivey Course Outline tool (shape from the 9084 IEF outline, Nov 2026)
    return html(res, `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Lato,Arial;margin:0;padding:24px 40px;color:#333;background:#fff}h2{font-weight:400;border-bottom:1px solid #ccc}.card{background:#f7f7f7;border:1px solid #ddd;border-radius:6px;padding:12px;margin:8px 0}table{border-collapse:collapse;width:100%}th{background:#00473a;color:#fff;text-align:left;padding:8px}td{border:1px solid #ddd;padding:8px}</style></head><body><div class="lti-wrapper">
<h2>Ivey Essentials Finance 9084\u20102 IEF</h2><div class="card"><b>Faculty</b><br>Name: Instructor</div>
<h2>Evaluation Components</h2><p>The grade in this course is a composite of class contribution, an individual assessment and a group project.</p>
<table><tr><th>Component</th><th>Description</th><th>Type</th><th>% of Grade</th></tr>
<tr><td>Contribution</td><td>Individual Class Contribution</td><td>Participation</td><td>35%</td></tr>
<tr><td>Individual Assessment</td><td>Individual Assessment</td><td>Quiz</td><td>25%</td></tr>
<tr><td>Group Project</td><td>Group Project (joint with Leadership and Operations)</td><td>Team Assignment</td><td>40%</td></tr>
<tr><td><b>Total:</b></td><td colspan="2"></td><td><b>100%</b></td></tr></table></div></body></html>`);
  }
  res.writeHead(404); res.end();
}

function calendarPage() {
  const days = Array.from({ length: 35 }, (_, i) => i - 6);
  const cells = days.map((n) => `<td class="fc-day${n === 29 ? " fc-today" : ""}${n < 1 ? " fc-other-month" : ""}"><span class="fc-day-number">${n < 1 ? 31 + n : n > 30 ? n - 30 : n}</span>${n % 7 === 2 && n > 0 ? '<a class="fc-event" style="border-color:#0b6bcb;color:#0b6bcb">9:40a 9084-Ivey…</a>' : ""}</td>`);
  const rows = [];
  for (let i = 0; i < 5; i += 1) rows.push(`<tr>${cells.slice(i * 7, i * 7 + 7).join("")}</tr>`);
  const body = `<div style="display:flex;gap:24px"><div class="fc" style="flex:1"><div class="fc-view-container"><table class="fc-widget-content" style="width:100%;border-collapse:collapse">
<thead><tr>${["SUN","MON","TUE","WED","THU","FRI","SAT"].map((d) => `<th class="fc-widget-header" style="padding:8px;border:1px solid #c7cdd1">${d}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div></div>
<aside id="right-side" style="width:300px"><div id="minical" style="background:#fff;border:1px solid #c7cdd1;padding:10px"><div class="css-xyz-minical-head" style="background:#fff;color:#2d3b45;font-weight:700;text-align:center">November 2026</div></div>
<div id="calendar-list-holder" style="margin-top:16px"><ul class="css-3k9-view" style="list-style:none;padding:8px;background:#ffffff;border:1px solid #c7cdd1">${["Steve Jin","9047-Digital Transformation","9073-Digital Essentials 1","9084-Ivey Essentials Finance"].map((c) => `<li style="padding:6px;color:#2d3b45"><input type="checkbox" checked> ${c}</li>`).join("")}</ul></div></aside></div>
<style>.fc-day{height:110px;vertical-align:top;border:1px solid #c7cdd1;padding:4px;background:#fff}.fc-today{background:#fcf8e3}.fc-other-month{color:#999}.fc-event{display:block;border:1px solid;border-radius:3px;padding:2px 4px;font-size:13px;margin-top:4px;background:#fff}</style>`;
  return page({ title: "Calendar", active: "calendar", crumbs: "Calendar", body });
}

function newDashboard() {
  // New dashboard view: InstUI widgets with generated class names and white surfaces.
  const widget = (title, rows) => `<section class="css-8u1e-view" style="background:#fff;border:1px solid #d7dade;border-radius:8px;padding:16px;margin-bottom:16px"><h2 class="css-q1w-heading" style="margin:0 0 8px;font-size:18px;color:#273540">${title}</h2>${rows.map((r) => `<div class="css-zz9-view" style="padding:8px 0;border-top:1px solid #e8eaec;color:#273540">${r}</div>`).join("")}</section>`;
  const body = `<div id="dashboard"><h1 id="dashboard-heading" style="color:#273540">Dashboard</h1><button class="css-1ttozhp-view--inlineBlock-baseButton" type="button">Switch to old dashboard view</button>
<div style="display:grid;grid-template-columns:2fr 1fr;gap:16px;margin-top:16px"><div>${widget("Course work", ["DIGITAL LEADERSHIP HANDBOOK · due Sun 11:59 PM", "9084 Session 10 prep"])}</div><div>${widget("Announcements", ["Coursera content now available"])}${widget("Course grades", ["9084 Finance · 87.9%"])}</div></div></div>`;
  return page({ title: "Dashboard", active: "dashboard", body });
}

const server = https.createServer(
  { key: fs.readFileSync(path.join(here, "certs/key.pem")), cert: fs.readFileSync(path.join(here, "certs/cert.pem")) },
  (req, res) => {
    const host = String(req.headers.host || "").split(":")[0];
    const url = new URL(req.url, `https://${host || "learn.ivey.ca"}`);
    if (host === "apps2.ivey.ca") return roomsTool(url, req, res);
    if (url.pathname.startsWith("/api/v1/")) return api(url, res);
    if (url.pathname === "/ivey-logo.svg") { res.writeHead(200, { "content-type": "image/svg+xml" }); return res.end(LOGO_SVG); }
    if (url.pathname === "/avatar.svg") { res.writeHead(200, { "content-type": "image/svg+xml" }); return res.end(AVATAR_SVG); }
    if (url.pathname === "/" && url.searchParams.has("new")) return html(res, newDashboard());
    if (url.pathname === "/" || url.pathname === "/dashboard") return html(res, dashboard());
    if (url.pathname === "/calendar") return html(res, calendarPage());
    let m;
    if (/^\/accounts\/1\/external_tools\/735/.test(url.pathname)) return html(res, breakoutPage());
    if ((m = url.pathname.match(/^\/courses\/(\d+)\/external_tools\/763/)))
      return html(res, page({ title: "Course Outline", active: "courses", crumbs: "Course Outline", bodyClass: "full-width",
        body: `<div class="tool_content_wrapper"><iframe src="https://apps2.ivey.ca/lti/CourseOutline/provider/tool" name="tool_content_567" class="tool_launch" title="Course Outline" style="height: 606px; width: 100%; border: 0;"></iframe></div>` }));
    if ((m = url.pathname.match(/^\/courses\/(\d+)/))) return html(res, coursePage(m[1]));
    return html(res, page({ title: "Canvas", active: "", body: `<h1>${url.pathname}</h1><p>Simulated page.</p>` }));
  }
);
server.listen(PORT, "127.0.0.1", () => console.log(`learn.ivey.ca simulator on https://127.0.0.1:${PORT}`));
