# Chrome Web Store Listing Draft — IveDue v1.3.0 (`W-01` / `W-02` / `W-03` / `W-04`)

## Short Description (`manifest.json`, 120 / 132 chars)
```
Deadlines, Course Files ZIP, Teams, Grades & Breakout helper for learn.ivey.ca — local only. Not affiliated with Ivey.
```

## Store Detailed Description (`W-01` & `W-03`)
```
IveDue puts your learn.ivey.ca deadlines, Course Files ZIP downloads, Learning Teams, Session #N modules, grades, and Better Canvas enhancements in one click from Chrome.

WHAT IT SOLVES FOR IVEY STUDENTS
• Clear false "Missing" warnings locally: When a Learning Team teammate uploads a group report and Canvas leaves everyone else marked Missing, check it off once in IveDue — your local override stays cleared across syncs.
• Course Files search & one-click ZIP: Filter slides, spreadsheets, and PDFs across active courses (including Session modules) and bundle selected decks into a structured .zip in your browser.
• Learning Teams & Breakout Rooms assistant: Copy teammate contacts in one click, spot 2-hour free gaps between classes directly above Canvas’s Breakout Rooms page, pin favorite rooms, and save bookings to your Agenda & .ics calendar.
• Jump straight to Session #N modules: Calendar events like (Session 10) link directly to that session’s module and list Prep Work / Post Work items inline.
• Current grade, Outline weights & Target solver: See your current grade based on graded work only, factor in Class Contribution % from PDF outlines, test What-If scores, solve your required average for a target grade, and turn on Hide grades (•••%) in class.
• Matte dark mode & tidy sidebar for learn.ivey.ca: Toggleable charcoal dark theme and short readable left-rail labels with secondary tool folding.
• Unified Updates & Feedback feed: Combines posted grades, professor submission comments, due date changes, course announcements, and Canvas Inbox previews without email footers.
• Automatic term switching & Toronto time: Opens upcoming terms within 14 days while active finals wrap up, switches past terms off automatically, and keeps 11:59 PM Eastern deadlines on the right day when you travel.

PRIVACY & SECURITY
• 100% local in your browser — no external servers, no analytics, no tracking.
• Zero extra host permissions: read-only Canvas API access + non-destructive page enhancements strictly on https://learn.ivey.ca/*. Never sees your Western/Ivey password or Duo 2FA, and never auto-submits assignments, quizzes, or room bookings.

Independent student project — not affiliated with, endorsed by, or sponsored by Ivey Business School, Western University, or Instructure (Canvas).
```

## Unified Store Metadata (`W-04`)
- **Website**: `https://ivedue.hangchicken.com`
- **Privacy Policy URL**: `https://ivedue.hangchicken.com/privacy`
- **Support / Contact Email**: `sjin.msc2027@ivey.ca`
- **Support URL**: `https://github.com/HangChicken/IveDue/issues`

## Privacy Disclosure Checklist (`W-02`)
在 Chrome Web Store 开发者后台 **Privacy practices → Data usage** 中核对并勾选：
- [x] **Personally identifiable information**（Canvas user ID & display name for multi-account isolation）
- [x] **Website content**（Courses, assignments, grades, announcements, module items from `learn.ivey.ca`）
- [ ] **Personal communications**（**待 Steve 在后台核对补充**：`v1.1+` 读取 `/api/v1/conversations` 的 Canvas Inbox 消息摘要，虽然只在本地展示且已截断为 180 字符摘要，但按 CWS 政策可能需勾选此项并声明 Limited Use。）
