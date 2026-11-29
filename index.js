/**
 * dsh-toast-notify
 *
 * Pops a Windows toast notification the moment an agent turn really ends.
 *
 * Why this exists: a toast fired from a tool call appears *before* the
 * assistant's final text has finished streaming, so the user switches back
 * while the client still says "thinking". Listening for the durable
 * `turn/end` session event removes the guessing: by then the answer is
 * already committed to the session log and rendered by the client.
 *
 * Implementation notes
 * - Only `session/event` is subscribed, and only `turn/start`, `tool/result`
 *   and `turn/end` are inspected, so the plugin stays cheap: a turn costs a
 *   few comparisons, never a rescan of the session log.
 * - The toast itself is a detached child process (`notify.ps1` under Windows
 *   PowerShell 5.1), so nothing here can block or fail a turn.
 * - Subagent sessions are skipped: their turns are not user-facing.
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_POWERSHELL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const DEFAULT_SCRIPT = join(homedir(), '.dsh', 'bin', 'notify.ps1')
/** Shipped with the package, so a fresh install works without any setup. */
const BUNDLED_SCRIPT = fileURLToPath(new URL('./examples/notify.ps1', import.meta.url))

/**
 * Pick the notifier script: explicit config wins, then the machine-local
 * override, then the copy that travels with this package.
 */
export function resolveScriptPath (config = {}) {
  if (typeof config.scriptPath === 'string' && config.scriptPath !== '') return config.scriptPath
  if (existsSync(DEFAULT_SCRIPT)) return DEFAULT_SCRIPT
  return BUNDLED_SCRIPT
}

export const name = 'dsh-toast-notify'

export const inject = []

/** Spawn the notifier and forget about it. Never throws. */
function show (config, title, body, silent) {
  const exe = typeof config.powershellPath === 'string' && config.powershellPath !== ''
    ? config.powershellPath
    : DEFAULT_POWERSHELL
  const script = resolveScriptPath(config)
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Title', title]
  if (body !== '') args.push('-Body', body)
  if (silent) args.push('-Silent')
  try {
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', (error) => {
      console.error('[dsh-toast-notify] could not start the notifier:', error?.message ?? error)
    })
    child.unref()
  } catch (error) {
    console.error('[dsh-toast-notify] could not start the notifier:', error?.message ?? error)
  }
}

/**
 * @param {import('cordis').Context} ctx
 * @param {{ enabled?: boolean, scriptPath?: string, powershellPath?: string, minSeconds?: number, silent?: boolean }} [config]
 */
export function apply (ctx, config = {}) {
  const settings = config ?? {}
  if (process.platform !== 'win32') {
    console.error('[dsh-toast-notify] toasts use Windows.UI.Notifications; nothing to do on ' + process.platform)
    return
  }
  const minSeconds = Number.isFinite(settings.minSeconds) ? Number(settings.minSeconds) : 0
  const silent = settings.silent === true
  /** sessionId -> { startedAt: number, tools: number } */
  const turns = new Map()

  const listener = (session, event) => {
    try {
      if (settings.enabled === false) return
      const type = event?.type
      if (type !== 'turn/start' && type !== 'tool/result' && type !== 'turn/end') return

      const id = session?.id ?? 'session'
      const current = turns.get(id) ?? { startedAt: 0, tools: 0 }

      if (type === 'turn/start') {
        turns.set(id, { startedAt: Date.now(), tools: 0 })
        return
      }

      if (type === 'tool/result') {
        current.tools += 1
        turns.set(id, current)
        return
      }

      // turn/end: the answer is committed from here on.
      turns.set(id, { startedAt: 0, tools: 0 })
      if (session?.header?.origin === 'subagent') return

      const elapsed = current.startedAt > 0 ? Math.max(0, Math.round((Date.now() - current.startedAt) / 1000)) : 0
      if (minSeconds > 0 && elapsed < minSeconds) return

      const usedTools = current.tools > 0
      const title = usedTools ? '✅ 任务完成' : '💬 回复好了'
      const parts = []
      if (elapsed > 0) parts.push(`用时 ${elapsed} 秒`)
      if (usedTools) parts.push(`${current.tools} 次工具调用`)
      const body = parts.length > 0 ? parts.join(' · ') : '回答在上面'
      show(settings, title, body, silent)
    } catch (error) {
      // A throwing listener would break the turn; isolate and keep going.
      console.error('[dsh-toast-notify] turn handling failed (isolated):', error)
    }
  }

  ctx.effect(() => ctx.on('session/event', listener))
}
