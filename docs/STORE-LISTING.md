# Chrome Web Store Listing — IveDue v1.4.1 (submit after v1.4.0 went live on 2026-11-30)

## Short description (`manifest.json`, 116 / 132 chars)
```
Deadlines, session prep, course files and Breakout Rooms for Ivey's Learn, one click away. Not affiliated with Ivey.
```

## Detailed description
```
IveDue keeps your Ivey week in one place: today's classes and rooms, what's due, what to prepare for each session, your course files, and a breakout room that fits around your classes.

TODAY, AT A GLANCE
• Open IveDue from the toolbar on any tab: today's classes with rooms and free gaps, then everything due in the next 7 days.
• A 7-day strip shows how busy each day is, and an exam countdown appears when an exam is two weeks away.
• Check things off with one click (Undo if you slip), including group work a teammate already submitted.

SESSION PREP AND FILES
• Each session links straight to its module, with prep and post work listed inline.
• Search slides, spreadsheets and PDFs across your courses and download a selection as one ZIP, sorted by course and session.
• Month calendar and export to Apple, Google or Outlook Calendar.

BREAKOUT ROOMS
• See two weeks of free rooms at once, next to your own class times, inside the Breakout Rooms page.
• Pick a 2-hour slot and a room, then book both hours with one confirm. Cancel a booking from IveDue the same way.
• IveDue books or cancels only when you press the button and confirm. It never books in the background, and the tool's own limits still apply.

GRADES
• Current grade from graded work, what-if scores, and the average you need for a target grade.
• Open a course's Course Outline once and its Class Contribution weight is filled in for you.
• Hide grades in class with one switch.

LEARN, YOUR WAY
• Dark mode for Learn and Ivey's own tool pages: always, with your system, or on a schedule, in Dark or Dim.
• A tidier sidebar that folds rarely used tools under More.
• One Updates feed for grades, instructor feedback, due date changes, announcements and Inbox previews.

PRIVACY
• Everything stays in Chrome on your computer. No account, no servers, no analytics.
• IveDue reads Learn with your existing sign-in. It never sees your password and never submits anything on Learn.
• Access to Ivey's tool pages (Breakout Rooms, Course Outline) is optional and asked once, when you click Connect.

Independent student project. Not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).
```

## What's new in 1.4.1 (optional "release notes" for reviewers / users)
```
• Breakout Rooms: book 2 hours in one confirm, cancel from IveDue, every free room highlighted, faster loading.
• Course Outline: Class Contribution weight filled in automatically.
• Popup: today first, a 7-day strip, exam countdown, and Undo after checking something off.
• Dark mode on a schedule, with a Dim option, now also on Ivey's tool pages.
• New icon.
```

## Permission justifications (Developer Dashboard → Privacy practices)
| Permission | Justification |
|---|---|
| `storage` | Saves the user's deadlines, check-offs and settings on their computer. |
| `alarms` | Refreshes deadlines in the background every 20 minutes. |
| `scripting` | After the user clicks Connect (on the Breakout Rooms or Course Outline page) and approves the optional apps2.ivey.ca access, registers IveDue's scripts for Ivey's tool pages only (apps2.ivey.ca/lti/*): the room finder, the course outline weight reader, and dark mode for those pages. |
| Host `https://learn.ivey.ca/*` | Reads the user's courses, deadlines, files and grades from Ivey's Canvas with their existing sign-in, and applies the optional page options (dark mode, sidebar). |
| Optional host `https://apps2.ivey.ca/*` | Requested only when the user clicks Connect on the Breakout Rooms or Course Outline page. Also reads the "% of Grade" table of a course outline the user opens, to fill in the Class Contribution weight. Reads room availability and the user's own bookings from Ivey's room booking tool so it can show free rooms around their classes. It makes a booking only when the user presses Book and then Confirm for a room and time they chose, through the tool's own booking step; it never books, retries, or deletes in the background. |

## Store metadata
- **Website**: `https://ivedue.hangchicken.com`
- **Privacy policy URL**: `https://ivedue.hangchicken.com/privacy`
- **Support email**: `sjin.msc2027@ivey.ca`
- **Support URL**: `https://github.com/HangChicken/IveDue/issues`

## Privacy practices checklist (Steve: tick these in the dashboard)
- [x] Personally identifiable information (Canvas user ID and display name, to keep data separate per account)
- [x] Website content (courses, assignments, grades, announcements, files list, room availability)
- [ ] **Personal communications** — tick this: IveDue reads Canvas Inbox previews (`/api/v1/conversations`), shortened to 180 characters and kept locally. Declare Limited Use.
- [x] Certify: not sold, not used for unrelated purposes, not used for creditworthiness.

## Assets for this version (all in `store/out/`, rebuild with `node store/capture-ui.mjs` + `node store/build-images.mjs`)
| Slot in the dashboard | File |
|---|---|
| Store icon 128×128 | `icon128.png` (96 px art, 16 px transparent padding) |
| Screenshots 1280×800, in this order | `screenshot-1-today.png`, `screenshot-2-rooms.png`, `screenshot-3-files.png`, `screenshot-4-grades.png`, `screenshot-5-dark.png` |
| Small promo tile 440×280 | `promo-small-440x280.png` |
| Marquee promo tile 1400×560 | `promo-marquee-1400x560.png` |
| LinkedIn banner 1584×396 (not for the store) | `linkedin-1584x396.png` |
| Social share image 1200×630 (site / posts) | `og-1200x630.png` |
