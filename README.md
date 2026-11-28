# IveDue

**Every `learn.ivey.ca` Canvas deadline, one click away.**

[**Live Demo & Overview → ivedue.hangchicken.com**](https://ivedue.hangchicken.com) · [**Privacy Policy**](https://ivedue.hangchicken.com/privacy)

> **Disclaimer:** IveDue is an independent student project and is **not** affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).

---

## Why IveDue?

Canvas at Ivey spreads course materials across custom **Session Summary** LTI tools, **Modules**, **Syllabi**, and **Announcements**—while group assignments submitted by one teammate leave a permanent red **Missing** badge on everyone else's dashboard.

- **0 ms Instant Timeline & Calendar** — Renders immediately from `chrome.storage.local` while syncing silently in a Manifest V3 Service Worker.
- **Adaptive Dual Deep-Links** — Automatically probes `/courses/:id/tabs` per course to pair every task card with both `Open Assignment ↗` and the course's real content hub (`Open Session Summary ↗` / `Open Modules ↗` / `Open Syllabus ↗`).
- **1-Click Group "Fake Missing" Check-Off** — Local atomic `manualOverrides` state machine lets you clear team hand-ins permanently without ever bouncing back on re-sync.
- **Locked to `America/Toronto` Time** — Travelling across time zones? `11:59 PM` Toronto deadlines (`T04:59:59Z`) stay on the right calendar day via `Intl.DateTimeFormat`, including across DST transitions.
- **Smart Course & Past-Event Denoising** — Auto-mutes Career, Community, Conference, and unopened next-term shells; moves past non-submittable class events into a collapsed `Past` fold so red badges stay meaningful.

---

## Architecture & Security

- **Zero-Build Vanilla Stack (`~97 KB` zip)** — Pure `Manifest V3`, native ES Modules, modular CSS custom properties, inline SVG icons, and locally vendored `DOMPurify 3.5.0`. No bundler, no framework, no CDN scripts.
- **100% Local & Read-Only** — Only `GET` requests to `https://learn.ivey.ca/api/v1/*` with `Accept: application/json+canvas-string-ids`. Zero backend servers, zero analytics, zero DOM injection (`content_scripts` free).
- **Render-Time XSS Defense** — Strict `DOMPurify` allowlist returning live `DocumentFragment` nodes (`RETURN_DOM_FRAGMENT: true`, preventing mXSS round-trips), `https:`/`mailto:` protocol enforcement, and remote third-party `<img>` tags converted into plain links to block tracking pixels.

---

## Install Unpacked (Developer Mode)

1. Clone this repository:
   ```bash
   git clone https://github.com/HangChicken/IveDue.git
   ```
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the **`extension/`** directory.

---

## Run Tests

IveDue ships with **108 unit & DOM sanitization tests** (using Node's built-in `node:test` and synthetic Canvas fixtures) verified across `America/Toronto`, `Asia/Shanghai`, `Asia/Seoul`, and `UTC`:

```bash
npm install
npm test
```

---

## License & Credits

MIT License. Built by [Steve Jin](https://hangchicken.com). Inspired by UWaterloo's [WatToDue](https://wattodue.ca).
