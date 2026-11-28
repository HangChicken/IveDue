# IveDue

**Free Ivey Canvas due tracker, grade & What-If calculator, and Session #N hub — one click away.**

[**Install on Chrome Web Store**](https://chromewebstore.google.com/detail/ivedue/pjfgkhmjfdfnjiclomdpcolddppcjeio) · [**Overview & Demo → ivedue.hangchicken.com**](https://ivedue.hangchicken.com) · [**Privacy Policy**](https://ivedue.hangchicken.com/privacy)

> **Note:** IveDue is an independent student project and is **not** affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).

---

## What it does

Ivey courses scatter readings and deadlines across Session Summaries, Modules, Calendars, and Announcements — and group submissions turned in by a teammate often stay stuck as red **Missing** on everyone else's Canvas.

IveDue brings everything into one clean popup and full-page workspace:

- **Unified timeline, month calendar & `.ics` export** — Opens straight from your browser toolbar with overdue, today, this week, calendar views, instant search (`/`), and one-click `.ics` export for Apple/Google/Outlook Calendar.
- **Direct Session #N coursework hub** — Jumps straight to `#context_module_<id>`, Prep/Post Work items, or Session Summary LTI instead of bouncing you through extra Canvas menus.
- **Smart Ungraded standing & What-If simulator** — Supports both weighted syllabus groups and 100-point Ivey courses without letting pending finals drag down your current percentage, plus classroom-privacy score masking (`•••%`).
- **Unified Updates feed** — Merges posted grades, deadline changes, course announcements, and Canvas Inbox messages in one noise-free feed.
- **One-click group check-off** — Check off team hand-ins locally so false "Missing" badges stay cleared across syncs.
- **Stays on Toronto time & 100% local** — Keeps `11:59 PM` deadlines on the right day across time zones and runs completely inside your browser with read-only Canvas API access.

---

## Install

### Chrome Web Store (Recommended)

Install directly from the [**Chrome Web Store**](https://chromewebstore.google.com/detail/ivedue/pjfgkhmjfdfnjiclomdpcolddppcjeio) — works in Chrome, Arc, Brave, and Edge.

### Load Unpacked (Developer Mode)

1. Clone this repository:
   ```bash
   git clone https://github.com/HangChicken/IveDue.git
   ```
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the **`extension/`** folder.

---

## Development & Tests

Pure Chrome Manifest V3 + vanilla ES modules (no build step). Automated tests run with Node's built-in test runner:

```bash
npm install
npm test
```

---

## License & Open-Source Credits

MIT License. Built by [Steve Jin](https://hangchicken.com).

- HTML sanitization for untrusted Canvas rich text is powered locally by [**DOMPurify**](https://github.com/cure53/DOMPurify) (`@cure53`, Apache-2.0 / MPL-2.0).
