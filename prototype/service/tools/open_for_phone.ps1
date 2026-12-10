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

# The IPv4 subnet of the one Private network. Always returns an object: Subnet ("address/prefix") is $null with Reason
# set when there is none (the caller prints the reason: Write-Host does not reach a captured snapshot).
function Get-HomeSubnet {
    $none = { param($why) [pscustomobject]@{ Subnet = $null; Address = $null; Network = $null; Alias = $null; Reason = $why } }
    $private = @(Get-NetConnectionProfile | Where-Object { $_.NetworkCategory -eq 'Private' })
    if ($private.Count -ne 1) {
        return & $none "Expected one Private network, found $($private.Count): nothing is opened."
    }
    $ip = @(Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $private[0].InterfaceIndex |
        Where-Object { $_.PrefixOrigin -ne 'WellKnown' })
    if ($ip.Count -ne 1) {
        return & $none "Expected one IPv4 address on '$($private[0].Name)', found $($ip.Count): nothing is opened."
    }
    $bytes = ([Net.IPAddress]$ip[0].IPAddress).GetAddressBytes()
    $bits = $ip[0].PrefixLength
    # A home network is /16 to /30: wider would open far more than the home; narrower no phone can match.
    if ($bits -lt 16 -or $bits -gt 30) {
        return & $none "Prefix /$bits on '$($private[0].Name)' is not a home subnet: nothing is opened."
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
        Reason  = $null
    }
}

function ConvertTo-UInt32([Net.IPAddress]$ip) {
    $b = $ip.GetAddressBytes()
    [long]$b[0] * 16777216 + [long]$b[1] * 65536 + [long]$b[2] * 256 + [long]$b[3]
}

# "a.b.c.d/n", "a.b.c.d/m.m.m.m" or "a.b.c.d" as "network/prefixLength"; $null for anything else (keywords, IPv6, ranges).
function ConvertTo-CidrKey([string]$text) {
    if ($text -notmatch '^(\d{1,3}(?:\.\d{1,3}){3})(?:/(\d+(?:\.\d+){3}|\d+))?$') { return $null }
    $addr = $null
    if (-not [Net.IPAddress]::TryParse($Matches[1], [ref]$addr)) { return $null }
    $m = $Matches[2]
    if (-not $m) { $bits = 32 }
    elseif ($m -match '\.') {
        $mask = $null
        if (-not [Net.IPAddress]::TryParse($m, [ref]$mask)) { return $null }
        $u = ConvertTo-UInt32 $mask
        $bits = 0
        while ($bits -lt 32 -and ([Math]::Floor($u / [Math]::Pow(2, 31 - $bits)) % 2) -eq 1) { $bits++ }
    }
    else { $bits = [int]$m }
    if ($bits -gt 32) { return $null }
    $size = [long][Math]::Pow(2, 32 - $bits)
    $net = [Math]::Floor((ConvertTo-UInt32 $addr) / $size) * $size
    $o = @(0..3 | ForEach-Object { [byte]([Math]::Floor($net / [Math]::Pow(256, 3 - $_)) % 256) })
    "$([Net.IPAddress]::new($o))/$bits"
}

# Does a rule's remote address list include the PC (Any, LocalSubnet, or a range or prefix with the PC's address)?
function Test-RemoteTouches($remotes, $net) {
    if (-not $net.Subnet) { return $true }
    $pc = ConvertTo-UInt32 ([Net.IPAddress]$net.Address)
    foreach ($r in $remotes) {
        if ($r -eq 'Any' -or $r -eq 'LocalSubnet') { return $true }
        $lo = $null; $hi = $null
        if ($r -match '^(\d+\.\d+\.\d+\.\d+)-(\d+\.\d+\.\d+\.\d+)$' -and [Net.IPAddress]::TryParse($Matches[1], [ref]$lo) -and
            [Net.IPAddress]::TryParse($Matches[2], [ref]$hi)) {
            if ($pc -ge (ConvertTo-UInt32 $lo) -and $pc -le (ConvertTo-UInt32 $hi)) { return $true }
            continue
        }
        $key = ConvertTo-CidrKey $r
        if ($key -and $key -eq (ConvertTo-CidrKey "$($net.Address)/$($key.Split('/')[1])")) { return $true }
    }
    $false
}

