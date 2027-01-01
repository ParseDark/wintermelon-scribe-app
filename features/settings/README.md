# Settings（设置）

对应头脑风暴中的 **Layer 4 — Configuration**。这是现有 `src/renderer/src/Shell.tsx` 的重新定位：从"打开就是整个 App"降级为"从 Home 跳转进来的一个子页面"。

## 与现状的差异
现有 `Shell.tsx` 是单一竖向滚动长页面，所有配置项（实时转录、备用转录、AI 润色、通知）平铺在一起，保存按钮固定在顶部。这版 mockup 把它改成 **左侧分类导航 + 右侧详情** 的结构：

- 左侧 rail：实时转录 / 备用转录 / AI 润色 / 快捷键 / 通知 / 关于。
- 右侧内容区：只渲染当前选中分类，配合每个分类各自的"保存"操作，而不是整页共用一个保存按钮。
- 新增「快捷键」「关于」两个分类占位——快捷键目前是写死的 `Ctrl + /`（见 `src/main/global-hotkey.ts`），如果做成可配置项，需要这里作为入口；「关于」用于放版本号、开源许可等，目前完全没有。

## 保留的内容
API Key 输入、模型选择、AI 润色的 prompt/temperature/maxTokens 等字段直接沿用现有 `AppConfig` 结构（`src/shared/ipc.ts`），没有新增数据模型，只是重新排版和分组。

## 状态
- 密钥缺失时的报错逻辑（`streamingKeyMissing`、`batchKeyMissing`）应保留，展示位置从"整页顶部横幅"改为"具体分类的字段旁"，因为用户此时已经在对应分类里，不需要跳出去看提示。
- 分类切换应该是本地状态，不需要每次都整页重新请求配置。

## 数据依赖
无新增依赖，复用现有 `window.scribeBridge.getConfig()` / `setConfig()`（`src/preload/index.ts`）。唯一潜在新增：如果要支持"修改快捷键"，需要新的 IPC 通道来动态注册全局快捷键（现有 `global-hotkey.ts` 是启动时写死注册的）。
