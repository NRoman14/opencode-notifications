$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
try {
    $payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $appId = 'Personal.OpenCode.Avisos'
    $registryPath = 'HKCU:\Software\Classes\AppUserModelId\' + $appId
    # Registration is per user. No administrator rights, shortcut or external service.
    if (-not (Test-Path -LiteralPath $registryPath)) {
        New-Item -Path $registryPath -Force | Out-Null
    }
    New-ItemProperty -LiteralPath $registryPath -Name 'DisplayName' -Value 'OpenCode - Avisos' -PropertyType String -Force | Out-Null
    New-ItemProperty -LiteralPath $registryPath -Name 'ShowInSettings' -Value 1 -PropertyType DWord -Force | Out-Null
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
    $xml = [Windows.Data.Xml.Dom.XmlDocument]::new()
    $xml.LoadXml('<toast duration="short"><visual><binding template="ToastGeneric"><text/><text/></binding></visual><audio/></toast>')
    $texts = $xml.GetElementsByTagName('text')
    $texts.Item(0).InnerText = [string]$payload.title
    $texts.Item(1).InnerText = [string]$payload.message
    $audio = $xml.GetElementsByTagName('audio').Item(0)
    if ($payload.sound -eq $true) {
        $audio.SetAttribute('src', 'ms-winsoundevent:Notification.Default')
    } else {
        $audio.SetAttribute('silent', 'true')
    }
    $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId)
    if ($null -ne $notifier.Setting -and [string]$notifier.Setting -ne 'Enabled') {
        @{ notification = $false; sound = $false; reason = [string]$notifier.Setting } | ConvertTo-Json -Compress
        exit 0
    }
    $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
    $toast.ExpirationTime = [DateTimeOffset]::Now.AddMinutes(2)
    $notifier.Show($toast)
    # Accepted by Windows; display and audio remain subject to OS settings.
    @{ notification = $true; sound = [bool]$payload.sound } | ConvertTo-Json -Compress
} catch {
    # Never print payloads or exception text to OpenCode's logs.
    [Console]::Error.WriteLine('windows_notification_failed')
    exit 1
}
