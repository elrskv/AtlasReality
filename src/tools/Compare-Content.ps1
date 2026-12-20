<#
Compares the content of schema atlas before and after a migration (spec B001 1.3, criterion 5; plan 1.3, section 8).
It only reads: every query runs with default_transaction_read_only = on, and the settings that change how a value
becomes text (timezone, datestyle) are fixed, so the same row gives the same fingerprint on both sides.
All measurements of a phase run in ONE connection, in one read-only REPEATABLE READ transaction, so they describe one
committed state of the database; only the structure (table, column and key names) is read beforehand, in separate calls.

  -Phase before  Refuses while any other connection is open to the database (that is what "the writing is stopped"
                 means; the connections are printed). Refuses a database that lacks a table of the author's layer or has
                 no knowledge (an empty baseline proves nothing). Then, for every table of schema atlas except
                 ef_migrations_history, writes the columns, the number of rows, the largest key and a fingerprint
                 md5(string_agg(md5(row(<columns>)::text), '' order by <key>)) to
                 data\backup\content-<database>-<time>.json.
  -Phase after   Takes the newest such file of the database (or -File), counts the same by the column list in the file,
                 and prints "was - now" per table. Also prints the migrations recorded since and, for the columns the
                 migrations added, the number of non-empty values in the rows that existed before: it must be 0.
                 A table or a migration recorded before and missing now is a difference.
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

# Rows, largest value of the first key column and the fingerprint of the columns, as one line rows|max|fingerprint.
# The largest key is meant for integer keys; for another type it is left empty.
function Get-MeasureSql([string]$Table, [string[]]$Columns, [string[]]$Key) {
    $cols = Quote-List $Columns
    $order = Quote-List $Key
    $max = "max(`"$($Key[0])`")::text"
    "select count(*) || '|' || coalesce($max, '') || '|' || " +
        "coalesce(md5(string_agg(md5(row($cols)::text), '' order by $order)), '') from atlas.$Table"
}

function ConvertTo-Measure([string]$Line) {
    $parts = $Line -split '\|'
    [pscustomobject]@{ Rows = [long]$parts[0]; MaxKey = $parts[1]; Fingerprint = $parts[2] }
}

# The migration ids recorded, as one comma-separated line (empty when there is no history table).
function Get-HistorySql {
    if ((Invoke-Sql $Database "select to_regclass('atlas.ef_migrations_history') is not null") -ne 't') { return "select ''" }
    "select coalesce(string_agg(migration_id, ',' order by migration_id), '') from atlas.ef_migrations_history"
}

# Runs the queries (one row of one line each) in one connection, one read-only REPEATABLE READ transaction: one snapshot.
# Returns the lines in the order of the queries.
function Invoke-Snapshot([string[]]$Queries) {
    $script = (@('begin transaction isolation level repeatable read read only;') +
        @($Queries | ForEach-Object { $_.TrimEnd(';') + ';' }) + 'commit;') -join "`n"
    $out = $script | & (Join-Path $PgBin 'psql.exe') -d $Database -w -At -q -v ON_ERROR_STOP=1 -f -
    if ($LASTEXITCODE -ne 0) { throw "psql failed on $Database (measuring)" }
    $lines = @($out)
    if ($lines.Count -ne $Queries.Count) { throw "measuring $Database gave $($lines.Count) lines for $($Queries.Count) queries" }
    $lines
}

function Write-Json($Object, [string]$Path) {
    [IO.File]::WriteAllText($Path, ($Object | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false)))
}

# An empty or incomplete baseline proves nothing: every table the migrations create would look new.
function Assert-Baseline([string[]]$TableNames, [long]$KnowledgeRows) {
    $missing = @($AuthorTables | Where-Object { $TableNames -notcontains $_ })
    if ($missing.Count -gt 0) { throw "the baseline lacks tables of the author's layer: $($missing -join ', ')" }
    if ($KnowledgeRows -eq 0) { throw 'the baseline has no knowledge: an empty baseline proves nothing' }
}

if ($Phase -eq 'before') {
    $others = Get-OtherConnections
    if ($others.Count -gt 0) {
        "Other connections to $Database are open; the writing is not stopped. Nothing was measured:"
        $others | ForEach-Object { "  $_" }
        exit 1
    }
    $names = @(Get-Tables)
    $meta = [ordered]@{}
    foreach ($t in $names) {
        $cols = Get-Columns $t
        $meta[$t] = [pscustomobject]@{ Columns = $cols; Key = (Get-KeyColumns $t $cols) }
    }
    $queries = @($names | ForEach-Object { Get-MeasureSql $_ $meta[$_].Columns $meta[$_].Key }) + (Get-HistorySql)
    $lines = Invoke-Snapshot $queries
    $tables = [ordered]@{}
    for ($i = 0; $i -lt $names.Count; $i++) {
        $t = $names[$i]
        $m = ConvertTo-Measure $lines[$i]
        $tables[$t] = [ordered]@{ columns = $meta[$t].Columns; key = $meta[$t].Key; rows = $m.Rows; maxKey = $m.MaxKey; fingerprint = $m.Fingerprint }
        '{0,-16} rows {1,9}  max key {2,9}  {3}' -f $t, $m.Rows, $m.MaxKey, $m.Fingerprint
    }
    $knowledgeRows = if ($tables.Contains('knowledge')) { [long]$tables['knowledge'].rows } else { 0 }
    Assert-Baseline $names $knowledgeRows
    $history = @($lines[$names.Count] -split ',' | Where-Object { $_ })
    if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir | Out-Null }
    $path = Join-Path $backupDir ('content-{0}-{1}.json' -f $Database, (Get-Date -Format 'yyyyMMdd-HHmmss'))
    Write-Json ([ordered]@{ database = $Database; taken = (Get-Date -Format 's'); migrations = $history; tables = $tables }) $path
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
$wasNames = @($was.tables.PSObject.Properties | ForEach-Object { $_.Name })
$wasKnowledge = if ($was.tables.PSObject.Properties['knowledge']) { [long]$was.tables.knowledge.rows } else { 0 }
Assert-Baseline $wasNames $wasKnowledge
$bad = $false
# A writer between the migration and this measuring would show up as a difference without its cause.
$others = Get-OtherConnections
if ($others.Count -gt 0) {
    $bad = $true
    "Other connections to $Database are open; the writing is not stopped, the comparison cannot be trusted:"
    $others | ForEach-Object { "  $_" }
}

