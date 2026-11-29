# COPY.md — IveDue 文案规则与统一词表

写扩展 UI、官网、隐私页、Chrome Web Store 描述前，先对照本页。

## 七条原则
1. **按钮写动作，越短越好**：`Sign in` · `Retry` · `Full view` · `Undo check-off` · `Course outline weights` · `Save weights` · `Copy store link`。
2. **不解释用户已经知道的事**：删掉自嗨或重复按钮含义的副标题/tooltip（例如顶栏重复副标题、`"Open the full workspace in a tab"`）。
3. **不把开发过程留在界面上**：禁止 `Actively improving`、`work in progress`、`Beta`、`honest limits`、或内部实现细节（`chrome.storage.local`、`read-only GET`、`#context_module`、`Class · not in badge`）。只诚实写清楚现在怎么用。
4. **新概念第一次出现用大白话解释**：`Session 10 · Module items`、`Current grade counts graded work only`、`Missing` 抽屉内直接写一行解决说明。
5. **形式配得上内容**：tooltip 最多一行；长说明放进 `<details>` 折叠；报错只说「发生了什么 + 下一步做什么」，绝不透传原始异常栈。
6. **一个概念只有一个名字（统一词表）**：

| 概念 | 统一英文用词 | 禁用旧词 / 黑话 |
|---|---|---|
| 待办主视图 / Popup 第一页 | `Agenda`（列表切换为 `List` / `Calendar`） | `Dues` / `Schedule` |
| 已完成折叠区 | `Done` | `Completed / Cleared` |
| 完整工作区按钮 | `Full view` | `Open full` |
| 通知流里截止日期变更 | `Due dates` / `Due date changed` | `DDL` / `DDL changed` |
| 恢复跟随 Canvas 提交状态 | `Undo check-off` | `Use Canvas status` |
| 仅计算已出分作业的当前均分 | `Current grade` / `Graded work only` | `Smart Ungraded standing` |
| 课程大纲与 Class Contribution 权重 | `Course outline weights` | `Syllabus / Contribution %` |
| 教室防窥开关 | `Hide grades` / `Show grades` | `Hide scores` / `Show scores` |
| 角标 48h 档位 | `Today & tomorrow` | `Urgent only (48h)` |
| 时区选项 | `Toronto time (default)` / `Follow system (...)` | `America/Toronto` 裸 ID |
| Q&A 小节标题 | `Common questions` | `Questions & honest limits` |
| 课件搜索与打包 | `Course Files` / `Download ZIP` | `Material scraper / Dump` |
| 小组与约房 | `Teams & Rooms` / `Breakout Assistant` | `Auto-booker` |
| 批改评语分类 | `Feedback` | `Comments / Annotations` |
| 目标分计算器 | `Target course grade` | `Grade solver` |

7. **语气克制、自然、像英语母语者**：sentence case，不用感叹号和 emoji，不用 `amazing / seamless / effortless` 营销腔。
