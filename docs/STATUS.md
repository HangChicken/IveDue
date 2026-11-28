主写手：Antigravity

## Status
- 2026-11-28：`v1.1.0` 第二批升级已通过实测、重新打包 `ivedue-v1.1.0.zip`、部署线上 `https://ivedue.hangchicken.com` 并推送 GitHub：
  1. **Grades & What-If 成绩推演 + 教室防窥（`#grades`）**：复用既有 `assignment_groups` + `courses?include[]=total_scores`（零新增权限），同时支持加权大纲组（`group_weight`）与 Ivey 常见 100 分制课程；采用 **Smart Ungraded** 口径（未出分期末不拉低当前均分），支持任意作业本地输入 **What-If** 分数实时推演，并提供一键 **Hide scores（`•••%`）** 教室防窥模式。
  2. **全局即时搜索（`/`）与一键 `.ics` 日历导出**：Full View 顶部新增即时搜索框（按 `/` 聚焦、`Esc` 清空，跨 `Dues`、`Grades`、`Updates` 实时过滤）；Calendar 与 Settings 新增纯本地 RFC 5545 `.ics` 导出，一键导入 Apple / Google / Outlook 日历。
  3. **双端 Common Questions (FAQ) 与开源致谢**：插件 `Settings` 与官网同步内置折叠式 `Common questions`；在 `README.md`、插件 `Settings` 与官网底部明确附上 `@cure53/DOMPurify` 超链接致谢，并按现阶段要求移除全部 `WatToDue` 字样。
  4. **官网全面升级（`site/ivedue-worker.js`）**：升级 Omnibox 搜索匹配 `<title>` 与 `/icon.svg` 路由、注入 Schema.org `SoftwareApplication` + `FAQPage` JSON-LD、采用暖调径向画布 + 双栏 Hero 4 视图实时交互工作台（`01 Dues / 02 Session #10 / 03 Grades What-If / 04 Updates`）+ `Inside the Extension` 导览 + `No Backend` 三步数据流图 + `/terms` 页面。
  5. **第一批 `v1.1.0` 底座**：Session `#N` 模块直达与 `Prep/Post Work` 抽屉、事件细分（`Exam` / `Class` 等）、统一通知流 `Updates`（成绩/DDL/公告/站内信）、工具栏角标三档切换。
- 测试：`node --test` **124/124** 通过（`America/Toronto` / `Asia/Shanghai` / `Asia/Seoul` / `UTC` 四时区全绿）。

## Next
- 等 Chrome Web Store 上的 `v1.0.0` 初审通过后，上传本地 `ivedue-v1.1.0.zip` 作为更新包，并在 `site/ivedue-worker.js` 中将安装按钮切换为正式商店链接。
- 后续可选功能池（来自 Inbox #8 盘点）：Course Files 课件搜索与一键批量打包 ZIP（可内嵌 `101arrowz/fflate` 并致谢）、Learning Team 小组名册速查（`/api/v1/users/self/groups`）；等 IveDue 形成完整独立特色后再补上对 WatToDue 的专门鸣谢。
