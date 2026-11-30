主写手：Claude Code（2026-11-29 起，Antigravity 无额度，Steve 授权）

## Status
- 2026-11-30（续）：Steve 说"打包发布"→ `main` 快进到 `28e1b68` 并已推送；官网已部署（Worker `d260207c`，/、/terms、/privacy 200，新 Terms 与 Ivey Learn Plus 致谢已上线）；`ivedue-v1.4.1.zip` 已按最新代码重打（项目根目录，66 个文件），仍等 v1.4.0 过审后由 Steve 上传商店。A4 海报：`store/build-poster.mjs` → `store/out/poster-a4.pdf/png`（根目录也有一份）。
- 2026-11-30（分支 `claude/ivedue-booking-cancel-ideas-5fbbd6`，`v1.4.1` 之上，**未推送/未打包/未部署**）：
  1. 约房页内 "Your bookings" 列表：每条 Cancel → "Yes, cancel / Keep"；取消时在隐藏 iframe 里打开工具的 My Bookings、点它自己的 Delete，不离开约房页；iframe 不可用（如真实站点禁止嵌入）时自动退回旧流程（整页跳到 My Bookings）。模拟器 e2e `tests/sim/e2e/cancel-inline.mjs`：订 2h → 页内取消 → 停在原页、列表清空、状态 "Booking cancelled."。
  2. 有窗户房间 🪟（13 间，Steve 已核对）：表头、推荐空档、房号按钮、预订列表都有标记；"🪟 Window rooms only" 筛选（存 `rooms.windowOnly`）。
  3. README / 官网页脚 / Settings 致谢 Ivey Learn Plus。
  4. 课程（Class/Office hours/Review）不再有勾选框，换成小圆点；考试和作业照旧可勾。
  5. Learn 左侧导航最底部加 ☾/☀ 开关灯：一键在 Always / Off 间切换（Settings 仍可选 System / Scheduled）。模拟器两个方向均验证。
  6. Full view 审查：插件内剩余 "Canvas" 文案统一为 "Learn"；搜索框占位符被截断 → "Search…"；Settings 暗黑四档换行 → "Follow system" 改 "System"；Teams & Rooms 删掉过时的 "log from assistant" 说明和重复链接；文件元信息不再重复 "Session 10 · Session 10"。
  7. 官网 Terms 补全：替你执行的操作、合理使用、责任限制、变更与联系（guestbook）。
  8. `npm test` 163/163。
- 2026-11-30 收工小结（Claude Code 本次会话）：
  - 成果：v1.4.0 已上架审核中；v1.4.1 已打包待提交（Breakout 嵌入式找房 + 一键订/取消、Ivey 工具页暗黑、大纲权重自动读取、Today 弹窗 + 7 天预览 + 考试倒计时、勾选划线 + Undo、暗黑定时/Dim、加载提速）；官网 6C 重设计 + 40 秒内嵌产品片已上线；测试 142 → 160；`tests/sim/` 按真实 DOM 重建 + `tests/sim/e2e/` 真机脚本。
  - 教训：
    1. 以真实页面为准：模拟器按真实 DOM 搭，但每个新行为都要在真实 Learn 上验一次（订房只订 1 小时就是模拟器返回格式和真实不同导致）；先在模拟器复现再修。
    2. 判断第三方工具的结果看它的页面状态（错误框是否出现），不要比对原始返回文字。
    3. "加载已解压"的插件改完代码要在 chrome://extensions 手动刷新，否则用户测的是旧版（这次先误以为高亮没修好）。
    4. 只有真实浏览器才会暴露的错误（如 `requestIdleCallback` 参数类型）单元测试抓不到；改内容脚本后必须用 CDP 真机脚本跑一遍。
    5. 合并别的会话分支前先看它基于哪个提交，冲突集中在 `site/ivedue-worker.js` 和文档。
    6. 推送 / 部署每次都等 Steve 明确说"推送 / 部署"再做。