# Structure first (separate calls), then every measurement in one snapshot.
$nowTables = @(Get-Tables)
$nowColumns = @{}
foreach ($t in $nowTables) { $nowColumns[$t] = Get-Columns $t }
$plan = @()   # @{ Kind; Name; Column; Sql }
foreach ($t in $was.tables.PSObject.Properties) {
    $name = $t.Name
    $b = $t.Value
    if ($nowTables -notcontains $name) { $bad = $true; "$name is MISSING now (it was in the baseline)"; continue }
    $gone = @(@($b.columns) | Where-Object { $nowColumns[$name] -notcontains $_ })
    if ($gone.Count -gt 0) { $bad = $true; "$name lost columns since the baseline: $($gone -join ', ')"; continue }
    $plan += @{ Kind = 'measure'; Name = $name; Sql = (Get-MeasureSql $name @($b.columns) @($b.key)) }
    # The columns the migrations added: in the rows that existed before they must be empty.
    foreach ($c in @($nowColumns[$name] | Where-Object { @($b.columns) -notcontains $_ })) {
        $key = @($b.key)[0]
        if ($b.maxKey -match '^\d+$') {
            $plan += @{ Kind = 'newcol'; Name = $name; Column = $c; Sql = "select count(`"$c`") from atlas.$name where `"$key`" <= $([long]$b.maxKey)" }
        } elseif ($b.rows -eq 0) {
            $plan += @{ Kind = 'newcol-empty'; Name = $name; Column = $c; Sql = $null }
        } else {
            # No integer key to tell old rows from new: with the row count unchanged every row is an old one.
            $plan += @{ Kind = 'newcol-all'; Name = $name; Column = $c; Sql = "select count(*) || '|' || count(`"$c`") from atlas.$name" }
        }
    }
}
$plan += @{ Kind = 'history'; Sql = (Get-HistorySql) }
$sqls = @($plan | Where-Object { $_.Sql } | ForEach-Object { $_.Sql })
$lines = Invoke-Snapshot $sqls
$at = 0
foreach ($p in $plan) { if ($p.Sql) { $p.Line = $lines[$at]; $at++ } }

$nowHistory = @()
foreach ($p in $plan) {
    switch ($p.Kind) {
        'measure' {
            $b = $was.tables.($p.Name)
            $m = ConvertTo-Measure $p.Line
            $same = ($m.Rows -eq $b.rows) -and ($m.MaxKey -eq $b.maxKey) -and ($m.Fingerprint -eq $b.fingerprint)
            if (-not $same) { $bad = $true }
            '{0,-16} rows {1} - {2}  max key {3} - {4}  fingerprint {5}' -f $p.Name, $b.rows, $m.Rows, $b.maxKey, $m.MaxKey, $(if ($same) { 'same' } else { 'DIFFERENT' })
        }
        'history' { $nowHistory = @($p.Line -split ',' | Where-Object { $_ }) }
    }
}
foreach ($t in $nowTables) {
    if (-not $was.tables.PSObject.Properties[$t]) { "$t is new since the measuring (not compared)" }
}

$recorded = @($was.migrations)
$added = @($nowHistory | Where-Object { $recorded -notcontains $_ })
$lost = @($recorded | Where-Object { $nowHistory -notcontains $_ })
"migrations recorded since: $(if ($added.Count) { $added -join ', ' } else { 'none' })"
if ($lost.Count -gt 0) { $bad = $true; "migrations recorded before and MISSING now: $($lost -join ', ')" }

foreach ($p in $plan) {
    $label = 'new column {0}.{1}' -f $p.Name, $p.Column
    switch ($p.Kind) {
        'newcol-empty' { "${label}: the table was empty before (ok)" }
        'newcol' {
            $filled = [long]$p.Line
            if ($filled -ne 0) { $bad = $true }
            '{0}: {1} non-empty values in the old rows {2}' -f $label, $filled, $(if ($filled -eq 0) { '(ok)' } else { 'DIFFERENT' })
        }
        'newcol-all' {
            $parts = $p.Line -split '\|'
            if ([long]$parts[0] -ne [long]$was.tables.($p.Name).rows) {
                $bad = $true
                "${label}: NOT CHECKED (key is not an integer and the row count changed)"
            } else {
                $filled = [long]$parts[1]
                if ($filled -ne 0) { $bad = $true }
                '{0}: {1} non-empty values in the old rows {2}' -f $label, $filled, $(if ($filled -eq 0) { '(ok)' } else { 'DIFFERENT' })
            }
        }
    }
}

if ($bad) { 'The content differs.'; exit 1 }
'No differences.'
exit 0
