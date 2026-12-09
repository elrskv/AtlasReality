<#
Shared by backup.ps1 and verify.ps1: finds the PostgreSQL service on this PC and sets the
connection for the PostgreSQL tools of this process. The database lives outside Docker,
as a Windows service (ADR 0007). The password is read from data\pg\postgres-password.txt
(outside git) and is never printed.
#>
param([int]$Port = 5433)

$service = Get-CimInstance Win32_Service | Where-Object Name -like 'postgresql*' | Select-Object -First 1
if (-not $service) { throw 'no PostgreSQL service on this PC (ADR 0007)' }
if ($service.PathName -notmatch '^"?(.+?)\\pg_ctl\.exe') { throw "cannot find bin of $($service.Name)" }
$script:PgBin = $Matches[1]

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$env:PGPASSWORD = (Get-Content (Join-Path $root 'data\pg\postgres-password.txt') -Raw).Trim()
$env:PGHOST = '127.0.0.1'
$env:PGPORT = "$Port"
$env:PGUSER = 'postgres'
# English messages from the tools and the server: scripts look for the word "error"
$env:LC_MESSAGES = 'C'
$env:PGOPTIONS = '-c lc_messages=C -c client_min_messages=warning'
$script:BackupDir = Join-Path $root 'data\backup'