- 2026-11-30（续）：修复一键订房只订 1 小时（工具返回 JSON，改看页面结果）；Breakout 加载提速（4 并发 + 15 分钟缓存，真实环境 Steve 已确认）；新增一键取消订房、勾选完成划线动效 + Undo、弹窗 7 天预览与考试倒计时。`npm test` 160/160；模拟器 e2e：订 2h→从 Teams & Rooms 取消→两条都删除。
- 2026-11-30：`v1.4.1` 已打包（`ivedue-v1.4.1.zip`，项目根目录，待 Steve 上传商店）、`main` 已推送、官网已部署。随后新增 40 秒产品片：`tests/sim/e2e/record-demo.mjs` 在模拟器里录真实扩展界面（CDP screencast + 字幕叠层 + ffmpeg），覆盖 Today 弹窗、勾选、Session 准备、Course Files ZIP、Breakout 14 天→选房→一键确认、Grades（大纲权重）、Updates、Learn 暗黑与侧栏；官网改为首屏下方内嵌自动播放（静音、循环、进入视口才播；减少动态偏好时改为带控件），去掉弹窗与 "Watch" 按钮；"Read-only" 事实条改为 "Stays in Chrome"。**产品片这次改动尚未推送/部署（等 Steve 确认）。**
- 2026-11-30（续，`v1.4.1`，未推送/未打包/未部署）：
  1. Steve 授权，用 Claude in Chrome 只读巡检真实 Learn：新版 Dashboard、课程主页、Modules、Assignments、Grades、Inbox、Calendar、Announcements、Syllabus、Discussions 暗黑均正常；未暗化的是 Ivey 自家工具页（Course Outline、Session Summary，均在 `apps2.ivey.ca`）→ 已用 `ivey-tools.js/css` 覆盖（连接后生效）。
  2. 9B：读 Course Outline 的 "% of Grade" 表格自动填 Class Contribution（见 decisions）；Grades 链接改为课程大纲；模拟器 + e2e（`tests/sim/e2e/outline.mjs`）验证写入 35%。
  3. 5B：弹窗 Today 优先，按 `docs/mocks/popup-today.html` 实现，浅/深色截图核对。
  4. 字体：Departure Mono 作为官网 11px 像素点缀层（含 OFL 许可证）。
  5. `npm test` 158/158。
- 2026-11-30（分支 `claude/ivedue-comprehensive-review-03744a`，`v1.4.1`，未推送/未部署）：第 0 步完成——Breakout：所有候选房间同时段虚线描边、首选黄框、可点房号切换、"Book · 2 hours" + Confirm 一键订（走工具自己的点击，见 decisions）；去掉表头多余 ★、斜纹只叠在可约格、推荐空档改为按"合理时段/贴近课程/收藏"挑 6 个并标 Best、无可约格的日子显示 "not open"/"none left" 而非 "full"、顶部状态改为列出你接下来的预订。暗黑：Off / Follow system / Scheduled / Always + Dark / Dim，约房工具同步。文案同步（隐私/商店/README/官网）。`npm test` 153/153；模拟器 e2e（`tests/sim/e2e/run-rooms.mjs`、`settings-dark.mjs`）通过并截图核对。
- 2026-11-29（Claude Code 接手，分支 `claude/ivedue-comprehensive-review-03744a`，**未推送/未打包/未部署**；`v1.4.0`）：
  1. 主仓库 11-29 未提交热修已原样移入本分支并提交（`1da99b5`），主写手改为 Claude Code。
  2. **Breakout Rooms 真接入**：可选权限 `apps2.ivey.ca`（在 Breakout 页点 Connect 才申请）→ 约房工具内嵌面板：14 天空房一览、按你的课表给出 2 小时空档、点日期让原生表格从 6 AM 起完整加载（绕过工具 startHour bug）、高亮要点的两格；预订仍由用户点原生格子。My Bookings 自动同步进 IveDue（合并连续小时），旧 Quick log 删除。工具页暗黑同步。
  3. **侧栏**：不再改 Canvas 宽度/标签，只折叠次要工具进 More，收起态显示 `+N`。
  4. **暗黑**：偏好镜像到 Learn 页 localStorage（首帧即暗，无白闪）；不再每页读 `term.dues`；近白底扫描兜底新版 Dashboard / 日历 / InstUI；日历规则；Dark Reader 并存保护。
  5. **提速**：列表页悬停 prefetch（speculation rules，不碰具体页面）。
  6. **安全**：content script 消息白名单。**文案**：插件内统一称 Learn；商店页、PRIVACY、README、官网隐私页按新功能与可选权限重写。
  7. 验证：`npm test` 149/149；模拟器（真实 DOM 形态的约房工具、日历、新版 Dashboard、可收起侧栏）里用 Chrome 158 + CDP `Extensions.loadUnpacked` 跑通：连接态面板→选天→选空档→点格预订→同步入库；未连接态提示条；日历/新 Dashboard 暗黑；侧栏收起+More。
