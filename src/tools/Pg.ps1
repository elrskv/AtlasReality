<#
Connection for the PostgreSQL tools of this process: the Windows service on this PC (ADR 0007).
The password is read from data\pg\postgres-password.txt (outside git) and is never printed.
Dot-source it: . (Join-Path $PSScriptRoot 'Pg.ps1')
#>
$service = Get-CimInstance Win32_Service | Where-Object Name -like 'postgresql*' | Select-Object -First 1
if (-not $service) { throw 'no PostgreSQL service on this PC (ADR 0007)' }
if ($service.PathName -notmatch '^"?(.+?)\\pg_ctl\.exe') { throw "cannot find the binaries of $($service.Name)" }
$script:PgBin = $Matches[1]

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$env:PGPASSWORD = (Get-Content (Join-Path $repo 'data\pg\postgres-password.txt') -Raw).Trim()
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '5433'
$env:PGUSER = 'postgres'
$env:LC_MESSAGES = 'C'
$env:PGOPTIONS = '-c lc_messages=C -c client_min_messages=warning'

# The working database. Tools refuse to create, drop or overwrite it.
$script:WorkingDb = 'atlas_probe'

function Invoke-Sql([string]$Db, [string]$Sql) {
    $out = & (Join-Path $PgBin 'psql.exe') -d $Db -w -At -q -v ON_ERROR_STOP=1 -c $Sql
    if ($LASTEXITCODE -ne 0) { throw "psql failed on $Db" }
    $out
}

function Test-Database([string]$Name) {
    (Invoke-Sql postgres "select count(*) from pg_database where datname = '$Name'") -eq '1'
}

# Row count of every table of schema atlas, as name=count lines, sorted by name.
function Get-AtlasRows([string]$Db) {
    $tables = Invoke-Sql $Db "select tablename from pg_tables where schemaname = 'atlas' order by 1"
    foreach ($t in $tables) { '{0}={1}' -f $t, (Invoke-Sql $Db "select count(*) from atlas.$t") }
}
