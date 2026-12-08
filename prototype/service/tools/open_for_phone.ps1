# Probe 017: let a phone in the home network open the atlas (http://<this PC>:5080/).
#
# Changes one Windows setting and needs administrator rights (the script asks for them itself):
#   a firewall rule allows incoming TCP 5080 from the local subnet only.
# The network category (Public / Private) is not touched and nothing else is opened.
# Undo with:  open_for_phone.ps1 -Undo
#
# Run:  powershell -ExecutionPolicy Bypass -File prototype\service\tools\open_for_phone.ps1
param([switch]$Undo, [int]$Port = 5080)

$rule = "Atlas service $Port (home network)"
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    $argList = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSCommandPath`"", "-Port", $Port)
    if ($Undo) { $argList += "-Undo" }
    Start-Process powershell -Verb RunAs -ArgumentList $argList
    return
}

Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if ($Undo) {
    Write-Host "Undone: the rule is removed."
} else {
    New-NetFirewallRule -DisplayName $rule -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port `
        -RemoteAddress LocalSubnet -Profile Any | Out-Null
    Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like "192.168.*" -or $_.IPAddress -like "10.*" } |
        ForEach-Object { Write-Host "On the phone, in the same Wi-Fi: http://$($_.IPAddress):$Port/" }
}
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Format-Table DisplayName, Enabled, Direction, Action, Profile -AutoSize
Read-Host "Press Enter to close"
