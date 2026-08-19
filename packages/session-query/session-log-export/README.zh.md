# @deepseek-ai/dsh-session-log-export

[English](README.md) | 中文

Web Session 日志下载控制，使用 `dsh-host-apiproxy` 拥有的 Host 流式 ZIP 端点。Host 半包注册 `/export`；浏览器半包在 Session Header 中提供会随界面语言显示为 `Session log` 或“会话日志”的 111×32 操作，以及一个供该按钮与斜杠命令共用的下载控制器和弹窗。ZIP 生成、原始 JSONL/zstd 读取、子 Session、附件、背压和 HTTP 错误语义仍由 [ApiProxy 下载实现](../../host/apiproxy/README.md)负责。

## 命令约定

| 输入 | 结果 |
|---|---|
| `/export` | 记录一组用户命令生命周期；提交命令的本地桌面端打开系统目录选择器，并把归档流式写入所选目录。非回环浏览器或没有原生选择器的 Host 回退到 `GET /api/session.export?sessionId=<id>&includeDescendants=true`。 |
| `/export <path>` | 返回错误。Host 只接受通过原生选择器选中的目录，不接受浏览器手工传入的路径。 |

该命令只由 Web bundle 挂载。只有 `/export` 返回成功时，本地 `command/executed` 确认才会在提交命令的浏览器中触发斜杠导出；其他标签页仍会渲染持久命令行，但不会重复执行副作用。Header 按钮直接调用同一个控制器。在回环环境中，两种入口都会调用 `host.saveSessionLog`：Host 打开原生目录选择器，以不覆盖现有归档的方式生成文件名，并把 ZIP 流直接写入磁盘；取消选择是无错误的空操作。非回环客户端或明确缺少原生选择器时，保留原有的 `HEAD` 预检加浏览器下载管理器流程。两条路径都不会在 JavaScript 中缓冲 ZIP。

Host 下载端点会在 `readRaw` 前 flush 活动的根 Session，因此斜杠命令触发的 ZIP 会包含启动下载的 `command/run` 与 `command/done` 事件对。冷持久化 Session 不需要 flush。

弹窗报告准备中、完成或失败。原生保存成功时显示用户所选目录中的绝对路径；浏览器回退则显示归档文件名，并引导用户前往系统“下载”目录。关闭弹窗不会取消正在进行的导出；该操作随后完成时也不会重新打开弹窗。每个 Session 同时只允许一项导出，重复操作会共用该任务。

## 组合

```yaml
- id: session-log-download
  name: '@deepseek-ai/dsh-session-log-export'
```

Web bundle 将本包与 `dsh-host-apiproxy`、`dsh-commands`、`dsh-client-ui-commands` 和 `dsh-client-ui-conversation` 一起挂载。本包把按钮和弹窗贡献到最右侧的 `conversation.session.header.utilities` 列表，与标题旁 `conversation.session.header.actions` 中的模式、Subagent 和 Task 配置项相互独立；Trajectory 不包含导出入口。

## 模型体验

### 用户 `/export` 控制

#### 模型看到什么

无。`/export` 留在用户命令平面，ZIP 下载不会进入模型历史。

#### Token 影响

为零。该命令不创建模型轮次。

#### KV Cache 影响

无。仅日志命令生命周期和浏览器下载不会改变派生请求前缀。

## 已知限制与暂缓事项

- 下载端点要求持久化后端具有逐 Session 原始工件。随附 JSONL 后端支持明文和 zstd 工件；本次改动不包含 SQLite 导出。
- 只有带原生目录选择器组合的回环客户端才能选择目录；远程和 browse-picker 部署使用浏览器下载回退。
- 浏览器回退的预检只报告 ZIP 开始流式传输前发现的失败。浏览器接受 GET 后发生的子 Session 或附件读取失败由浏览器下载管理器报告；原生 Host 路径会在弹窗中报告流式失败并删除不完整文件。
