# Probe 014: let a phone in the home network open the explorer page (http://<this PC>:8090/).
#
# Changes two Windows settings, both need administrator rights (the script asks for them itself):
#   1. the network of the given adapter becomes "Private" instead of "Public";
#   2. a firewall rule allows incoming TCP 8090 from the local subnet only, on Private networks only.
# Nothing else is opened. Undo both with:  open_for_phone.ps1 -Undo
#
# Run:  powershell -ExecutionPolicy Bypass -File prototype\explorer\open_for_phone.ps1
param([switch]$Undo, [string]$Adapter = "Ethernet", [int]$Port = 8090)

$rule = "Atlas explorer $Port (home network)"
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    $argList = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSCommandPath`"", "-Adapter", "`"$Adapter`"", "-Port", $Port)
    if ($Undo) { $argList += "-Undo" }
    Start-Process powershell -Verb RunAs -ArgumentList $argList
    return
}

if ($Undo) {
    Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    Set-NetConnectionProfile -InterfaceAlias $Adapter -NetworkCategory Public
    Write-Host "Undone: the rule is removed, the network is Public again."
} else {
    Set-NetConnectionProfile -InterfaceAlias $Adapter -NetworkCategory Private
    if (-not (Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -DisplayName $rule -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port `
            -RemoteAddress LocalSubnet -Profile Private | Out-Null
    }
    $ip = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias $Adapter | Select-Object -First 1).IPAddress
    Write-Host "Done. On the phone, in the same Wi-Fi: http://${ip}:$Port/"
}
Get-NetConnectionProfile -InterfaceAlias $Adapter | Format-Table Name, InterfaceAlias, NetworkCategory -AutoSize
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Format-Table DisplayName, Enabled, Direction, Action, Profile -AutoSize
Read-Host "Press Enter to close"