- 2026-11-29（本地热修与打磨，未打包/未推送/未部署）：
  1. Canvas 侧栏与暗黑模式：`More (N)` 幂等防重复注入、图标与短标签不重叠（`canvas-enhance.js` + `canvas-sidebar.css`）；暗黑模式修复顶栏白块、隐形 SVG 图标、课程分组白杠与复选框对比度（`canvas-dark.css`）。
  2. 文案全面瘦身：精简官网 `site/ivedue-worker.js`（标题改 `Why I built it.` 并清理冗长/不实表述）、扩展 `settings-view.js` 与 `grades-view.js`。
  3. 交互与极简排版：工作区侧栏收窄至 `212px`、扁平化激活态并增加留白（`layout.css` + `timeline.css`）；任务勾选新增克制绿色环扩庆祝微动效（尊重 `prefers-reduced-motion`）；`Report a problem` 改为跳转 `https://hangchicken.com/#guestbook`。
  4. Breakout 助手稳健性：`breakout-helper.css` 与 `canvas-enhance.js` 修复右上角文字溢出截断、补齐剪贴板回退与全部按钮状态反馈、新增 `Hide`/`Show` 折叠开关。全套 `npm test` 通过。
- 2026-11-29（官网 6C，原分支 `claude/focused-turing-0c35c9`，已合并进本分支；Breakout 文案与隐私页可选权限披露已对齐 v1.4.0）：官网按 Steve 选定的方向 6C（等宽 + 像素）重做并重写文案（决定 8A）。`site/ivedue-worker.js`：自绘 5×7 像素标题字、Geist Mono 正文（`site/public/fonts/`）、常驻 Ivey 绿 LCD Deck 窗口；Deck 四页改为 Agenda → Session prep → Course files（勾选文件实时重建 ZIP 目录树）→ Breakout rooms（当日时间轴 + 1h/2h 空档切换）；文案统一叫 Learn、去掉 London 标签与换季宣传（只留一条 FAQ）、Missing / 时区 / 成绩各一行；隐私页与条款页同一套字体配色，`learn.ivey.ca` 只在隐私页出现一次。`npm test` 141/141；桌面 1440 与手机 375/390 已截图自检。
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
- **待 Steve 在真实 Learn 上验**：约房页内取消（看是否无跳转完成；若跳到 My Bookings 说明 Ivey 禁止 iframe，功能仍可用）；🪟 显示；左侧开关灯。记得在 chrome://extensions 刷新插件。
- 待 Steve 给 WatToDue 官网网址再做官网对比（wattodue.com/.ca 解析不到）。
- （已完成）Full view 四项：Recent Updates 默认折叠只留"N unread"；未读标记改为竖条，不再和课程圆点重影；Grades / Settings / Teams 课程名去掉课号（`courseTitle`）；没有可见已评分项时显示 Learn 自己的课程分并注明"Score from Learn’s gradebook"（根因：回退到 `officialCurrentScore`）。`npm test` 164/164。
- 打印：printing.ivey.ca 只在校园网可用（Steve 截图确认），插件最多加一个链接，暂不做。
- 2026-11-29 已发布：`main` 已推送（`88d0aea`）；官网 6C 已部署到 `https://ivedue.hangchicken.com`（Worker 版本 `f365f1fb`，首页/隐私页/字体/`demo.js?v=1.4.0` 均 200）。`ivedue-v1.4.0.zip` 在项目根目录，由 Steve 上传商店（权限说明见 `docs/STORE-LISTING.md`）。主文件夹旧的未提交热修已备份在 stash `ivedue-hotfix-backup-20261129-pre-v140`（内容与 `1da99b5` 相同，确认无误后可删）。
- 官网控制台有一条 Cloudflare Web Analytics 信标被本站 CSP 拦截的报错：无害，且符合"无分析"承诺；想消掉就在 Cloudflare 面板关闭该域名的 Web Analytics。**v1.4.0 尚未在真实 Learn 上实测**，上线后优先看 Breakout Connect、日历暗黑、新/旧 Dashboard、侧栏收起。
- 2026-11-30 Steve：商店里 `v1.4.0` 仍在审核；审核通过后再一起提交 `v1.4.1`（`ivedue-v1.4.1.zip` 已在项目根目录）。新问题记在 Obsidian Inbox，Steve 说"triage / 收 Inbox"时再读。
- 待 Steve：商店后台勾选 Personal communications，并按 `docs/STORE-LISTING.md` 填 `scripting` 与可选 `apps2.ivey.ca` 的权限说明。
- 2026-11-29 Steve 真实 Learn 实测截图：Breakout 面板、14 天一览、6 AM 起全天表格、课表斜纹、黄框高亮均已生效（v1.4.0 在真实环境可用）。
- **（已在 v1.4.1 完成，保留原描述备查）下一轮第 0 步（Steve 提出，先修）**：
  1. Breakout："Also free" 的其他房间没有在表格里高亮，只高亮了第一间。改为：首选房间黄框，其余候选房间同两格用次级描边，并可点候选房号切换首选。
  2. 主动排查同类"隐形问题"，截图里已看到的：表头左上角多出一个 ★（星标被加到了表头行）；不可预约的灰格也被画了课表斜纹，噪音大（斜纹只该叠在可约格上，或改成列头标记）；推荐空档按时间排序，导致 6–8 AM 排第一（应按离课程近、常用时段、收藏房间排序）；最后一天（Dec 13）显示 "full" 可能是工具对最后一天的时间上限导致的误报，需核实；面板顶部状态 "No bookings yet" 会被其他状态覆盖、含义不清；"52 rooms" 这类计数是否有用待定。另外需要在真实 Learn 上把全部页面过一遍（课程主页、Modules、Assignments、Grades、Inbox、Quiz）找暗黑扫描误伤。
  3. 暗黑模式可调：除 Off / Auto / Dark 外，增加"按时间自动开启"（如 19:00–07:00，可设），并考虑亮度/对比度档位（例如 Dim / Dark）。
