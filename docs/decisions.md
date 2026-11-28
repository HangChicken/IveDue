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
- 2026-11-28 · 针对 Ivey 课程 `Class Contribution` 常只写在 PDF Course Outline 中的情况，采用“`chrome.storage.local` 每课自定义 Contribution %（单填自动把 `100 - c%` 分配给 Canvas 作业）+ 诚实标注 Actively improving”方案 · 避开纯前端脆弱的 PDF 解析，10 秒即可让成绩推演贴合真实大纲，同时对用户保持坦诚。
