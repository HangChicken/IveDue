# Decisions

- 2026-11-28 · `calendar_event` 右侧直达链接在 UI 层基于 DOMPurify 清洗后的同源链接按优先级（`page > assignment > tool > module > file > canvas`）解析，而非正则解析原始 HTML · 复用既有 XSS 白名单与旧缓存兼容，无具体内容链接时自然回退 Canvas 日历。
- 2026-11-28 · 将常规课表项（`Class` / `Office Hours` / `Review`）从工具栏角标与 `due soon` 计数中剔除，但保留在时间线与日历中并支持一键筛选（`All` / `Due & Exams` / `Classes`）；`Exam` / `Presentation` / 未知 `Event` 仍计入紧急计数 · 避免 10 节常规课把真正的作业和考试淹没在 `11 due soon` 的红绿噪声里，同时保证零漏报。
- 2026-11-28 · 保留 `calendar_event` 的 `endAt`/`locationName` 以及公告的 `messageRawHtml`/`authorName`（全由既有 API 返回，零新增请求） · 直接在卡片显示上课时间段与教室、在 Full View 内联阅读公告正文，减少跳回 Canvas 的次数。
- 2026-11-28 · 不采用网页爬虫抓取通知内容，后续通知/课程细节优先走 Canvas 官方只读 REST API（`/api/v1/users/self/activity_stream`、`/courses/:id/modules`） · 零新增权限、零 DOM 注入风险、符合 Chrome Web Store 审核与只读边界。
- 2026-11-28 · 工具栏图标保持全站彩色可点击，在 Settings 新增 `Toolbar badge` 三档切换（`Due soon (7d)` / `Urgent only (48h)` / `Off`） · 保留任意网页 0ms 查看 DDL 的核心优势，同时把角标打扰度交给用户控制。
- 2026-11-28 · 将 `ivedue.hangchicken.com` Worker 迁入本库 `site/` 并去技术黑话重写文案 · 让插件本体与产品页在同一仓库维护，面向普通商学院学生直白传达价值。
- 2026-11-28 · 对启用课程缓存 `/courses/:id/modules?include[]=items`（6h TTL），将 `Session N` 日历事件自动绑定到 `Session #N` 模块并剥离 `End: ...` 模板页 · 让原本只写“去 Modules 看”的课程也能一键直达 `#context_module_<id>` 并在抽屉内直接点开 Prep/Post Work。
- 2026-11-28 · 合并 `/announcements`、`/users/self/activity_stream` 与 `/conversations` 为统一 `Updates` 流（清洗邮件签名尾巴，支持本地已读标记而不写回 Canvas） · 零新增权限覆盖成绩、DDL 变动、公告与站内信，严格维持只读承诺。
- 2026-11-28 · 课程成绩计算同时兼容加权 `assignment_groups`（`group_weight > 0`）与 Ivey 常见的无权重 100 分制课程，统一采用 Smart Ungraded 分母并支持纯内存 What-If 模拟与 `hideGrades` 教室防窥开关 · 零新增 API 权限即可解决商学院学生查真实均分、算期末目标分与课堂防窥三大痛点。
- 2026-11-28 · 现阶段移除 `README.md` 与 `site/` 中对 WatToDue 的提及，同时为内置开源库 `@cure53/DOMPurify` 在官网、README 与插件 Settings 补齐超链接致谢 · 按作者规划等 IveDue 形成完整独立特色后再做专门鸣谢，并保持开源合规透明。
- 2026-11-28 · 推翻仿 SaaS 双栏官网骨架，改用 Editorial Case-Brief 居中首屏 + 动效翻页画册（`translate3d` 轨道切换替代易被 `display: grid` 覆盖的 `[hidden]`）+ 单栏细线 Q&A · 建立与 WatToDue 截然不同的 Ivey 商学院编辑部气质，同时根治卡片不切换问题。
- 2026-11-28 · 针对 Ivey 课程 `Class Contribution` 常只写在 PDF Course Outline 中的情况，采用“`chrome.storage.local` 每课自定义 Contribution %（单填自动把 `100 - c%` 分配给 Canvas 作业）”方案 · 避开纯前端脆弱的 PDF 解析，10 秒即可让成绩推演贴合真实大纲。
- 2026-11-28 · 缓解频繁 `Sign in` 提示：将 `fetch` 改为 `redirect: "manual"`（把 `opaqueredirect` 明确判为 `sso_redirect`、瞬时网络 `TypeError` 重试一次后归为 `OfflineError` 而非误判登出）、后台保活周期从 30 min 缩至 20 min、零新增权限监听 `learn.ivey.ca/*` 标签页加载与 `visibilitychange`/`online` 自动恢复，且 `SIGN_IN_URL` 指向 `https://learn.ivey.ca/` · 不额外申请 `cookies`/`webRequest` 权限即可消除电脑唤醒/网络切换导致的假登出，并在用户回到 Canvas 后自动无感续期。
- 2026-11-28 · 冬季学期自动切换采用 `(year, season)` 学期序号排序（跨学年 `2026-2027` 保留至结束年）+「仅以已开学课程最高学期作为淘汰基线」+ `prefs.courseOverrides` 增量覆盖与换季迁移 · 修复 12 月中下旬提前把秋季期末课关掉的窗口期缺陷，同时保证用户平时手动开关课程后仍能自动切入冬季新课。
- 2026-11-28 · 隐私与视觉加固（`S-01`/`X-01`/`X-02`/`V-01`）：`Hide grades` 全局同步遮蔽 Grades/Updates/Popup；Canvas Inbox 只存 180 字纯文本摘要；`session_expired` 连续超过 7 天自动清理本地缓存并新增 `Sign out of IveDue`；建立 `docs/DESIGN.md` 与 `docs/COPY.md`，保证扩展与官网全配色过 WCAG AA（`>= 4.5:1`）并移除所有开发碎碎念与黑话。
- 2026-11-28 · 本地vendored引入 `fflate@0.8.3`（MIT）实现纯前端 Course Files 多课批量打包 `.zip`，对关闭 `/files` 权限的课程自动回退扫描模块 `File` 条目，并保持单个 50MB / 整包 200MB 上限与跳过列表回退。
- 2026-11-28 · Canvas 页面增强采用 `https://learn.ivey.ca/*` 声明式只读 Content Script（零新增权限、零 `innerHTML`、三模块全部独立开关），包含炭黑深色模式、左侧导航短标签+二次折叠，以及 Breakout Rooms（`external_tools/735`）当日 2 小时空闲推荐与日程写入；明确剔除个人自定义任务、全站 `⌘K`、PDF 宽屏直链与讨论区草稿。
- 2026-11-28 · 官网与扩展工作区融合 `uwloo.ca` 炭黑/暖纸+Ivey翡翠绿2px底线排印与 `ivey /` 瞬时跨模块搜索，同时使用 HyperFrames + FFmpeg 生成 24 秒 faststart MP4（513KB）通过 Workers `assets` 按需弹窗懒加载托管。