- 防幻觉做法：开工先读本文件与 `docs/decisions.md`，跑 `npm test`；所有 Learn / 约房工具行为以 `tests/sim/`（按真实 DOM 建）和 `tests/sim/e2e/` 的真机脚本截图为准；不确定的真实页面行为先让 Steve 截图或保存 HTML，不凭记忆写选择器。
- 下一轮先做（Steve 2026-11-30 拍板，参考 Ivey Learn Plus，需致谢 https://github.com/Nicholas-Chong/ivey-learn-plus ）：
  1. 约房页内"我的预订"小列表：每条带 Cancel（先确认，走工具自己的 Delete；不离开约房页）。
  2. 有窗户的房间 🪟 标记 + "只看有窗户"筛选。房号清单待 Steve 核对（Ivey Learn Plus 2023 年列表：1231、1237、1239、1321、1323、1325、1381、1383、1387、2101、2104、3101、3104）。
  3. README / 官网致谢 Ivey Learn Plus。
- 已拍板、额度刷新后再做（按顺序）：
  1. （已完成）5B Today 弹窗；9B 改为读 Course Outline HTML 表格。
  3. （已完成，待部署）视频：模拟器真实录屏、官网内嵌。可再做：按功能拆成 4–6 秒短循环放进各段落。
  4. 10A 商店素材全套（等宽+像素风，与官网 6C 一致）。
  5. （已完成）Departure Mono 像素点缀层。
  6. 待定：Settings 内 Connect 按钮；下节课教室、预订冲突提醒（Steve：Breakout 稳定后再议）。
