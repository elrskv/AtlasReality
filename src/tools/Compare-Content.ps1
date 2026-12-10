<#
Compares the content of schema atlas before and after a migration (spec B001 1.3, criterion 5; plan 1.3, section 8).
It only reads: every query runs with default_transaction_read_only = on, and the settings that change how a value
becomes text (timezone, datestyle) are fixed, so the same row gives the same fingerprint on both sides.

  -Phase before  Refuses while any other connection is open to the database (that is what "the writing is stopped"
                 means; the connections are printed). Then, for every table of schema atlas except
                 ef_migrations_history, writes the columns, the number of rows, the largest key and a fingerprint
                 md5(string_agg(md5(row(<columns>)::text), '' order by <key>)) to
                 data\backup\content-<database>-<time>.json.
  -Phase after   Takes the newest such file of the database (or -File), counts the same by the column list in the file,
                 and prints "was - now" per table. Also prints the migrations recorded since and, for the columns the
                 migrations added, the number of non-empty values in the rows that existed before: it must be 0.
                 Any difference exits with code 1.

Usage: powershell -File src\tools\Compare-Content.ps1 -Database atlas_rehearsal -Phase before
       powershell -File src\tools\Compare-Content.ps1 -Database atlas_rehearsal -Phase after [-File <json>]
#>
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-z][a-z0-9_]*$')][string]$Database,
    [Parameter(Mandatory)][ValidateSet('before', 'after')][string]$Phase,
    [string]$File)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pg.ps1')
# After Pg.ps1: its options stay, these are added. The session cannot write whatever the script does.
$env:PGOPTIONS = "$env:PGOPTIONS -c default_transaction_read_only=on -c timezone=UTC -c datestyle=ISO -c intervalstyle=postgres"

if (-not (Test-Database $Database)) { throw "no database $Database" }
$backupDir = Join-Path $repo 'data\backup'

function Get-OtherConnections {
    # Only client sessions: autovacuum and the like are not writers of the author's layer.
    @(Invoke-Sql postgres ("select pid || ' ' || coalesce(usename, '') || ' ' || coalesce(application_name, '') || ' ' || " +
        "coalesce(state, '') || ' ' || coalesce(client_addr::text, 'local') from pg_stat_activity " +
        "where datname = '$Database' and backend_type = 'client backend' and pid <> pg_backend_pid() order by pid"))
}

function Get-Tables {
    @(Invoke-Sql $Database "select tablename from pg_tables where schemaname = 'atlas' and tablename <> 'ef_migrations_history' order by 1")
}

function Get-Columns([string]$Table) {
    @(Invoke-Sql $Database ("select column_name from information_schema.columns where table_schema = 'atlas' " +
        "and table_name = '$Table' order by ordinal_position"))
}

# The primary key columns in key order; a table without one is ordered by all its columns.
function Get-KeyColumns([string]$Table, [string[]]$Columns) {
    $key = @(Invoke-Sql $Database ("select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid " +
        "and a.attnum = any(i.indkey) where i.indrelid = 'atlas.$Table'::regclass and i.indisprimary " +
        "order by array_position(i.indkey::int2[], a.attnum)"))
    if ($key.Count -gt 0) { $key } else { $Columns }
}

function Quote-List([string[]]$Names) { ($Names | ForEach-Object { '"' + $_ + '"' }) -join ', ' }

