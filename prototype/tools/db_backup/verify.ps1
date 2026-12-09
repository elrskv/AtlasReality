<#
Checks a backup of the author's layer by restoring it into a temporary database and comparing
row counts of every table in schema atlas with the live database. Only schema atlas is restored,
also from a full backup: restoring the draft would take half an hour, and it can be recreated.
The temporary database atlas_backup_check is dropped at the end; the live database is only read.

The view atlas.name_lookup reads draft.name, which an author-scope backup does not contain: an empty
draft.name of the same columns is made first, so the view is restored too. Any restore error fails
the check.

Usage: powershell -File prototype\tools\db_backup\verify.ps1 -Name atlas_probe-author-YYYYMMDD-HHMM.dump
#>
param([Parameter(Mandatory)][string]$Name, [int]$Port = 5433)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'pg.ps1') -Port $Port
$psql = Join-Path $PgBin 'psql.exe'

function Invoke-Psql([string]$Db, [string]$Sql) {
    $out = & $psql -d $Db -w -At -q -c $Sql
    if ($LASTEXITCODE -ne 0) { throw "psql failed: $Sql" }
    $out
}

Invoke-Psql postgres 'drop database if exists atlas_backup_check' | Out-Null
Invoke-Psql postgres 'create database atlas_backup_check' | Out-Null
try {
    Invoke-Psql atlas_backup_check 'create schema atlas' | Out-Null
    Invoke-Psql atlas_backup_check 'create schema draft' | Out-Null
    Invoke-Psql atlas_backup_check 'create table draft.name (knowledge_id integer not null, name text not null, norm text not null, is_main boolean not null, source smallint not null)' | Out-Null
    # Windows PowerShell 5.1 turns stderr of a native command into an error record; with Stop it would abort here
    $ErrorActionPreference = 'Continue'
    $output = & (Join-Path $PgBin 'pg_restore.exe') -d atlas_backup_check -w --no-owner -n atlas (Join-Path $BackupDir $Name) 2>&1 | ForEach-Object { "$_" }
    $restoreExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    $errors = @($output | Where-Object { $_ -match 'error:' })
    "restore exit code: $restoreExit, errors: $($errors.Count)"
    $output | ForEach-Object { $_.Substring(0, [Math]::Min(160, $_.Length)) }

    # The thirteen tables of the author's layer must all be in a backup; only atlas.ef_migrations_history may be
    # missing (a backup taken before the migrations of spec B001).
    $required = 'claim','description','draft_load','generation','knowledge','link','link_family','link_kind','name','question','reconciliation','route_step','visit'
    $optional = @('ef_migrations_history')
    $bad = $false
    $copyTables = @(Invoke-Psql atlas_backup_check "select tablename from pg_tables where schemaname = 'atlas' order by 1")
    foreach ($t in $required) { if ($copyTables -notcontains $t) { $bad = $true; "$t MISSING from the backup" } }
    foreach ($t in $copyTables) {
        $live = Invoke-Psql atlas_probe "select count(*) from atlas.$t"
        $copy = Invoke-Psql atlas_backup_check "select count(*) from atlas.$t"
        $mark = if ($live -eq $copy) { 'ok' } else { $bad = $true; 'DIFFERENT' }
        "$t live=$live copy=$copy $mark"
    }
    foreach ($t in Invoke-Psql atlas_probe "select tablename from pg_tables where schemaname = 'atlas' order by 1") {
        if ($copyTables -notcontains $t -and $required -notcontains $t) {
            if ($optional -contains $t) { "$t only in the live database (made after the backup)" }
            else { $bad = $true; "$t MISSING from the backup" }
        }
    }
}
finally {
    $ErrorActionPreference = 'Continue'
    & $psql -d postgres -w -At -q -c 'drop database if exists atlas_backup_check' | Out-Null
    $ErrorActionPreference = 'Stop'
}
if ($restoreExit -ne 0 -or $errors.Count -gt 0) { throw 'the restore failed' }
if ($bad) { throw 'the copy differs from the live database' }
"backup verified: all $($copyTables.Count) tables of schema atlas in it have the same number of rows as the live database"
