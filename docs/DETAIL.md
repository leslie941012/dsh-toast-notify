# 回合结束弹窗

任务做完要弹一条系统通知，方便切走的人回来。难点不在弹，而在**什么时候弹**。

## 为什么不在工具里弹

模型可以在回合中途调 `notify.ps1` 弹窗，但那时正文还没生成完：通知先到，用户切回来看到的是「思考中」，还得再等几十秒。实测延迟窗口在 8 秒到 60 秒之间跳动，靠 `-DelaySeconds` 猜不准。

本插件改等宿主自己发出的 `turn/end` 会话事件——答复此时已经写进会话日志并渲染完成，所以弹窗和正文是同步的。

## 行为

- 监听 `session/event`，只看三种事件：`turn/start`（记开始时间）、`tool/result`（计数）、`turn/end`（触发弹窗）。
- 有工具调用的回合 → 标题 `✅ 任务完成`；纯对话回合 → `💬 回复好了`。
- 正文 = `用时 N 秒 · K 次工具调用`，两者都没有时退回 `回答在上面`。
- 子会话（subagent）的回合不弹。
- 弹窗是全新的分离子进程（`notify.ps1`），插件本身不阻塞、不抛错到回合里；失败只写 `console.error`。

## 配置

在 `cordis.patch.yml` 的插件行里改 `config`：

| 键 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | `false` 只记录不弹 |
| `scriptPath` | 见下 | 弹窗脚本；留空时按 `%USERPROFILE%\.dsh\bin\notify.ps1` → 包内 `examples/notify.ps1` 的顺序解析 |
| `powershellPath` | `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` | 必须是 5.1，pwsh 7 没有 WinRT toast 投影 |
| `minSeconds` | `0` | 短于该秒数的回合不弹，用来压掉快速问答 |
| `silent` | `false` | 静音弹窗 |

## 已知限制

- **安装后需重启 DSH（或重开会话）才加载**：`plugin_manager` 报 `applied`、插件列表显示 `active` 只代表 profile 配置已写入；运行中的会话不会热加载新装的 bundle（2026-11-29 实测：安装后两个回合的 turn/end 均未触发，notify.log 零记录）。
- **仅 Windows**：toast 走 PowerShell 5.1 的 `Windows.UI.Notifications`。
- 从不发 `turn/end` 的会话类型（部分 agentic/harness 会话）不会触发；本机桌面端的标准分步会话会发。
- 弹窗来源名与图标由 `notify.ps1` 所用的 AppUserModelID 决定，插件不参与外观。
- 一个回合弹一条；同一 tag 的 toast 会替换上一条，屏幕上不会叠加。
