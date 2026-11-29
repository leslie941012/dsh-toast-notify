# 回合结束弹窗 / dsh-toast-notify

DSH 插件：在**回合真正结束**时弹一条 Windows 系统通知，方便切走的人回来。

它等的是宿主发出的 `turn/end` 会话事件——此时答复已经落盘并渲染完成，所以弹窗和正文同步，不会出现「通知来了但窗口还在思考」。这是它和「在工具调用里直接弹窗」的根本区别：后者必然早于正文，靠延迟参数猜不准（实测漂移 8～60 秒）。

## 行为

- 监听 `session/event`，只处理三种事件：`turn/start`（记开始时间）、`tool/result`（计数）、`turn/end`（触发弹窗）。
- 有工具调用的回合 → 标题 `✅ 任务完成`；纯对话回合 → `💬 回复好了`。
- 正文 = `用时 N 秒 · K 次工具调用`。
- 子会话（`session.header.origin === 'subagent'`）不弹。
- 弹窗由分离子进程完成，插件本身不阻塞、不向回合抛错；失败只写 `console.error`。

## 前置条件

1. **Windows**：toast 走 PowerShell 5.1 的 `Windows.UI.Notifications`。pwsh 7 没有 WinRT 投影，会在加载类型时失败；非 Windows 平台上插件直接 no-op。
2. **不需要额外准备**：弹窗脚本随包附带（`examples/notify.ps1`），装完就能弹。

   脚本解析顺序：配置里的 `scriptPath` → `%USERPROFILE%\.dsh\bin\notify.ps1`（机器级覆盖，存在才用）→ 包内自带的那份。想换名字、图标或静音策略，把改过的脚本放到 `%USERPROFILE%\.dsh\bin\notify.ps1` 即可，优先级高于自带版本。自备脚本只要接受 `-Title` / `-Body` / `-Silent`，退出码 0 表示已弹出。

## 安装

```powershell
git clone https://github.com/leslie941012/dsh-toast-notify.git
```

然后在 DSH 里让 agent 调 `plugin_manager`：`action: install_bundle`，`target: file:/绝对路径/dsh-toast-notify`。也可以 `npm pack` 出 tgz 再装同一个 spec。

装完**必须重启 DSH**——`applied` / `active` 只代表 profile 配置已写入，运行中的会话不会热加载新装的 bundle（实测：装完后的回合 `turn/end` 零触发）。

装好后在 `~/.dsh/profiles/<profile>/package.json` 的 `dsh.profile.bundles` 里能看到 `@local/dsh-toast-notify`。

## 配置

改 `cordis.patch.yml` 里插件行的 `config`：

| 键 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | `false` 只记录不弹 |
| `scriptPath` | `~/.dsh/bin/notify.ps1`（按 `os.homedir()` 解析） | 弹窗脚本路径 |
| `powershellPath` | `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` | 必须是 5.1（pwsh 7 无 WinRT 投影） |
| `minSeconds` | `0` | 短于该秒数的回合不弹，用来压掉快速问答 |
| `silent` | `false` | 静音弹窗 |

## 已知限制

- 安装或更新后需重启 DSH 才加载（运行中会话不热加载）。
- 从不发 `turn/end` 的会话类型（部分 agentic/harness 会话）不会触发。
- 用户手动中断的回合也会收到 `turn/end`，因此可能弹出一条「完成」——文案不准确，但补一次通知比漏一次划算。
- 来源名与图标由脚本里的 AppUserModelID 决定，插件不参与外观。默认值指向 Windows PowerShell，所以通知显示成「Windows PowerShell」。想显示成某个已安装应用（比如 DSH 桌面端）的名字和图标，复制一份脚本改掉 `$Aumid`，再把 `scriptPath` 指过去即可。

## 许可

MIT
