# Agent Note: Bundle patch 按身份替换完整条目

Status: implemented

[English](2026-08-18-bundle-entry-replacement.md) | 中文

## Problem

Bundle 层原本可以插入 Loader 条目，也可以覆盖已有条目的字段，却不能替换已有 id 上挂载的插件。patch 外层的 `name` 已经是可选的身份匹配条件，因此写入不同的 `name` 只会让 patch 被跳过。以相同 id 插入新插件会在启动时触发重复条目错误；换一个 id 插入则会同时挂载两个插件，对 agent loop 这类单一所有者 seam 而言同样无效。树外组合包需要一种可 dump、可逆的操作：只替换一行，并在其他层已经占用该行时响亮失败。

## Decision

`@deepseek-ai/cordis-plugin-include` 公开 `PatchOptions.replace`，其值是去掉 `id` 后的完整 replacement `EntryOptions`。replacement patch 必须在外层携带 `id` 与 `name`；`id` 负责选择条目并保持稳定，`name` 则是预期的当前插件身份。replacement 提供其余所有字段，因此旧所有者的 `config`、`inject`、`group` 或 `disabled` 不会泄漏到新插件。

```yaml
- id: agent-loop
  name: '@deepseek-ai/dsh-agent-loop'
  replace:
    name: '@ezone/dsh-agent-opencode'
    config:
      runtime: opencode
```

replacement 采用严格语义。目标缺失、当前名称不匹配、replacement 自行声明 id，或同一 patch 把 `replace` 与 `insert`／外层 override 字段混用时，组合过程都会抛出异常。普通的按 id override 仍保持警告并跳过，因为共享 overlay 合理地可能提及只存在于另一表层的条目。因此，两个都预期原插件身份的 replacement 组合包会在第二层失败，而不是默默选出一个所有者。

该操作位于 `applyEntryPatches`，即启动、profile 标志推导、热重载和 `--dump-config` 共同使用的唯一组合函数。它在分离出的目标对象上原地替换，使列表位置与 id 保持稳定；同时从同一遍处理使用的索引中移除旧条目的嵌套 id，再把新条目加入索引，供后续层使用。现有 Loader 的同 id 更新路径会先事务式导入新插件，并在生命周期失败时回滚。移除或卸载 replacement 层只会从未修改的源条目重新组合，从而恢复原插件。

## Alternatives considered

**插入第二行并禁用默认条目。** 否决。该方案表达的是两个所有者；disable 过期后仍可能同时挂载两者，复用相同 id 时还会直接冲突。单行 seam 从结构上保证排他。

**让 patch 外层的 `name` 可被改写。** 否决。`name` 是既有的可选匹配条件，用于避免把 override 应用到错误插件。改变其含义会静默削弱现有 patch，也会移除本功能所需的冲突检查。

**把 replacement 合并进旧条目。** 否决。继承的 injection、group、disabled 或配置字段属于旧插件，对 replacement 可能无效。replacement 是完整条目，不是 override 的另一种拼法。

**向组合包公开命令式 Loader 变更。** 否决。命令式钩子不会出现在 `--dump-config` 中，需要第二套回滚与热重载协议，还会让卸载恢复依赖插件清理，而不是层重新组合。

## Verification

`packages/boot/app-boot/tests/profile.spec.ts` 固定单行组合、字段完整替换、移除层后的恢复，以及第二个声明者响亮失败的冲突。`config-reload.spec.ts` 启动真实的 base 与 replacement 模块，再移除该层并观察 replacement dispose 及 base 激活。`config-dump.spec.ts` 证明离线 dump 输出同一个 replacement 单行，并把来源归到替换层。既有 Loader replacement characterization test 继续负责先导入后 dispose 与失败回滚行为。

## Consequences

- 外部组合包可以替换单一所有者的运行时插件，而无需复制 profile、增加第二个 factory 或修改 Harness 持久化。
- replacement 组合包刻意与预期插件包名绑定。上游改名或先行替换属于必须评审的不兼容变化，启动会停止而非回退。
- 卸载与热移除会自动恢复下层，因为 patch 应用仍然彼此分离且可重复。
- vendored Include 包新增一项本地差异，已记录到 `vendor/README.md`，供未来同步上游时使用。
