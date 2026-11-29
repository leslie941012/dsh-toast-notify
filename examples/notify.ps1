#Requires -Version 5.1
<#
.SYNOPSIS
    Minimal Windows toast notification helper for dsh-toast-notify.

.DESCRIPTION
    Pops a toast through Windows.UI.Notifications (PowerShell 5.1 only: pwsh 7
    ships without the WinRT projection and fails with
    "Cannot find type [Windows.UI.Notifications.ToastNotificationManager]").

    The plugin only ever passes -Title, -Body and -Silent, so everything else
    here is optional. Copy this file to %USERPROFILE%\.dsh\bin\notify.ps1
    (the plugin's default scriptPath) or point scriptPath at wherever it lives.

    Encoding note: this file is intentionally ASCII-only. Windows PowerShell
    5.1 reads BOM-less scripts using the ANSI code page, so non-ASCII literals
    would arrive mojibake. Non-ASCII text is fine in -Title / -Body, because
    those arrive as properly decoded command-line arguments.

.PARAMETER Title
    First (bold) line of the toast.

.PARAMETER Body
    Second line. May be empty.

.PARAMETER Duration
    short (~5s) or long (~25s). Windows accepts no arbitrary duration; the
    registry value HKCU\Control Panel\Accessibility\MessageDuration governs
    accessibility timing, not this.

.PARAMETER Silent
    Suppress the notification sound.

.PARAMETER Tag
    Toast tag. The same tag replaces an existing toast instead of stacking a
    second one, which keeps a stuck notifier from flooding the action center.

.PARAMETER Aumid
    AppUserModelID used for the toast. The default is the one the Windows
    PowerShell shortcut registers, which is always present. An AUMID belonging
    to an installed app gives that app's name and icon (e.g. the DSH desktop
    client's com.deepseek.dsh).

.EXAMPLE
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File notify.ps1 -Title 'Task finished' -Body '12 tools · 48s'

.OUTPUTS
    Exit code 0 when the toast was shown, 1 on any failure.
#>
[CmdletBinding()]
param(
    [string]$Title = 'DSH',
    [string]$Body = '',
    [ValidateSet('short', 'long')][string]$Duration = 'short',
    [switch]$Silent,
    [string]$Tag = 'dsh',
    [string]$Aumid = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
)

$ErrorActionPreference = 'Stop'
$groupId = 'dsh-toast-notify'

function ConvertTo-XmlText([string]$text) {
    if ($null -eq $text) { return '' }
    return [System.Security.SecurityElement]::Escape($text)
}

try {
    [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    [void][Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
    [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]

    $audio = if ($Silent) { '<audio silent="true"/>' } else { '' }
    $bodyXml = if ($Body -ne '') { '<text>' + (ConvertTo-XmlText $Body) + '</text>' } else { '' }

    $xml = @"
<toast duration="$Duration">
  <visual>
    <binding template="ToastGeneric">
      <text>$(ConvertTo-XmlText $Title)</text>
      $bodyXml
    </binding>
  </visual>
  $audio
</toast>
"@

    $document = New-Object Windows.Data.Xml.Dom.XmlDocument
    $document.LoadXml($xml)

    $toast = New-Object Windows.UI.Notifications.ToastNotification $document
    $toast.Tag = $Tag.Substring(0, [Math]::Min(16, $Tag.Length))
    $toast.Group = $groupId

    $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($Aumid)
    $notifier.Show($toast)
    exit 0
} catch {
    Write-Error ('toast failed: ' + $_.Exception.Message)
    exit 1
}
