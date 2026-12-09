# Let a phone in the home network open the atlas (http://<this PC>:<port>/).
#
# Changes one Windows setting and needs administrator rights (the script asks for them itself):
#   a firewall rule allows incoming TCP <port> from the home subnet only, in the Private profile only.
# The home subnet is the IPv4 subnet of the network Windows counts as Private (not 0.0.0.0, not any
# "local subnet" of a public Wi-Fi). With no such network, or with more than one, nothing is opened.
# The network category (Public / Private) is not touched and nothing else is opened.
#
# See what would be done, without administrator rights and without changing anything:
#   powershell -ExecutionPolicy Bypass -File prototype\service\tools\open_for_phone.ps1 -Port 5090 -Show
# Open:   ... open_for_phone.ps1 -Port 5090
# Undo:   ... open_for_phone.ps1 -Port 5090 -Undo
param([switch]$Undo, [switch]$Show, [int]$Port = 5080)

$rule = "Atlas service $Port (home network)"

# The IPv4 subnet of the one Private network, as "address/prefix"; $null with a reason when there is none.
function Get-HomeSubnet {
    $private = @(Get-NetConnectionProfile | Where-Object { $_.NetworkCategory -eq 'Private' })
    if ($private.Count -ne 1) {
        Write-Host "Expected one Private network, found $($private.Count): nothing is opened."
        return $null
    }
    $ip = @(Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $private[0].InterfaceIndex |
        Where-Object { $_.PrefixOrigin -ne 'WellKnown' })
    if ($ip.Count -ne 1) {
        Write-Host "Expected one IPv4 address on '$($private[0].Name)', found $($ip.Count): nothing is opened."
        return $null
    }
    $bytes = ([Net.IPAddress]$ip[0].IPAddress).GetAddressBytes()
    $bits = $ip[0].PrefixLength
    for ($i = 0; $i -lt 4; $i++) {
        $keep = [Math]::Max(0, [Math]::Min(8, $bits - 8 * $i))
        $bytes[$i] = $bytes[$i] -band ((0xFF -shl (8 - $keep)) -band 0xFF)
    }
    [pscustomobject]@{
        Subnet  = "$([Net.IPAddress]::new($bytes))/$bits"
        Address = $ip[0].IPAddress
        Network = $private[0].Name
    }
}

if ($Show) {
    $net = Get-HomeSubnet
    if ($null -ne $net) {
        Write-Host "Would allow TCP $Port from $($net.Subnet) (network '$($net.Network)'), profile Private."
        Write-Host "On the phone, in the same Wi-Fi: http://$($net.Address):$Port/"
    }
    Get-NetFirewallRule -Direction Inbound -Action Allow -Enabled True -ErrorAction SilentlyContinue |
        Where-Object { ($_ | Get-NetFirewallPortFilter).LocalPort -contains "$Port" } |
        Format-Table DisplayName, Profile -AutoSize
    return
}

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
    $net = Get-HomeSubnet
    if ($null -ne $net) {
        New-NetFirewallRule -DisplayName $rule -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port `
            -RemoteAddress $net.Subnet -Profile Private | Out-Null
        Write-Host "On the phone, in the same Wi-Fi: http://$($net.Address):$Port/"
    }
}
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue |
    Format-Table DisplayName, Enabled, Direction, Action, Profile -AutoSize
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Get-NetFirewallAddressFilter |
    Format-Table RemoteAddress -AutoSize
Read-Host "Press Enter to close"
