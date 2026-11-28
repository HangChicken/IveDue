# IveDue

**All your `learn.ivey.ca` deadlines, exams, and classes — one click away.**

[**Overview & Demo → ivedue.hangchicken.com**](https://ivedue.hangchicken.com) · [**Privacy Policy**](https://ivedue.hangchicken.com/privacy)

> **Note:** IveDue is an independent student project and is **not** affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).

---

## What it does

Ivey courses scatter readings and deadlines across Session Summaries, Modules, Calendars, and Announcements — and group submissions turned in by a teammate often stay stuck as red **Missing** on everyone else's Canvas.

IveDue brings everything into one clean popup and full-page schedule:

- **Instant timeline & month calendar** — Opens straight from your browser toolbar with overdue, today, this week, and calendar views.
- **Direct jumps to session content** — Jumps straight to assignments, session pages, Modules, or Session Summary instead of bouncing you through extra Canvas menus.
- **Clear separation of deliverables, exams & classes** — Highlights exams and graded assignments while letting you filter routine class sessions in one click.
- **One-click group check-off** — Check off team hand-ins locally so false "Missing" badges stay cleared across syncs.
- **Stays on Toronto time** — Keeps `11:59 PM` deadlines on the right day even when travelling across time zones.
- **Private & read-only** — Runs 100% in your browser using your existing Canvas login. No external servers, no tracking, never modifies Canvas.

---

## Install (Developer Mode)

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

## License & Credits

MIT License. Built by [Steve Jin](https://hangchicken.com). Inspired by UWaterloo's [WatToDue](https://wattodue.ca).