# A LocalUser filter is an SDDL like O:LSD:(A;;CC;;;S-1-5-21-...). It is non-blocking for us only when every ACE is an
# Allow ACE of a SID that is neither ours nor one of our groups; a Deny ACE, our SID, or anything unparseable applies to us.
function Test-LocalUserApplies([string]$sddl) {
    if (-not $sddl -or $sddl -eq 'Any') { return $true }
    $aces = [regex]::Matches($sddl, '\(([^)]*)\)')
    if ($aces.Count -eq 0) { return $true }
    $me = [Security.Principal.WindowsIdentity]::GetCurrent()
    $mine = @($me.User.Value) + @($me.Groups | ForEach-Object { $_.Value })
    foreach ($ace in $aces) {
        $f = $ace.Groups[1].Value.Split(';')
        if ($f.Count -lt 6 -or $f[0] -ne 'A') { return $true }
        try { $sid = ([Security.Principal.SecurityIdentifier]$f[5]).Value } catch { return $true }
        if ($mine -contains $sid) { return $true }
    }
    $false
}

# The snapshot of everything that decides whether TCP $Port is reachable from the home network (spec B002, clarification 14).
# Read from the active policy (what Windows enforces now, group policy included), without administrator rights:
#  - the state of each profile: firewall on, default inbound action, whether inbound and local rules count;
#  - the category of each connected network;
#  - every enabled inbound rule, Allow or Block, that covers TCP $Port: by its port, a range or any port, for any program
#    or for one of -Program. A Block rule beats any Allow rule: the "Allow access" dialog of Windows creates Block rules for
#    the program in the profiles left unticked (found 10 December: two for node.exe in Private cut the phone off port 5084).
# A check from this PC proves nothing: traffic to its own address does not pass the firewall. Check from another device.
function Show-Snapshot($net) {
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
        Select-Object Name, Enabled, DefaultInboundAction, AllowInboundRules, AllowLocalFirewallRules |
        Format-Table -AutoSize | Out-String -Width 200
    Write-Output "== Networks"
    Get-NetConnectionProfile | Select-Object Name, InterfaceAlias, NetworkCategory | Format-Table -AutoSize | Out-String -Width 200

    Write-Output "== Enabled inbound rules that cover TCP $Port (any program, or: $($names -join ', '))"
    # Rule by rule: reading every filter at once needs administrator rights.
    $script:hiddenBlocks = 0
    $rows = Get-NetFirewallRule -Direction Inbound -Enabled True -PolicyStore ActiveStore -ErrorAction SilentlyContinue |
        ForEach-Object {
            $pf = $_ | Get-NetFirewallPortFilter
            $app = $_ | Get-NetFirewallApplicationFilter
            $prog = $app.Program
            if ($pf.Protocol -in 'TCP', 'Any' -and (& $covers $pf.LocalPort) -and (& $mine $prog)) {
                # A rule of a Store app (an owner or a package is set) applies to that app container only, not to the service.
                if ($_.Owner -or $app.Package) {
                    if ($_.Action -eq 'Block') { $script:hiddenBlocks++ }
                    return
                }
                $sddl = ($_ | Get-NetFirewallSecurityFilter).LocalUser
                $applies = Test-LocalUserApplies $sddl
                $remote = @(($_ | Get-NetFirewallAddressFilter).RemoteAddress)
                $touchesPrivate = "$($_.Profile)" -match 'Private|Any'
                [pscustomobject]@{
                    Action    = $_.Action
                    Name      = $_.DisplayName
                    Profile   = $_.Profile
                    LocalPort = $pf.LocalPort -join ','
                    Remote    = $remote -join ','
                    Interface = ($_ | Get-NetFirewallInterfaceFilter).InterfaceAlias -join ','
                    IfType    = ($_ | Get-NetFirewallInterfaceTypeFilter).InterfaceType -join ','
                    Status    = $_.PrimaryStatus
                    Program   = $prog
                    # A rule limited to one other local account (like the sandbox of the Codex CLI) does not touch the service.
                    LocalUser = if ($sddl -eq 'Any') { 'Any' } elseif ($applies) { 'limited (applies to us)' } else { 'limited (other account)' }
                    Applies   = $applies
                    Touches   = $touchesPrivate -and (Test-RemoteTouches $remote $net)
                }
            }
        }
    $rows | Sort-Object Action, Name | Select-Object Action, Name, Profile, LocalPort, Remote, Interface, IfType, Status, Program, LocalUser |
        Format-Table -AutoSize -Wrap | Out-String -Width 300
    Write-Output "Block rules hidden by the Owner/Package filter (Store apps): $script:hiddenBlocks"

    $blockRows = @($rows | Where-Object { $_.Action -eq 'Block' -and $_.Applies })
    $blocks = @($blockRows | Where-Object { $_.Touches })
    foreach ($b in $blocks) {
        Write-Warning "A Block rule beats every Allow rule: '$($b.Name)' (profile $($b.Profile), remote $($b.Remote), program $($b.Program))"
    }
    foreach ($b in @($blockRows | Where-Object { -not $_.Touches })) {
        Write-Output "   Block rule '$($b.Name)' does not touch Private/home subnet (profile $($b.Profile), remote $($b.Remote))"
    }
    Get-NetFirewallRule -DisplayName 'Atlas service * (home network)' -ErrorAction SilentlyContinue |
        Where-Object { $_.Profile -ne 'Private' } |
        ForEach-Object { Write-Warning "An older, wider rule is still there: $($_.DisplayName) (profile $($_.Profile))" }

    # Our rule must be the only Allow rule for this port that applies to our account.
    $ours = @($rows | Where-Object { $_.Name -eq $rule -and $_.Action -eq 'Allow' })
    $others = @($rows | Where-Object { $_.Action -eq 'Allow' -and $_.Name -ne $rule -and $_.Applies })
    foreach ($o in $others) {
        Write-Warning "Allow rule wider than the home rule: '$($o.Name)' (profile $($o.Profile), remote $($o.Remote), program $($o.Program))"
    }

    # Every inbound rule of the named programs, on any port and in any state: a new rule made by the "Allow access" dialog
    # shows here even when it does not cover TCP $Port, so snapshots before and after a first start compare completely.
    Write-Output "== All inbound rules of: $($names -join ', ') (any port, enabled or not)"
    Get-NetFirewallRule -Direction Inbound -PolicyStore ActiveStore -ErrorAction SilentlyContinue |
        ForEach-Object {
            $prog = ($_ | Get-NetFirewallApplicationFilter).Program
            if ($prog -ne 'Any' -and (& $mine $prog)) {
                $pf = $_ | Get-NetFirewallPortFilter
                [pscustomobject]@{ Action = $_.Action; Enabled = $_.Enabled; Name = $_.DisplayName; Profile = $_.Profile
                    Protocol = $pf.Protocol; LocalPort = $pf.LocalPort -join ','; Program = $prog }
            }
        } | Sort-Object Program, Action, Name | Format-Table -AutoSize -Wrap | Out-String -Width 250

    # The condition for a start on the home address (plan of B002, step 0.0).
    $private = Get-NetFirewallProfile -PolicyStore ActiveStore -Name Private
    $ok = $null -ne $net.Subnet -and "$($private.Enabled)" -eq 'True' -and "$($private.DefaultInboundAction)" -eq 'Block' -and
        "$($private.AllowInboundRules)" -ne 'False' -and "$($private.AllowLocalFirewallRules)" -ne 'False' -and
        $ours.Count -eq 1 -and $ours[0].Status -eq 'OK' -and "$($ours[0].Profile)" -eq 'Private' -and
        (ConvertTo-CidrKey $ours[0].Remote) -eq (ConvertTo-CidrKey $net.Subnet) -and
        $ours[0].Interface -eq $net.Alias -and $blocks.Count -eq 0 -and $others.Count -eq 0
    Write-Output "== Home start allowed: $(if ($ok) { 'yes' } else { 'no' })"
    Write-Output ("   (Private on, default inbound Block, inbound and local rules not switched off, one Private network, our rule for TCP $Port " +
        "OK, limited to its subnet and adapter and the only Allow rule for it, no Block rule that touches Private and the home subnet " +
        "for any program or for: $($names -join ', '))")
    Write-Output ("   This covers Windows Firewall only: router isolation of clients, a VPN on the phone and third-party filters are not " +
        "visible here; page (a) of the probe is the real test.")
}

# The product (5090) answers the phone over https (spec B002); the probes and older ports over http.
$scheme = if ($Port -eq 5090) { 'https' } else { 'http' }

if ($Show) {
    $text = & {
        Write-Output "Snapshot $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), TCP $Port"
        $net = Get-HomeSubnet
        if ($null -eq $net.Subnet) { Write-Output $net.Reason }
        else {
            Write-Output "Would allow TCP $Port from $($net.Subnet) (network '$($net.Network)'), profile Private."
            Write-Output "On the phone, in the same Wi-Fi: ${scheme}://$($net.Address):$Port/"
        }
        Show-Snapshot $net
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
    if ($null -eq $net.Subnet) { Write-Host $net.Reason }
    else {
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
