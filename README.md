# IveDue

**Your Ivey week in one click: deadlines, session prep, course files, and a breakout room that fits around your classes.**

[**Install on Chrome Web Store**](https://chromewebstore.google.com/detail/ivedue/pjfgkhmjfdfnjiclomdpcolddppcjeio) · [**Website**](https://ivedue.hangchicken.com) · [**Privacy Policy**](https://ivedue.hangchicken.com/privacy)

> IveDue is an independent student project and is **not** affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).

---

## What it does

- **Deadlines and session prep** — Overdue, today and the next 7 days from the toolbar on any tab. Session events jump straight to that session's module with the prep work listed inline. Month calendar and `.ics` export.
- **Course Files** — Search slides, spreadsheets and PDFs across your courses (including files inside modules) and download a selection as one ZIP, organised by course and session.
- **Breakout Rooms** — Inside the Breakout Rooms page, see two weeks of free rooms next to your own classes, pick a 2-hour slot and a room, and book both hours with one confirm (never in the background). Your bookings sync into IveDue. Optional; asked once.
- **Updates** — Posted grades, instructor feedback, due date changes, announcements and Inbox previews in one feed.
- **Also** — Learning Team contacts, grades with what-if and target scores (Hide grades for class), check-offs for group work a teammate already submitted, and Learn dark mode with a tidier sidebar.

Everything stays in Chrome on your computer. IveDue only reads from Learn and never submits anything there.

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

Chrome Manifest V3 and plain ES modules, no build step. Tests use Node's built-in runner:

```bash
npm install
npm test
```

---

A local Learn simulator (Canvas pages, API fixtures, and the Breakout Rooms tool) lives in `tests/sim/`. See the header of `tests/sim/server.mjs` for how to run it with Chrome.

---

## License & Open-Source Credits

MIT License. Built by [Steve Jin](https://hangchicken.com).

- HTML sanitization for untrusted Canvas rich text is powered locally by [**DOMPurify**](https://github.com/cure53/DOMPurify) (`@cure53`, Apache-2.0 / MPL-2.0).
- Client-side ZIP bundling for Course Files is powered locally by [**fflate**](https://github.com/101arrowz/fflate) (`@101arrowz`, MIT).
- Thanks to [**Ivey Learn Plus**](https://github.com/Nicholas-Chong/ivey-learn-plus) (`@Nicholas-Chong`), the earlier Ivey student extension that inspired the in-tool My Bookings list and the window-room list.
