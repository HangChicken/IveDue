# Chrome Web Store Listing — IveDue v1.4.1

## Short description (`manifest.json`, 116 / 132 chars)
```
Deadlines, session prep, course files and Breakout Rooms for Ivey's Learn, one click away. Not affiliated with Ivey.
```

## Detailed description
```
IveDue keeps your Ivey week in one place: what's due, what to prepare for each session, your course files, and a free breakout room that fits around your classes.

DEADLINES AND SESSION PREP
• Overdue, today and the next 7 days in one list, from the toolbar on any tab.
• Session events link straight to that session's module, with the prep and post work listed inline.
• Month calendar and one-click export to Apple, Google or Outlook Calendar.

COURSE FILES
• Search slides, spreadsheets and PDFs across all your courses, including files posted inside modules.
• Select what you need and download it as one ZIP, organised by course and session.

BREAKOUT ROOMS
• See two weeks of free rooms at once, next to your own class times, inside the Breakout Rooms page.
• Pick a 2-hour slot, choose a room, and book both hours with one confirm. IveDue books only when you press Book and Confirm, never in the background.
• Your bookings show up in IveDue and in your calendar export.
• Connecting is optional and asked once, on the Breakout Rooms page.

ALSO INCLUDED
• Updates: posted grades, instructor feedback, due date changes, announcements and Inbox previews in one feed.
• Learning Teams: copy your teammates' names and emails.
• Grades: current grade from graded work, what-if scores, and the average you need for a target grade. Open a Course Outline once and its Class Contribution weight is filled in. Hide grades in class with one switch.
• Check off group work a teammate already submitted, so it stops showing as missing.
• Learn page options: dark mode (including the calendar) and a tidier sidebar.

PRIVACY
• Everything stays in Chrome on your computer. No account, no servers, no analytics.
• IveDue only reads from Learn using your existing sign-in. It never sees your password and never submits anything on Learn.

Independent student project. Not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).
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

## Assets needed for this version
- Screenshots 1280×800 (up to 5): Agenda, Breakout Rooms finder, Course Files ZIP, Updates, Learn dark mode calendar.
- Small promo tile 440×280, marquee 1400×560 (optional but shown in featured slots).
- Icon 128×128 (96×96 artwork centred with 16 px transparent padding).
