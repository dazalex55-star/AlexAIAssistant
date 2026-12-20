param([switch]$Probe)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$condition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::TabItem)
$buttonCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
$matches=@()
foreach($p in (Get-Process msedge,chrome -ErrorAction SilentlyContinue | Where-Object MainWindowHandle)){
 try{
 $root=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
 foreach($tab in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,$condition)){
 if($tab.Current.Name -notmatch '(?i)(?:^YouTube$| - YouTube(?:$|,))'){continue}
 foreach($button in $tab.FindAll([System.Windows.Automation.TreeScope]::Descendants,$buttonCondition)){
 if($button.Current.Name -notmatch '^(Close|Close tab)$'){continue}
 $pattern=$null
 if($button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$pattern)){
 if($Probe){$matches+=1;break}
 if($tab.Current.Name -match '(?i)(?:^YouTube$| - YouTube(?:$|,))'){$pattern.Invoke(); @{ok=$true}|ConvertTo-Json -Compress;exit}
 }
 }
 }
 }catch{}
}
@{ok=$false;matches=$matches.Count}|ConvertTo-Json -Compress
