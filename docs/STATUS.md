主写手：Claude Code（2026-11-29 起，Antigravity 无额度，Steve 授权）

## Status
- 2026-11-29（本地热修与打磨，未打包/未推送/未部署）：
  1. Canvas 侧栏与暗黑模式：`More (N)` 幂等防重复注入、图标与短标签不重叠（`canvas-enhance.js` + `canvas-sidebar.css`）；暗黑模式修复顶栏白块、隐形 SVG 图标、课程分组白杠与复选框对比度（`canvas-dark.css`）。
  2. 文案全面瘦身：精简官网 `site/ivedue-worker.js`（标题改 `Why I built it.` 并清理冗长/不实表述）、扩展 `settings-view.js` 与 `grades-view.js`。
  3. 交互与极简排版：工作区侧栏收窄至 `212px`、扁平化激活态并增加留白（`layout.css` + `timeline.css`）；任务勾选新增克制绿色环扩庆祝微动效（尊重 `prefers-reduced-motion`）；`Report a problem` 改为跳转 `https://hangchicken.com/#guestbook`。
  4. Breakout 助手稳健性：`breakout-helper.css` 与 `canvas-enhance.js` 修复右上角文字溢出截断、补齐剪贴板回退与全部按钮状态反馈、新增 `Hide`/`Show` 折叠开关。全套 `npm test` 通过。
- 2026-11-28（`v1.3.0` Milestone A+B+C 全量落地：**已推送 `origin/main` 并部署官网 `https://ivedue.hangchicken.com`，待 Steve 手动上传 `ivedue-v1.3.0.zip` 至 Chrome Web Store**）：
  1. **Milestone A — 插件本体能力全面补齐（零新增权限）**：
     - **Course Files 全局搜索 + 一键批量 ZIP 打包**（`files-view.js` / `zip-packager.js` + 本地 vendored `fflate@0.8.3`）：支持按课程与扩展名（PDF/Slides/Excel/Docs）筛选，兼容关闭 Files 页的课程回退扫描模块 `File` 项，按 `<课程>/<Session或目录>/<文件名>` 打包 `.zip` 并单独列出被跳过文件直链。
     - **Learning Team 小组名册速查与约房联动**（`teams-view.js`）：读取 `/api/v1/users/self/groups`（含成员缺失时二次拉取 `/groups/:id/users`），一键复制队友姓名/邮箱，汇集已记录的 Breakout Room 预订并支持导出单条 `.ics`。
     - **教授批改评语接入 Updates**（`sync-service.js` / `notifications-view.js`）：拉取 `submission_comments` 过滤本人回复并与 `activity_stream` 去重，在 Updates 提供 `Feedback` 分类。
     - **目标总评反推 Target Grade Solver**（`grades.js` / `grades-view.js`）：每门课展开可输目标分（或快捷点 `80%` / `85%` / `90%`），同时兼容 100 分制、加权分组、`drop_lowest` 与本地 `Class Contribution %` 自动配平。
     - **`uwloo.ca` 极简排印 + `ivey /` 统一瞬时检索**（`index.js` / `layout.css` / `variables.css` / `popup.js`）：顶栏升级为 `ivey /` 跨模块下拉跳转（`/` 聚焦、`↑`/`↓`/`Enter` 跳转、`Esc` 退出），强化 Ivey 翡翠绿 2px 底线锚点且深浅全配色维持 WCAG AA（`>= 4.5:1`）。
  2. **Milestone B — `learn.ivey.ca` Better Canvas 增强（`manifest.json` 零新增域名权限，全项独立开关）**：
     - **Ivey 定制版炭黑 Canvas 深色模式**（`canvas-dark.css` + `canvas-enhance.js`）：`Off` / `Auto` / `Dark` 三档，避开 Quiz/TinyMCE/多媒体与外部 LTI iframe。
     - **Canvas 左侧导航图标短标签 + 二次工具折叠**（`canvas-sidebar.css`）：保留 Account / Dashboard / Courses / Groups / Calendar / Inbox / Breakout Rooms，其余收进 `More (N)`。
     - **Breakout Rooms 智能约房助手**（`breakout-helper.css` / `breakout-utils.js`）：针对 `learn.ivey.ca/accounts/1/external_tools/735*` 在页首叠加当日课表与 **2 小时连续空闲窗口**、收藏常用房间、同源表格楼层过滤/2h高亮、一键 `Copy for team`，并可将订房写入 `term.roomBookings` 同步进 IveDue 日程而不污染红点角标（绝不自动提交抢房）。
  3. **Milestone C — 官网 `uwloo.ca` 融合风格 + 24 秒 HyperFrames 宣传片**：
     - 基于 `video/`（HyperFrames + `ffmpeg` 编码）生成 1080p/30fps faststart 优化版 [ivedue-demo.mp4](site/public/ivedue-demo.mp4)（约 513 KB）与 [ivedue-demo-poster.jpg](site/public/ivedue-demo-poster.jpg)，并通过 `site/wrangler.jsonc` `assets` 托管。
     - 更新 `site/ivedue-worker.js` 加入 `uwloo.ca` 风格底线动作索引与 `<dialog>` 视频弹窗，并同步升级 `README.md`、`PRIVACY.md`、`docs/DESIGN.md`、`docs/COPY.md`、`docs/STORE-LISTING.md`、`package.json` 与 `manifest.json` 至 `v1.3.0`。
     - 已按要求剔除：个人自定义任务、Canvas 全站 `⌘K`、PDF 宽屏直链、讨论区本地草稿。
- 官网缓存已更新：`site/ivedue-worker.js` 将 `/`, `/demo.js`, `/privacy`, `/terms` 设为 `public, max-age=0, must-revalidate` 并启用 `/demo.js?v=1.3.0`，确保每次部署官网秒生效；测试 `141/141` 通过；`ivedue-v1.3.0.zip`（185 KB）本地就绪；官网与 `/ivedue-demo.mp4` 已部署至 `https://ivedue.hangchicken.com` 并验证 HTTP `200`。

## Next
- 待 Steve 完成与反馈：
  1. 等待 Chrome Web Store `v1.2.0` 审核通过，并结合 Steve 整理在 Obsidian 的问题清单修复打磨后再一并发布 `v1.3.x`。
- 后续迭代安排：
  1. 根据 Steve Obsidian 问题清单与实机体验（Course Files ZIP、Breakout Rooms 助手、Canvas 深色模式、官网表现等）逐项修复打磨。
  2. 等 IveDue 形成完整稳定用户反馈后，再评估是否给 AI 装 `modern-web-guidance` 与补上对 WatToDue 的专门鸣谢。
