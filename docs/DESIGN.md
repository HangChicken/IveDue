# DESIGN.md — IveDue 设计系统与工程美学基线

## 两个界面的模式分工
1. **Extension UI（Popup + Full view）— `Operate` 模式**：工具界面。融合 `uwloo.ca` 极简瑞士编辑排印（炭黑 `#121413` / 暖纸 `#fafaf8` + 2px Ivey 翡翠绿底线锚点 + 统一 `ivey /` 搜索框），追求高扫描效率、零装饰干扰、键鼠无障碍、深浅色 WCAG AA 对比度 `>= 4.5:1`。
2. **Product Site（`ivedue.hangchicken.com`）— `Persuade` 模式**：Editorial Case-Brief + `uwloo.ca` 克制排印融合，保留衬线主标题、4 页交互 Flip Deck 与按需懒加载 24 秒演示视频弹窗。
3. **`learn.ivey.ca` Better Canvas 增强层**：完全独立开关，覆盖炭黑深色模式（避开 Quiz/iframe 冲突）、左侧导航短标签与二次折叠，以及 Breakout Rooms 2 小时自由空档助手。

---

## Extension Tokens（`extension/styles/variables.css`）

| Token | Light | Dark (`[data-theme="dark"]` & `auto`) | 用途 & 对比度基线 |
|---|---|---|---|
| `--td-bg` | `#fafaf8` | `#121413` | 页面底色 |
| `--td-surface` | `#ffffff` | `#181a19` | 卡片、输入框、顶栏表层 |
| `--td-surface-2` | `#f4f4f1` | `#1f2220` | 次级表层、分栏头、折叠内容区 |
| `--td-text` | `#161817` | `#eceee9` | 主正文（>= 14:1） |
| `--td-text-2` | `#464a47` | `#b6bab4` | 次要说明（>= 7:1） |
| `--td-text-3` | `#5f635e` | `#939892` | 弱化文字/时间戳（>= 5.4:1 on `--td-surface-2`） |
| `--td-accent` | `#0f5c4d` | `#4fb8a1` | 主操作、已勾选、未读点 |
| `--td-on-accent` | `#ffffff` | `#0b1f1a` | `--td-accent` 上文字（>= 7:1） |
| `--td-danger` | `#b42318` | `#f07167` | Overdue / Missing 文字与边框 |
| `--td-danger-btn` | `#b42318` | `#c81e1e` | 危险确认按钮底色（白字 >= 5.5:1） |
| `--td-exam` | `#92400e` | `#f59e0b` | Exam 徽章与左侧标识（>= 6.3:1 on `--td-exam-soft`） |

### 工程美学规则
- 卡片左侧状态条用 `box-shadow: inset 3px 0 0 ...`，绝不用 `border-left`（保证复选框在所有卡片上像素级对齐）。
- 表单数字输入优先 `type="text" inputmode="decimal"` + 草稿状态（`allocDrafts` / `whatIfDrafts`）+ 唯一 `data-focus-key`，防止重绘打断输入。
- 不在根节点或整页容器放 `aria-live="polite"`，只对 toast 用 `role="status"`。
- 所有交互控件保留 `:focus-visible` 焦点环并尊重 `prefers-reduced-motion: reduce`。

---

## Website Tokens（`site/ivedue-worker.js`）

| Token | Light | Dark | 对比度基线 |
|---|---|---|---|
| `--paper` | `#fafaf8` | `#121413` | 主背景 |
| `--card` / `--card-muted` | `#ffffff` / `#f4f4f1` | `#181a19` / `#1f2220` | 卡片与浅表层 |
| `--ink` / `--ink-2` / `--ink-3` | `#161817` / `#464a47` / `#5d635e` | `#eceee9` / `#b6bab4` / `#939892` | `--ink-3` >= 5.5:1 |
| `--ivey` / `--ivey-ink` | `#0d5245` / `#0d5245` | `#197461` / `#6ee7cb` | 白字 on `--ivey` >= 5.6:1 |
| `--slot-1-ink` | `#4338ca` | `#a5b4fc` | 课程标签对比度 >= 7.9:1 |

- 隐藏 slide 必须同步设置 `inert` + `aria-hidden="true"`。
- 键盘 `ArrowLeft` / `ArrowRight` 仅监听 `#deck` 内部事件，不劫持整页滚动。
- 窄屏（`<= 640px`）显示桌面端安装提示与 `Copy store link` 按钮。
