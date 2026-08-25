# Agent Note: 产品品牌 Slot 保留外壳行为

Status: implemented

[English](2026-08-19-product-brand-slots.md) | 中文

## Problem

Web 外壳直接在侧边栏和空白会话主视觉中绘制随包 DeepSeek 字标。组合产品可以添加相邻界面，却无法在不替换整个外壳条目或依赖私有 DOM 与样式的情况下展示自身身份。替换完整条目还会接管产品不需要持有的导航、布局和空状态行为。

## Decision

侧边栏声明根作用域单实例 Slot `sidebar.brand`，并在外壳持有的控件内为 `sidebar-wide` 与 `sidebar-rail` 位置渲染它。会话外壳声明根作用域单实例 Slot `conversation.hero.brand`，在外壳持有的预览徽标之前显示标志与名称。每个 owner share 只提供位置和最大 Logo 高度。Slot 为空时渲染既有 DeepSeek 品牌，因此随包 Web profile 的输出不变。

品牌贡献方只提供展示。侧边栏继续持有新建会话和折叠行为，会话外壳继续持有主视觉布局、预览徽标与编辑器生命周期。Slot 注册与卸载遵循既有[Slot 系统标准](../architecture/2026-07-22-slot-type-chain-implementation.md)。

## Alternatives considered

**替换侧边栏与会话条目。** 这会把无关的导航、会话、编辑器和布局职责授予品牌插件，并要求它复制随包行为。

**覆盖私有 DOM 或全局 CSS。** 选择器会让外部产品耦合实现细节，也无法参与 Slot 生命周期和卸载。

**增加全局品牌服务。** 当前消费者只需要在两个明确位置提供 React 展示，不需要新的跨进程能力或持久状态 owner；窄范围子 Slot 可以复用现有组合机制。

## Consequences

产品只替换可见品牌，升级和卸载仍保留外壳所有权。两个位置的包 owner 与布局参数不同，因此保持独立注册。希望两个位置显示同一身份的贡献方必须同时注册两处；缺失任一注册时，该位置会有意保留随包回退内容。
