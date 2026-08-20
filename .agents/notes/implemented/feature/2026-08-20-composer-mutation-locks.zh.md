# Agent Note: Composer mutation 锁保留原生界面

Status: implemented

[English](2026-08-20-composer-mutation-locks.md) | 中文

## 问题

产品级 writer 切换需要让本地浏览器停止产生用户 mutation，同时不能停止已经运行的 agent（智能体）。用一条只读提示替换完整 `conversation.composer` chain，会隐藏驻留草稿、待处理审批或问题，以及原生停止控件。它还会让产品条目压过所有功能自己拥有的 takeover，尽管那些界面作为只读状态仍然有用。

既有 `ctx.conversation.blocks.set()` seam 会保留原生 textarea，但只表示一个 blocker。临时产品锁会覆盖模型路由 block，而清除产品锁又可能擦掉锁定期间发生变化的路由故障。该 seam 也没有区分输入、停止和 pending interaction mutation。

## 决策

`ComposerBlocks.hold(sessionId, block)` 叠加一个由生命周期拥有的 block，并返回幂等释放函数。普通 `set()` 值会在其下继续变化。held block 取得显示优先级，布尔限制取并集，因此释放最后一个 hold 后显出的是普通层最新值，而非注册时保存的旧副本。

每个 block 仍会让原生输入框不可交互。`lockStop` 会进一步禁用两种停止按钮布局，同时保留正在运行的任务与 transcript。`lockInteractions` 随 `conversation.composer` 的 owner currency 传递：审批、通用问题和计划审阅条目仍然被选中，但其回答、拒绝、取消、跳过、提交及决定控件会被禁用。展开、最小化与题目导航不会跨越 mutation 边界，因此仍可使用。

这只是浏览器 affordance，不是授权。Host 或产品 authority 仍必须拒绝当前 writer 无权执行的每一个 mutation。

## 考虑过的替代方案

**用一条只读提示替换 composer。** 否决，因为它会隐藏原生草稿和 pending interaction，改变 slot 优先级，并在用户最需要理解接管时反而展示更少状态。

**让产品调用 `set()`，再恢复它观察到的值。** 否决，因为 hold 期间下层 owner 仍可能改变 block；恢复旧快照会丢掉当前事实。

**禁用整棵 conversation tree。** 否决，因为阅读、滚动、复制、展开、导航和已经运行的轮次都不会产生被 fence 的用户 mutation。

## 后果

产品无需再用高优先级 composer replacement 表达只读 owner 状态。它可以从已经受可见会话作用域约束的组件取得 block，并随组件生命周期释放。所有权变化前后，草稿 DOM 身份与值保持不变，pending interaction 内容保持可见，切换前已经 admission 的轮次继续运行。

模型选择器保持可用。block 不试图枚举所有可能的本地设置；它只标记 conversation surface 拥有的三类 mutation。今后加入 chain 且能回答 Host 的 pending-interaction 条目必须遵守 `lockInteractions`。

## 验证

block registry 测试会在远程 hold 生效期间改变下层模型路由 block，并证明释放后显出新值。InputBar 行为覆盖主停止按钮与可继续 subagent 的独立停止按钮。审批、通用问题和计划审阅组件测试证明内容保持可见、响应控件被禁用，而本地导航仍然可用。

## 模型体验

无变化。锁只改变浏览器控件，不新增 prompt、工具、事件或 provider 请求内容。

#### KV Cache 影响

无。
