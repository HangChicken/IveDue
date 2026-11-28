主写手：Antigravity

## Status
- 2026-11-28：`v1.1.0` 已通过实测、推送 GitHub，并已部署新版 `https://ivedue.hangchicken.com`（含精简首页与更新后的 `/privacy`）；商店更新包 `ivedue-v1.1.0.zip` 已本地生成就绪：
  1. **介绍文案精简与站点迁入（#1）**：重写 `README.md` 为直白学生向表达；将 `ivedue.hangchicken.com` Worker 迁入 `site/`（`site/ivedue-worker.js`、`site/wrangler.jsonc`、`site/assets/`）并去技术黑话重写首页与交互预览；同步更新 `PRIVACY.md` 与 `/privacy` 数据说明。
  2. **工具栏角标去噪与三档切换（#2）**：常规课不计入工具栏角标；Settings 新增 **Toolbar badge**（`Due soon (7d)` / `Urgent only (48h)` / `Off`）。
  3. **日历事件直达 Session 课件 + 事件细分（#3）**：接入 `/courses/:id/modules?include[]=items`（6h 缓存），自动将 `(Session N)` 匹配到对应 `Session #N` 模块——右侧 `↗` 直跳 `#context_module_<id>`，卡片显示当节主题副标题，展开抽屉直接列出 `Prep Work / Post Work` 课件直达链接（自动剔除 `End: ...` 模板占位页）；同时将事件细分为 `Exam`（琥珀色高亮）/ `Class` / `Office Hours` / `Review` / `Presentation` / `Event`，并展示时间段与教室。
  4. **统一通知中心 Updates（#4）**：零新增权限接入官方只读 `/users/self/activity_stream` 与 `/conversations`，与 `/announcements` 去重合并为 `Updates` 流（支持 **成绩 `Grades`、DDL/新作业变更 `DDL`、课程公告 `Announcements`、站内信 `Inbox`** 分类筛选、清洗邮件长尾巴、原地安全展开及本地一键标已读）。
  5. **用户视角 UI 升级（#5）**：Popup 顶部新增 `Schedule / Updates` 切换（带未读数角标），列表支持 `All / Due & Exams / Classes` 筛选，Popup 卡片直接展示分值、时间段与教室；Full View 侧栏新增独立 `#updates` 页。
- 测试：`node --test` **120/120** 通过（`America/Toronto` / `Asia/Shanghai` / `Asia/Seoul` / `UTC` 四时区全绿）。

## Next
- 等 Chrome Web Store 上的 `v1.0.0` 初审通过后，上传本地 `ivedue-v1.1.0.zip` 作为更新包，并在 `site/ivedue-worker.js` 中将安装按钮切换为正式商店链接。
