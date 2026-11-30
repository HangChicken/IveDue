# Privacy Policy — IveDue

**Last updated:** November 30, 2026
**Live URL:** https://ivedue.hangchicken.com/privacy

IveDue is an independent student Chrome extension. It is **not** affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure Inc. (Canvas).

## 1. Summary
IveDue has no server. Everything it reads stays in Chrome on your computer. Nothing is sold, shared, or sent to the developer or anyone else.

## 2. What the extension reads
When you are signed in to Learn (`learn.ivey.ca`), IveDue uses your existing session to make **read-only** requests to the Canvas API on `https://learn.ivey.ca`:
- Your Canvas user ID and display name (to keep data separate if someone else signs in on the same Chrome profile);
- Your courses, their navigation tabs, module outlines, course files and folders, and Learning Team memberships;
- Assignments, due dates, submission status, instructor comments, assignment group weights and scores, calendar events, planner items, announcements, recent activity, and Canvas Inbox previews.

It never submits, edits, deletes, or marks anything in Canvas. The optional page options on Learn (dark mode, tidier sidebar) only change how pages look in your browser. When you download course files, Chrome fetches them from Canvas's own file storage.

## 3. Ivey tools: Breakout Rooms and Course Outline (optional)
If you click **Connect Breakout Rooms**, Chrome asks you to allow access to Ivey's room booking tool at `https://apps2.ivey.ca`. With that access IveDue reads room availability for the next two weeks and your own bookings from the My Bookings page, to show free rooms around your classes and list your bookings. It makes a booking only when you press **Book** and then **Confirm** for a room and time you chose, using the tool's own booking step, so the tool's rules (such as 2 hours per day) still apply. It never books, retries, or deletes anything in the background. The same access lets IveDue read the "% of Grade" table on a Course Outline you open, to fill in the Class Contribution weight in Grades (it never overwrites a weight you typed), and show Ivey's tool pages (Breakout Rooms, Course Outline, Session Summary) in dark mode. You can remove this access at any time in Chrome's extension settings.

## 4. Where data is stored
- Cached items, settings (enabled courses, badge mode, course outline weights, Hide grades, time zone, theme, favourite rooms), check-offs, and your room bookings are stored in `chrome.storage.local`.
- No servers, analytics, telemetry, or remote code.
- Images from other websites inside assignment descriptions are shown as links, so tracking pixels never load.

## 5. Your control
- **Settings → Data** lets you clear cached data (with or without check-offs) or **Sign out of IveDue**.
- If your Learn session stays signed out for 7 days, cached course, grade, and message data are cleared automatically.
- Uninstalling IveDue deletes everything it stored.

## 6. Permissions
- `storage` — save your due list, check-offs, and settings.
- `alarms` — refresh deadlines in the background every 20 minutes.
- `scripting` — after you connect Ivey tools, run IveDue's scripts on Ivey's tool pages (`apps2.ivey.ca/lti/*`) only.
- Host access to `https://learn.ivey.ca/*` — read your Canvas data with your existing sign-in.
- Optional host access to `https://apps2.ivey.ca/*` — only if you connect (Breakout Rooms or Course Outline page).

## 7. Chrome Web Store Limited Use
Use of information received from Canvas and the room booking tool adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.

## 8. Contact
Steve (Qihang) Jin — [sjin.msc2027@ivey.ca](mailto:sjin.msc2027@ivey.ca) · [ivedue.hangchicken.com](https://ivedue.hangchicken.com) · [GitHub Issues](https://github.com/HangChicken/IveDue/issues)
