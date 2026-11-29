# Privacy Policy — IveDue

**Last Updated:** November 28, 2026
**Live URL:** https://ivedue.hangchicken.com/privacy

**IveDue** is an independent student productivity Chrome extension. It is **not** affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure Inc. (Canvas).

## 1. Summary
IveDue has no backend server. Everything it reads stays inside your own browser (`chrome.storage.local`). Nothing is sold, shared, or transmitted to the developer or any third party.

## 2. What the Extension Reads
When you are signed in to `learn.ivey.ca`, IveDue uses your existing browser session to make **read-only** `GET` requests to the Canvas API on `https://learn.ivey.ca` only:
- Your Canvas user ID and display name (solely to keep cached data isolated if another account signs in on the same browser profile);
- Active courses, their visible navigation tabs, course module outlines, course files/folders, and Learning Team memberships;
- Assignments, due dates, submission status, instructor submission comments, assignment group weights and scores, calendar events, planner items, course announcements, recent activity notifications, and Canvas Inbox message summaries.

It never submits, edits, deletes, or marks anything in Canvas. Optional `learn.ivey.ca/*` page enhancements (matte dark mode, sidebar labels, and the Breakout Rooms free-gap assistant) run strictly locally inside your browser without altering external forms or auto-submitting bookings. It never reads your password and only accesses `learn.ivey.ca` (and Canvas's own file-storage domain when downloading selected course files or an assignment description embeds a Canvas-hosted image).

## 3. Where Data Is Stored
- All cached items, settings (enabled courses, toolbar badge mode, local syllabus/Contribution weights, grade privacy toggle, time zone, theme), and manual check-offs are stored locally in `chrome.storage.local`.
- Zero external servers, zero analytics, zero telemetry, zero remote code.
- Third-party images inside assignment descriptions are converted into plain links so external tracking pixels are never loaded automatically.

## 4. Your Control
- Clear cached Canvas data (with or without your check-offs) or click **Sign out of IveDue** anytime from **Settings → Data**.
- If your Canvas session remains signed out for 7 days, cached Canvas course, grade, and message data are cleared automatically.
- Uninstalling IveDue immediately deletes all stored data from your browser.

## 5. Permissions
- `storage` — save your due list, check-offs, and preferences locally.
- `alarms` — refresh deadlines in the background every 20 minutes.
- Host access to `https://learn.ivey.ca/*` — read your Canvas courses and deadlines using your existing sign-in.

## 6. Chrome Web Store Limited Use
Use of information received from Canvas adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.

## 7. Contact
Questions: Steve (Qihang) Jin — [sjin.msc2027@ivey.ca](mailto:sjin.msc2027@ivey.ca) · [ivedue.hangchicken.com](https://ivedue.hangchicken.com) · [GitHub Issues](https://github.com/HangChicken/IveDue/issues) · [x.com/Hangchicken](https://x.com/Hangchicken)