# Rows, largest value of the first key column and the fingerprint of the columns, over the rows with that column up to $UpTo
# (all rows when null). The largest key is meant for integer keys; for another type it is left empty.
function Measure-Table([string]$Table, [string[]]$Columns, [string[]]$Key, $UpTo) {
    $where = ''
    if ($null -ne $UpTo) { $where = ' where "' + $Key[0] + '" <= ' + [long]$UpTo }
    $cols = Quote-List $Columns
    $order = Quote-List $Key
    $max = "max(`"$($Key[0])`")::text"
    $sql = "select count(*) || '|' || coalesce($max, '') || '|' || " +
        "coalesce(md5(string_agg(md5(row($cols)::text), '' order by $order)), '') from atlas.$Table$where"
    $parts = (Invoke-Sql $Database $sql) -split '\|'
    [pscustomobject]@{ Rows = [long]$parts[0]; MaxKey = $parts[1]; Fingerprint = $parts[2] }
}

function Get-History {
    if ((Invoke-Sql $Database "select to_regclass('atlas.ef_migrations_history') is not null") -ne 't') { return @() }
    @(Invoke-Sql $Database 'select migration_id from atlas.ef_migrations_history order by migration_id')
}

function Write-Json($Object, [string]$Path) {
    [IO.File]::WriteAllText($Path, ($Object | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false)))
}

if ($Phase -eq 'before') {
    $others = Get-OtherConnections
    if ($others.Count -gt 0) {
        "Other connections to $Database are open; the writing is not stopped. Nothing was measured:"
        $others | ForEach-Object { "  $_" }
        exit 1
    }
    $tables = [ordered]@{}
    foreach ($t in Get-Tables) {
        $cols = Get-Columns $t
        $key = Get-KeyColumns $t $cols
        $m = Measure-Table $t $cols $key $null
        $tables[$t] = [ordered]@{ columns = $cols; key = $key; rows = $m.Rows; maxKey = $m.MaxKey; fingerprint = $m.Fingerprint }
        '{0,-16} rows {1,9}  max key {2,9}  {3}' -f $t, $m.Rows, $m.MaxKey, $m.Fingerprint
    }
    if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir | Out-Null }
    $path = Join-Path $backupDir ('content-{0}-{1}.json' -f $Database, (Get-Date -Format 'yyyyMMdd-HHmmss'))
    Write-Json ([ordered]@{ database = $Database; taken = (Get-Date -Format 's'); migrations = @(Get-History); tables = $tables }) $path
    "saved: $path"
    exit 0
}

# after
if (-not $File) {
    $latest = Get-ChildItem $backupDir -Filter "content-$Database-*.json" -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
    if (-not $latest) { throw "no content-$Database-*.json in ${backupDir}: run -Phase before first" }
    $File = $latest.FullName
}
$was = Get-Content -Raw -Encoding UTF8 $File | ConvertFrom-Json
if ($was.database -ne $Database) { throw "$File is of $($was.database), not of $Database" }
"before: $File"
$bad = $false
# A writer between the migration and this measuring would show up as a difference without its cause.
$others = Get-OtherConnections
if ($others.Count -gt 0) {
    $bad = $true
    "Other connections to $Database are open; the writing is not stopped, the comparison cannot be trusted:"
    $others | ForEach-Object { "  $_" }
}
foreach ($t in $was.tables.PSObject.Properties) {
    $name = $t.Name
    $b = $t.Value
    $m = Measure-Table $name @($b.columns) @($b.key) $null
    $same = ($m.Rows -eq $b.rows) -and ($m.MaxKey -eq $b.maxKey) -and ($m.Fingerprint -eq $b.fingerprint)
    if (-not $same) { $bad = $true }
    '{0,-16} rows {1} - {2}  max key {3} - {4}  fingerprint {5}' -f $name, $b.rows, $m.Rows, $b.maxKey, $m.MaxKey, $(if ($same) { 'same' } else { 'DIFFERENT' })
}
foreach ($t in Get-Tables) {
    if (-not $was.tables.PSObject.Properties[$t]) { "$t is new since the measuring (not compared)" }
}

$recorded = @($was.migrations)
$now = Get-History
$added = @($now | Where-Object { $recorded -notcontains $_ })
"migrations recorded since: $(if ($added.Count) { $added -join ', ' } else { 'none' })"

# The columns the migrations added: in the rows that existed before they must be empty.
foreach ($t in $was.tables.PSObject.Properties) {
    $name = $t.Name
    $b = $t.Value
    $new = @(Get-Columns $name | Where-Object { @($b.columns) -notcontains $_ })
    if ($new.Count -eq 0) { continue }
    $key = @($b.key)[0]
    foreach ($c in $new) {
        if ($b.maxKey -match '^\d+$') {
            $filter = " where `"$key`" <= $([long]$b.maxKey)"
        } elseif ($b.rows -eq 0) {
            'new column {0}.{1}: the table was empty before (ok)' -f $name, $c
            continue
        } else {
            # No integer key to tell old rows from new: with the row count unchanged every row is an old one.
            $rowsNow = [long](Invoke-Sql $Database "select count(*) from atlas.$name")
            if ($rowsNow -ne [long]$b.rows) {
                $bad = $true
                'new column {0}.{1}: NOT CHECKED (key is not an integer and the row count changed)' -f $name, $c
                continue
            }
            $filter = ''
        }
        $filled = [long](Invoke-Sql $Database "select count(`"$c`") from atlas.$name$filter")
        if ($filled -ne 0) { $bad = $true }
        'new column {0}.{1}: {2} non-empty values in the old rows {3}' -f $name, $c, $filled, $(if ($filled -eq 0) { '(ok)' } else { 'DIFFERENT' })
    }
}

if ($bad) { 'The content differs.'; exit 1 }
'No differences.'
exit 0
