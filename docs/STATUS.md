主写手：Antigravity

## Status
- 2026-11-28（正式上架 + 官网切换商店链接）：
  - **Chrome Web Store 已公开上架**：`v1.0.0` 初审通过（Item ID `pjfgkhmjfdfnjiclomdpcolddppcjeio`，链接 `https://chromewebstore.google.com/detail/ivedue/pjfgkhmjfdfnjiclomdpcolddppcjeio`）；Steve 已上传 `ivedue-v1.1.0.zip` 提交 `v1.1.0` 更新审核（权限与 `v1.0.0` 完全一致）。
  - **官网与文档已切换为正式商店链接并部署**：`site/ivedue-worker.js` 顶栏/首屏 CTA、页脚及 JSON-LD 全部指向正式 Chrome Web Store 链接、移除「审核中」安装弹窗，已部署至 `https://ivedue.hangchicken.com`（Worker Version `fb38ea34`）；`README.md` 同步以 Chrome Web Store 作为首选安装方式。
- 2026-11-28：`v1.1.0` 第三批（去同质化编辑部风官网 + 动效翻页画册 + Ivey Contribution 本地权重与诚实说明）已完成并打包 `ivedue-v1.1.0.zip`：
  1. **官网去同质化重做（`site/ivedue-worker.js`）**：改为契合 Ivey Case-Method 气质的 **Editorial Case-Brief 暖宣纸深林绿架构**——居中衬线首屏 + **4 页丝滑动效翻页画册（Flip-Deck Stage，支持按钮/章节/键盘 `←/→` 翻页及实时交互）** + 四宫格 Ivey 专属账本 + 单栏细线 Q&A；同时彻底修复此前 `.tour-card { display: grid }` 覆盖原生 `[hidden]` 的切换 bug。
  2. **Ivey Contribution & Syllabus 权重本地补齐 + 诚实说明（`grades.js`、`grades-view.js`）**：支持每门课本地配置 `Class Contribution %`（单填即可自动将剩余权重分配给 Canvas 书面作业，持久化到 `chrome.storage.local`，并附 `Course Syllabus ↗` 直达），并在插件与官网醒目注明 **“Actively improving — 正在持续改进课程大纲数据获取”**。
  3. **完整 `v1.1.0` 能力集**：Session `#N` 模块直达与 `Prep/Post Work` 抽屉、统一通知流 `Updates`（成绩/DDL/公告/站内信）、`Grades & What-If` + 教室防窥 `•••%`、全局 `/` 搜索、一键 `.ics` 导出、工具栏角标三档切换、`@cure53/DOMPurify` 致谢。
- 测试：`node --test` **124/124** 通过（`America/Toronto` / `Asia/Shanghai` / `Asia/Seoul` / `UTC` 四时区全绿）。

## Next
- 等 Chrome Web Store `v1.1.0` 更新审核通过后，可视需要用 `v1.1.0` 新界面替换 `site/assets/` 及商店展示截图。
- 后续可选功能池（来自 Inbox #8 盘点）：Course Files 课件搜索与一键批量打包 ZIP（可内嵌 `101arrowz/fflate` 并致谢）、Learning Team 小组名册速查（`/api/v1/users/self/groups`）；探索更深入的 Canvas 课程大纲权重自动提取；等 IveDue 形成完整独立特色后再补上对 WatToDue 的专门鸣谢。
