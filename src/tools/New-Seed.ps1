<#
Makes atlas_seed - the pattern of every copy of the working database (spec B001, plan, "Databases").
Schemas atlas and draft are dumped from atlas_probe and restored into atlas_seed; probe schemas
are left out. atlas_seed is then marked as a template that accepts no connections: nobody works
in it, copies are made from it with New-Copy.ps1. The working database is only read.

Usage: powershell -File src\tools\New-Seed.ps1 [-Force]   (-Force replaces an existing atlas_seed)
#>
param([switch]$Force)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pg.ps1')

$seedExists = Test-Database atlas_seed
if ($seedExists) {
    if (-not $Force) { throw 'atlas_seed exists; pass -Force to replace it' }
    # Only a complete seed this script made may be replaced: a working database renamed to atlas_seed has no mark.
    if (-not (Test-Seed)) {
        throw ("atlas_seed is not a seed made by this script (no exact seed mark, or not a template without connections): " +
            "it is not dropped. Look at it by hand; a legacy seed is marked or dropped by the author.")
    }
}

# The seed is built under a staging name and takes its name only after a successful restore, so a failed restore never
# leaves a partial atlas_seed for New-Copy.ps1 to clone.
$staging = 'atlas_seed_new'
if (Test-Database $staging) {
    if (-not (Test-DatabaseMark $staging $SeedStagingMark)) {
        throw "$staging exists and is not a staging seed of this script: it is not dropped. Look at it by hand."
    }
    Invoke-Sql postgres "drop database $staging with (force)" | Out-Null
}

$dump = Join-Path $env:TEMP ('atlas_seed-{0}.dump' -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
$started = Get-Date
& (Join-Path $PgBin 'pg_dump.exe') -d $WorkingDb -w -Fc -Z 0 -n atlas -n draft -f $dump
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed, exit code $LASTEXITCODE" }
$dumped = Get-Date

Invoke-Sql postgres "create database $staging template template0 encoding 'UTF8' locale_provider icu icu_locale 'ru-RU' locale 'C'" | Out-Null
Invoke-Sql postgres "comment on database $staging is '$SeedStagingMark'" | Out-Null
& (Join-Path $PgBin 'pg_restore.exe') -d $staging -w -j 8 --no-owner $dump
if ($LASTEXITCODE -ne 0) { throw "pg_restore failed, exit code $LASTEXITCODE; $staging is left for a look, atlas_seed is untouched" }
Remove-Item $dump
# The restored tables must be all there before the seed is published.
$restored = @(Invoke-Sql $staging "select tablename from pg_tables where schemaname = 'atlas' order by 1")
$missing = @($AuthorTables | Where-Object { $restored -notcontains $_ })
if ($missing.Count -gt 0) { throw "the restore into $staging lacks tables of the author's layer: $($missing -join ', '); atlas_seed is untouched" }
Invoke-Sql postgres "comment on database $staging is '$SeedMark'" | Out-Null
Invoke-Sql postgres "alter database $staging with is_template true allow_connections false" | Out-Null
if ($seedExists) {
    Invoke-Sql postgres 'alter database atlas_seed with is_template false allow_connections true' | Out-Null
    Invoke-Sql postgres 'drop database atlas_seed with (force)' | Out-Null
}
Invoke-Sql postgres "alter database $staging rename to atlas_seed" | Out-Null

'atlas_seed made: dump {0:N0} s, restore {1:N0} s' -f ($dumped - $started).TotalSeconds, ((Get-Date) - $dumped).TotalSeconds
