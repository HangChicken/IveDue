# DESIGN.md — IveDue 设计系统与工程美学基线

## 两个界面的模式分工
1. **Extension UI（Popup + Full view）— `Operate` 模式**：工具界面。融合 `uwloo.ca` 极简瑞士编辑排印（炭黑 `#121413` / 暖纸 `#fafaf8` + 2px Ivey 翡翠绿底线锚点 + 统一 `ivey /` 搜索框），追求高扫描效率、零装饰干扰、键鼠无障碍、深浅色 WCAG AA 对比度 `>= 4.5:1`。
2. **Product Site（`ivedue.hangchicken.com`）— `Persuade` 模式**：方向 6C「等宽 + 像素」：全站等宽字体、自绘 5×7 像素标题字、方角与虚线框线、像素图标与像素光标；一块常驻 Ivey 绿 LCD 窗口承载 4 页交互 Flip Deck；按需懒加载 24 秒演示视频弹窗。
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

## Website（`site/ivedue-worker.js`）— 方向 6C 等宽 + 像素

参考：charm.sh、ghostty.org、departuremono.com。拒绝：居中衬线大标题、斜体强调词、脉冲点胶囊、三个并列 CTA。

### 字体
- **标题**：自绘 5×7 像素字（`PX_FONT`，仅大写 A–Z），服务端渲染为每个单词一个 `<svg class="pxw">`，按 `--cell`（桌面 10px / 平板 8px / 手机 5px；小节标题 5px / 4px）整数像素缩放；真实文字放在同级 `.sr-only` 给读屏和搜索。新增标题只用 A–Z 和空格。
- **正文**：Geist Mono（OFL，`site/public/fonts/geist-mono-latin.woff2`，可变字重 100–900，`font-display: swap` + `preload`）。
- **框线图**：`--grid-mono`（系统等宽）。Geist 子集没有 box-drawing 字形，混排会错列，所以 `<pre>` 流程图和 ZIP 目录树统一用系统等宽。

### Tokens

| Token | Light | Dark | 用途 / 对比度（`tests/contrast.test.js` 校验） |
|---|---|---|---|
| `--bg` / `--bg-2` | `#eef0ea` / `#e3e7df` | `#0b0e0d` / `#131816` | 页面底色 / 框线图底 |
| `--fg` / `--fg-2` / `--fg-3` | `#101412` / `#3c4540` / `#59625c` | `#e3e8e3` / `#b3bbb5` / `#8f9993` | `--fg-3` on `--bg-2` >= 4.5:1 |
| `--line` / `--line-2` | `#b4bcb3` / `#8e978f` | `#2c3430` / `#46514b` | 实线 / 虚线分隔 |
| `--accent` / `--accent-ink` / `--on-accent` | `#0d5245` / `#0d5245` / `#fff` | `#2f8f78` / `#6fcdb4` / `#04140f` | 主按钮、像素光标块、小方块项目符号 |
| `--lcd-0` / `--lcd-1` / `--lcd-2` / `--lcd-3` | `#082b23` / `#0d5245` / `#3f8a72` / `#bfe3cf` | 同左（LCD 窗口不随主题变） | Deck 窗口：深底 / 主场 / 框线 / 薄荷字 |
| `--lcd-ink-2` | `#9dd0b8` | 同左 | LCD 次要文字（on `--lcd-1` >= 4.5:1） |
| `--warn` / `--exam` / `--violet` | `#ffb4a2` / `#f5d27a` / `#c9cffd` | 同左 | Missing / Exam 与空档 / 第二课程标签（on `--lcd-0`） |

### 组件语言
- 全部方角；分隔用 1px 虚线，表头用 2px 实线。不要圆角、阴影卡片、胶囊。
- 按钮：2px 实线方框；主按钮 Ivey 绿实底，hover 变 `--lcd-0` 底 + 薄荷字；次要动作用下划线文字按钮。
- Deck：`--lcd-0` 标签栏，当前标签薄荷底反色（TUI 选中态）；4 段像素进度条；窗口外 4px 棋盘格「抖动阴影」。
- 图标：`pxIcon()` 0/1 网格画成 SVG，`currentColor`，`shape-rendering: crispEdges`。不用 emoji 或 Unicode 字形当图标。
- 光标：两色像素箭头（data URI），链接与按钮保留系统手型回退。
- 动效：只用 `steps()`（Deck 切换 `steps(7)`、标题后方块光标闪烁）；`prefers-reduced-motion: reduce` 全部关闭。

### 行为约束
- 隐藏 slide 同步 `inert` + `aria-hidden="true"`；`ArrowLeft` / `ArrowRight` 只在 `#deck` 内响应。
- 视频弹窗 `<dialog closedby="any">` + `showModal()`；Safari 无 `closedby` 时用点击框外关闭的回退。
- 窄屏（`<= 640px`）显示「Chrome extensions install on a computer.」+ `Copy store link`；Deck 标签只留像素图标。
- 首页可见文案不出现 `learn.ivey.ca`（隐私页技术说明保留一次）；无感叹号（测试校验）。

## 字体（2026-11-30）
- 官网正文：Geist Mono（需要粗细与长文可读性）。
- 像素点缀：Departure Mono（Helena Zhang，SIL OFL 1.1，`site/public/fonts/departure-mono.woff2` + 许可证同目录），只在 11px、常规字重下使用：导航链接、事实条、Deck 标签、徽章/标签、页脚、说明小字。不要放大到非 11 倍数字号、不要加粗（像素字体会糊或伪粗）。
- 标题：自绘 5×7 像素字。
