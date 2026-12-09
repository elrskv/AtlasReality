<#
Checks a backup of the author's layer by restoring it into a temporary database and comparing
row counts of every table in schema atlas with the live database. Only schema atlas is restored,
also from a full backup: restoring the draft would take half an hour, and it can be recreated.
The temporary database atlas_backup_check is dropped at the end; the live database is only read.

Two errors are expected during the restore: the view atlas.name_lookup and its comment need the
draft, which an author-scope backup does not contain.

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
Invoke-Psql atlas_backup_check 'create schema atlas' | Out-Null
# Windows PowerShell 5.1 turns stderr of a native command into an error record; with Stop it would abort here
$ErrorActionPreference = 'Continue'
$errors = & (Join-Path $PgBin 'pg_restore.exe') -d atlas_backup_check -w --no-owner -n atlas (Join-Path $BackupDir $Name) 2>&1 |
    ForEach-Object { "$_" } | Where-Object { $_ -match 'error:' }
$ErrorActionPreference = 'Stop'
"restore errors: $(@($errors).Count)"
$errors | ForEach-Object { $_.Substring(0, [Math]::Min(160, $_.Length)) }

$bad = $false
foreach ($t in Invoke-Psql atlas_probe "select tablename from pg_tables where schemaname = 'atlas' order by 1") {
    $live = Invoke-Psql atlas_probe "select count(*) from atlas.$t"
    $copy = Invoke-Psql atlas_backup_check "select count(*) from atlas.$t"
    $mark = if ($live -eq $copy) { 'ok' } else { $bad = $true; 'DIFFERENT' }
    "$t live=$live copy=$copy $mark"
}
Invoke-Psql postgres 'drop database atlas_backup_check' | Out-Null
if ($bad) { throw 'the copy differs from the live database' }
'backup verified: every table of schema atlas has the same number of rows'
