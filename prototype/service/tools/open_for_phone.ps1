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
# -Show also accepts -Program (executables whose own rules matter, file names or full paths) and -Out (a file for the snapshot).
param([switch]$Undo, [switch]$Show, [int]$Port = 5080,
    [switch]$NoPause,
    [string[]]$Program = @('Atlas.Api.exe', 'dotnet.exe', 'AtlasNameProbe.exe', 'node.exe'), [string]$Out)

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

# The snapshot of everything that decides whether TCP $Port is reachable from the home network (spec B002, clarification 14).
# Read from the active policy (what Windows enforces now, group policy included), without administrator rights:
#  - the state of each profile: firewall on, default inbound action;
#  - the category of each connected network;
#  - every enabled inbound rule, Allow or Block, that covers TCP $Port: by its port, a range or any port, for any program
#    or for one of -Program. A Block rule beats any Allow rule: the "Allow access" dialog of Windows creates Block rules for
#    the program in the profiles left unticked (found 10 December: two for node.exe in Private cut the phone off port 5084).
# A check from this PC proves nothing: traffic to its own address does not pass the firewall. Check from another device.
function Show-Snapshot {
    $covers = {
        param($ports)
        foreach ($p in $ports) {
            if ($p -eq 'Any' -or $p -eq "$Port") { return $true }
            if ($p -match '^(\d+)-(\d+)$' -and $Port -ge [int]$Matches[1] -and $Port -le [int]$Matches[2]) { return $true }
        }
        $false
    }
    $names = @($Program | ForEach-Object { [IO.Path]::GetFileName($_).ToLowerInvariant() })
    $mine = {
        param($prog)
        $prog -eq 'Any' -or $names -contains [IO.Path]::GetFileName([Environment]::ExpandEnvironmentVariables($prog)).ToLowerInvariant()
    }

    Write-Output "== Profiles (active policy)"
    Get-NetFirewallProfile -PolicyStore ActiveStore |
        Select-Object Name, Enabled, DefaultInboundAction, AllowLocalFirewallRules | Format-Table -AutoSize | Out-String -Width 200
    Write-Output "== Networks"
    Get-NetConnectionProfile | Select-Object Name, InterfaceAlias, NetworkCategory | Format-Table -AutoSize | Out-String -Width 200

    Write-Output "== Enabled inbound rules that cover TCP $Port (any program, or: $($names -join ', '))"
    # Rule by rule: reading every filter at once needs administrator rights.
    $rows = Get-NetFirewallRule -Direction Inbound -Enabled True -PolicyStore ActiveStore -ErrorAction SilentlyContinue |
        ForEach-Object {
            $pf = $_ | Get-NetFirewallPortFilter
            $app = $_ | Get-NetFirewallApplicationFilter
            $prog = $app.Program
            # A rule of a Store app (an owner or a package is set) applies to that app container only, not to the service.
            if (-not $_.Owner -and -not $app.Package -and $pf.Protocol -in 'TCP', 'Any' -and (& $covers $pf.LocalPort) -and (& $mine $prog)) {
                $user = ($_ | Get-NetFirewallSecurityFilter).LocalUser
                [pscustomobject]@{
                    Action    = $_.Action
                    Name      = $_.DisplayName
                    Profile   = $_.Profile
                    LocalPort = $pf.LocalPort -join ','
                    Remote    = ($_ | Get-NetFirewallAddressFilter).RemoteAddress -join ','
                    Interface = ($_ | Get-NetFirewallInterfaceFilter).InterfaceAlias -join ','
                    Program   = $prog
                    # A rule limited to one local account (like the sandbox of the Codex CLI) does not touch the service.
                    LocalUser = if ($user -eq 'Any') { 'Any' } else { 'limited' }
                }
            }
        }
    $rows | Sort-Object Action, Name | Format-Table -AutoSize -Wrap | Out-String -Width 250
    $blocks = @($rows | Where-Object { $_.Action -eq 'Block' -and $_.LocalUser -eq 'Any' })
    foreach ($b in $blocks) {
        Write-Warning "A Block rule beats every Allow rule: '$($b.Name)' (profile $($b.Profile), program $($b.Program))"
    }
    Get-NetFirewallRule -DisplayName 'Atlas service * (home network)' -ErrorAction SilentlyContinue |
        Where-Object { $_.Profile -ne 'Private' } |
        ForEach-Object { Write-Warning "An older, wider rule is still there: $($_.DisplayName) (profile $($_.Profile))" }

    # The condition for a start on the home address (plan of B002, step 0.0).
    $private = Get-NetFirewallProfile -PolicyStore ActiveStore -Name Private
    $ours = @($rows | Where-Object { $_.Name -eq $rule -and $_.Action -eq 'Allow' })
    $net = Get-HomeSubnet
    $ok = $null -ne $net -and $private.Enabled -eq 'True' -and $private.DefaultInboundAction -eq 'Block' -and
        $ours.Count -eq 1 -and $ours[0].Profile -eq 'Private' -and $ours[0].Remote -eq $net.Subnet -and
        $ours[0].Interface -eq $net.Alias -and $blocks.Count -eq 0
    Write-Output "== Home start allowed: $(if ($ok) { 'yes' } else { 'no' })"
    Write-Output "   (Private on, default inbound Block, one Private network, our rule for TCP $Port limited to its subnet and adapter,
    no Block rule for any program or for: $($names -join ', '))"
}

# The product (5090) answers the phone over https (spec B002); the probes and older ports over http.
$scheme = if ($Port -eq 5090) { 'https' } else { 'http' }

if ($Show) {
    $text = & {
        Write-Output "Snapshot $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), TCP $Port"
        $net = Get-HomeSubnet
        if ($null -ne $net) {
            Write-Output "Would allow TCP $Port from $($net.Subnet) (network '$($net.Network)'), profile Private."
            Write-Output "On the phone, in the same Wi-Fi: ${scheme}://$($net.Address):$Port/"
        }
        Show-Snapshot
    } 3>&1 | ForEach-Object { if ($_ -is [Management.Automation.WarningRecord]) { "WARNING: $($_.Message)" } else { $_ } }
    $text
    if ($Out) { $text | Set-Content -Path $Out -Encoding utf8 }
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
        Write-Host "On the phone, in the same Wi-Fi: ${scheme}://$($net.Address):$Port/"
    }
}
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue |
    Format-Table DisplayName, Enabled, Direction, Action, Profile -AutoSize
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Get-NetFirewallAddressFilter |
    Format-Table RemoteAddress -AutoSize
if (-not $NoPause) { Read-Host "Press Enter to close" }
