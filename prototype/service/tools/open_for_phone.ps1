# Let a phone in the home network open the atlas (http://<this PC>:<port>/).
#
# Changes one Windows setting and needs administrator rights (the script asks for them itself):
#   a firewall rule allows incoming TCP <port> from the home subnet only, in the Private profile only.
# The home subnet is the IPv4 subnet of the network Windows counts as Private (not 0.0.0.0, not any
# "local subnet" of a public Wi-Fi). With no such network, or with more than one, nothing is opened.
# The rule is bound to that network's adapter. The network category (Public / Private) is not touched,
# nothing else is opened, and older rules for other ports are not removed: -Show lists them.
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
    # A home network is /16 to /30: wider would open far more than the home; narrower no phone can match.
    if ($bits -lt 16 -or $bits -gt 30) {
        Write-Host "Prefix /$bits on '$($private[0].Name)' is not a home subnet: nothing is opened."
        return $null
    }
    for ($i = 0; $i -lt 4; $i++) {
        $keep = [Math]::Max(0, [Math]::Min(8, $bits - 8 * $i))
        $bytes[$i] = $bytes[$i] -band ((0xFF -shl (8 - $keep)) -band 0xFF)
    }
    [pscustomobject]@{
        Subnet  = "$([Net.IPAddress]::new($bytes))/$bits"
        Address = $ip[0].IPAddress
        Network = $private[0].Name
        Alias   = $private[0].InterfaceAlias
    }
}

# Every enabled inbound allow rule that covers TCP $Port: by the port itself, a range or any port
# (a program rule usually allows any port).
function Show-OpenRules {
    $covers = {
        param($ports)
        foreach ($p in $ports) {
            if ($p -eq 'Any' -or $p -eq "$Port") { return $true }
            if ($p -match '^(\d+)-(\d+)$' -and $Port -ge [int]$Matches[1] -and $Port -le [int]$Matches[2]) { return $true }
        }
        $false
    }
    # Rule by rule: reading every port filter at once needs administrator rights.
    Get-NetFirewallRule -Direction Inbound -Action Allow -Enabled True -ErrorAction SilentlyContinue |
        ForEach-Object {
            $pf = $_ | Get-NetFirewallPortFilter
            if ($pf.Protocol -in 'TCP', 'Any' -and (& $covers $pf.LocalPort)) {
                [pscustomobject]@{
                    Name      = $_.DisplayName
                    Profile   = $_.Profile
                    LocalPort = $pf.LocalPort -join ','
                    Remote    = ($_ | Get-NetFirewallAddressFilter).RemoteAddress -join ','
                    Program   = ($_ | Get-NetFirewallApplicationFilter).Program
                }
            }
        } | Format-Table -AutoSize -Wrap
    Get-NetFirewallRule -DisplayName 'Atlas service * (home network)' -ErrorAction SilentlyContinue |
        Where-Object { $_.Profile -ne 'Private' } |
        ForEach-Object { Write-Warning "An older, wider rule is still there: $($_.DisplayName) (profile $($_.Profile))" }
}

if ($Show) {
    $net = Get-HomeSubnet
    if ($null -ne $net) {
        Write-Host "Would allow TCP $Port from $($net.Subnet) (network '$($net.Network)'), profile Private."
        Write-Host "On the phone, in the same Wi-Fi: http://$($net.Address):$Port/"
    }
    Show-OpenRules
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
            -RemoteAddress $net.Subnet -Profile Private -InterfaceAlias $net.Alias | Out-Null
        Write-Host "On the phone, in the same Wi-Fi: http://$($net.Address):$Port/"
    }
}
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue |
    Format-Table DisplayName, Enabled, Direction, Action, Profile -AutoSize
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Get-NetFirewallAddressFilter |
    Format-Table RemoteAddress -AutoSize
Read-Host "Press Enter to close"
