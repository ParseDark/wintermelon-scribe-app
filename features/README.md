# 飞鸟速记 — 产品化 mockup

这些 mockup 对应「把 app 从配置中心变成产品」的头脑风暴结论：把功能划分成 6 层，本轮先把其中最关键的几层画出来。

| 层级 | 页面 | 状态 |
| --- | --- | --- |
| Layer 1 — 首次使用 / 身份 | [onboarding](onboarding/mockup.html) | 新增 |
| Layer 2 — Home / Dashboard | [home](home/mockup.html) | 新增，缺口最大 |
| Layer 3 — 实时反馈（录音悬浮条） | 现有 `src/renderer/src/caption/Caption.tsx`，暂未重做 | 保留 |
| Layer 4 — Configuration | [settings](settings/mockup.html) | 重新排版现有 App.tsx |
| Layer 5 — History / Data | [history](history/mockup.html) | 新增，缺口最大 |
| Layer 6 — 信任 / 系统状态 | 目前拆到 Home 的状态卡片里，未单独成页 | 合并处理 |

## 怎么看
每个 `mockup.html` 都是自包含的静态页面，直接用浏览器打开即可，无需启动项目（用 Tailwind Play CDN，联网才能看到样式）：

```bash
open features/home/mockup.html
```

## UI 库约束：shadcn/ui
组件结构和 class 命名严格对齐 [shadcn/ui](https://ui.shadcn.com/docs/components) 的实际实现（`data-slot` 属性、Card/Badge/Button/Input/Switch/Tabs 的官方 class 字符串），而不是自造一套外观相似但结构不同的 CSS。

后续如果要落地到真实代码，`src/renderer/src/components/ui/` 下已有的 `card.tsx`、`button.tsx`、`switch.tsx` 等可以直接对照这些 mockup 里的 `data-slot` 标记升级，或者用 `shadcn` CLI 补齐 Badge、Tabs、Input、Separator 等目前项目里还没有的组件。

## 配色：shadcn 官方 Zinc/Neutral
`shared/shadcn-tokens.css` 的数值直接取自 shadcn 官网默认主题（oklch 定义），黑白灰为主，强调色只出现在 primary 按钮、Switch 开关、焦点环上——不再是第一版里沿用的 macOS 蓝。`--success` 是本项目自行补充的语义色（shadcn 官方没有这个 token，用于状态点/徽章），取值参考 shadcn 图表色板里的绿色而不是随手挑的绿。真实 App 现有的 `src/renderer/src/App.css`（macOS 蓝 `#0071e3`）与这版不是同一套配色，是否要让实际代码切到 Zinc 中性色，还是保留 macOS 蓝、只在 mockup 阶段探索，需要你决定。

## 布局：横向矩形卡片
参考 onboarding 里"宽矩形卡片、内容横向排布"的观感，把 Home / History / Settings 也统一改成这种布局：
- 卡片本身更宽更矮（`max-w-720px` 容器 + `shadow-lg` + 较大内边距），而不是之前紧凑的小方块网格。
- 列表类内容（最近转写、历史记录、快捷操作）改成"一张宽卡片里用分隔线隔开的横向行"，而不是每条各自一个独立卡片。
- Settings 的分类导航从左侧竖排 rail 改成顶部横向的 Tabs 条，字段也从竖排改成一行内左右并排（如 API Key + 模型）。

## 最大的两个功能缺口
Home 的"最近转写"和 History 的整个页面都依赖同一个目前完全不存在的能力：**转写记录的本地持久化**。现在 `src/main/pipeline.ts` 处理完一次录音后只是把结果广播给窗口，从不落盘。这两个页面的详细数据依赖写在各自的 `README.md` 里，但落地顺序上建议先把这块存储做出来，Home 和 History 才有东西可展示。

## 各页面详情
- [home/README.md](home/README.md)
- [history/README.md](history/README.md)
- [onboarding/README.md](onboarding/README.md)
- [settings/README.md](settings/README.md)
