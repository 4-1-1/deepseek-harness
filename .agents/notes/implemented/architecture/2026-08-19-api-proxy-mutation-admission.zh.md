# Agent Note: APIProxy owns generic user-mutation admission

Status: implemented

[English](2026-08-19-api-proxy-mutation-admission.md) | 中文

## Problem

APIProxy 通过多个领域承载用户意图：prompt 与取消、Session 和 Workspace 生命周期、subagent、goal、settings、credentials、原生 Host 动作、模型发现以及 pending interaction 响应。只保护 Composer 或某一个 Agent 方法，会使其它客户端和直接 API 调用方仍能触达其余副作用。远程控制 Host 还必须区分 Core 签发的 permit 与不可信请求提供的字段，同时不能改变 DSH 原生 Session 事件或投影流程。

## Decision

`@deepseek-ai/dsh-host-apiproxy` 持有一个以 `RpcMethodMap` 为键的穷尽操作表。每个条目被分类为 `read` 或 `user-mutation`；`respond` 是额外的用户 mutation，表中不存在的操作默认拒绝。`createApiProxy` 在共享网关实现中装饰各领域方法，位置早于任何领域处理器读取 payload 或执行副作用。

挂载可选的 `ApiMutationAdmissionService` 会在 owner 存在前启用 fail-closed 模式。它的 `register(owner)` effect 只接受一个 authority，重复注册会失败。精确的异步 disposer 会在第一次 await 前把注册标为 closing，调用 `owner.disarm()`，排空每次 `owner.begin({operation, origin, payloadDigest})` 前预留的 active set，并且只在所有处理器都调用 `owner.complete(guard, outcome)` 后释放注册。disarm 失败会保留 closing 注册，因此无 guard 的 mutation 或替换 owner 都不能与不确定的 authority 竞态。省略该服务会保留 DSH 原生行为，使部署可以选择接入而不在 Harness 中引入产品特定分支。

Origin 是 Host 持有的状态。调用默认使用 `{kind: 'local-dsh'}`；`withTrustedRemoteApiMutation` 通过 Node 异步上下文，在一次 Host dispatch 周围附加非空的 Core permit。payload 中名为 `origin` 或 `permit` 的字段没有作用。Admission 接收规范 JSON 的 SHA-256 摘要，而不接收 prompt 正文、路径、凭据或其它 payload 内容。

Runtime Session append、assistant/tool 事件、persistence replay 和事件流不调用 APIProxy 用户处理器，因此不进入 admission。Operation guard 只 fence 后续用户 mutation，不暂停已由旧 owner admission 的 Agent turn。

## Alternatives considered

**只保护 prompt 和取消。** 拒绝，因为 Workspace、Session 创建、队列编辑、subagent、goal、settings、credentials、原生 Host 动作和 interaction 响应仍是独立写路径。

**允许调用方把请求标为 remote。** 拒绝，因为浏览器和其它 transport payload 不可信。只有已经持有 Core permit 的 Host 进程代码可以进入 remote 异步上下文。

**把 admission 放在一个 HTTP 或 WebSocket carrier。** 拒绝，因为 in-process client 和未来 carrier 会绕过它。APIProxy 是所有 client shape 共用的实现。

**让 runtime event append 经过同一个 guard。** 拒绝，因为 owner transition fence 的是新用户意图，不是已由旧 owner admission 的 Agent operation 的完成与持久化。

## Verification

`packages/host/apiproxy/tests/mutation-admission.spec.ts` 通过真实 `createApiProxy` 调用所有已分类用户 mutation，传入处理器绝不能观察到的无效 payload，并断言 `mutation-denied`。测试还固定 pending interaction response admission、未知操作 fail-closed、read、runtime append 与 persistence replay 绕过、可信 remote origin、仅摘要 intent、returned/thrown outcome、无 owner 与 disarm 失败时拒绝、重复 owner 拒绝和 disposer 排空顺序。Package TypeScript build 会让新增但未分类的 `RpcMethodMap` 成员无法编译。

## Consequences

- 挂载服务后，所有 APIProxy 用户 mutation 都在同一个副作用前位置可见；disarm 与精确 operation guard 排空完成前，owner 不能卸载或被替换。
- 远程集成不需要 Harness 中的 EZone 条件分支，但 Host 必须使 permit 远离请求 payload，并且只在匹配的 dispatch 周围调用 `withTrustedRemoteApiMutation`。
- 新增 APIProxy 方法必须先明确 read/write 分类，package 才能编译。
- 未挂载 admission service 的原生部署保持现有行为与性能，额外成本仅为本地分类 wrapper。
