# Report only presence of a selected YouTube tab. Do not return tab titles or URLs.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$tabCondition = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::TabItem)
$deadline = [DateTime]::UtcNow.AddSeconds(5)
do {
    foreach ($browser in (Get-Process chrome,msedge -ErrorAction SilentlyContinue)) {
        if (!$browser.MainWindowHandle) { continue }
        if ($browser.MainWindowTitle -match '(?:^| - )YouTube(?:$| - | \u2013 )') {
            Write-Output 'selected'
            exit 0
        }
        try {
            $root = [System.Windows.Automation.AutomationElement]::FromHandle($browser.MainWindowHandle)
            foreach ($tab in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $tabCondition)) {
                if ($tab.Current.Name -notmatch '(?:^| - )YouTube(?:$|,)') { continue }
                $pattern = $null
                if ($tab.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern) -and $pattern.Current.IsSelected) {
                    Write-Output 'selected'
                    exit 0
                }
            }
        } catch { continue }
    }
    Start-Sleep -Milliseconds 400
} while ([DateTime]::UtcNow -lt $deadline)
Write-Output 'unconfirmed'
