# IveDue

**Free Ivey Canvas due tracker, grade & What-If calculator, and Session #N hub — one click away.**

[**Install on Chrome Web Store**](https://chromewebstore.google.com/detail/ivedue/pjfgkhmjfdfnjiclomdpcolddppcjeio) · [**Overview & Demo → ivedue.hangchicken.com**](https://ivedue.hangchicken.com) · [**Privacy Policy**](https://ivedue.hangchicken.com/privacy)

> **Note:** IveDue is an independent student project and is **not** affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).

---

## What it does

Ivey courses scatter readings and deadlines across Session Summaries, Modules, Calendars, and Announcements — and group submissions turned in by a teammate often stay stuck as red **Missing** on everyone else's Canvas.

IveDue brings everything into one clean popup and full-page workspace:

- **Agenda, calendar & `.ics` export** — Opens straight from your browser toolbar with Overdue, Today, Next 7 days, month calendar, `ivey /` cross-workspace search (`/`), and one-click `.ics` export for Apple/Google/Outlook Calendar.
- **Course Files search & one-click ZIP** — Filters slides, spreadsheets, and PDFs across active courses (including Session modules) and bundles selected files locally into a structured `.zip` via `fflate`.
- **Learning Teams & Breakout Rooms** — Lists your Canvas Learning Teams with one-click teammate copy and adds a non-destructive 2-hour free-gap assistant above Ivey’s Breakout Rooms tool.
- **Direct Session #N links & module items** — Jumps straight to each session’s module and lists Prep/Post Work inline instead of bouncing you through extra Canvas menus.
- **Grades, Target Solver & Class Contribution** — Supports weighted groups, 100-point Ivey courses, drop-lowest rules, Class Contribution percentages, What-Ifs, and Target Grade calculations, plus global **Hide grades** (`•••%`).
- **Canvas dark mode & tidy sidebar** — Optional matte charcoal dark theme and short readable Global Navigation labels on `learn.ivey.ca`, independently toggleable in Settings.
- **Unified Updates feed** — Merges posted grades, professor submission comments (`Feedback`), due date changes, course announcements, and Canvas Inbox previews in one noise-free feed.
- **Automatic term switching & one-click team check-off** — Opens upcoming terms within 14 days while keeping active finals visible, switches past terms off automatically, and keeps local team check-offs cleared across syncs.
- **Toronto time by default & 100% local** — Keeps `11:59 PM` deadlines on the right day while showing local time when you travel, and runs completely inside your browser with read-only Canvas access.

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
- Client-side ZIP bundling for Course Files is powered locally by [**fflate**](https://github.com/101arrowz/fflate) (`@101arrowz`, MIT).
