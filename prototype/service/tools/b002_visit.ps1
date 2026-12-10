# Spec B002, plan step 0, the firewall part of the author's visit (T21) with one administrator window.
# Always: the rule for TCP 5090 from the home subnet, profile Private (open_for_phone.ps1 -Port 5090).
# Only with the author's consent, each by its own switch:
#   -RemoveNodeRules  removes the inbound rules of C:\Program Files\nodejs\node.exe that the "Allow access" dialog made
#                     (any action, any profile); the sky dev server is then reached from this PC only.
#   -Narrow5084       recreates the rule for 5084 limited to the home subnet and profile Private (the old one has profile Any).
# Snapshots before and after: data\probe_cert\rules-visit-before.txt and rules-visit-after.txt.
#   powershell -ExecutionPolicy Bypass -File prototype\service\tools\b002_visit.ps1 [-RemoveNodeRules] [-Narrow5084]
param([switch]$RemoveNodeRules, [switch]$Narrow5084)

$tools = $PSScriptRoot
$out = Join-Path (Resolve-Path (Join-Path $tools '..\..\..')) 'data\probe_cert'
$open = Join-Path $tools 'open_for_phone.ps1'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    & $open -Port 5090 -Show -Out (Join-Path $out 'rules-visit-before.txt') | Out-Null
    $argList = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSCommandPath`"")
    if ($RemoveNodeRules) { $argList += "-RemoveNodeRules" }
    if ($Narrow5084) { $argList += "-Narrow5084" }
    Start-Process powershell -Verb RunAs -ArgumentList $argList
    return
}

& $open -Port 5090 -NoPause
if ($Narrow5084) { & $open -Port 5084 -NoPause }
if ($RemoveNodeRules) {
    $node = 'C:\Program Files\nodejs\node.exe'
    Get-NetFirewallRule -Direction Inbound -ErrorAction SilentlyContinue |
        Where-Object { ($_ | Get-NetFirewallApplicationFilter).Program -eq $node } |
        ForEach-Object { Write-Host "Removing: $($_.DisplayName) ($($_.Action), $($_.Profile))"; $_ | Remove-NetFirewallRule }
}
& $open -Port 5090 -Show -Out (Join-Path $out 'rules-visit-after.txt')
Read-Host "Press Enter to close"
