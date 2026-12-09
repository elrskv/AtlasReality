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

if (Test-Database atlas_seed) {
    if (-not $Force) { throw 'atlas_seed exists; pass -Force to replace it' }
    Invoke-Sql postgres 'alter database atlas_seed with is_template false allow_connections true' | Out-Null
    Invoke-Sql postgres 'drop database atlas_seed' | Out-Null
}

$dump = Join-Path $env:TEMP ('atlas_seed-{0}.dump' -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
$started = Get-Date
& (Join-Path $PgBin 'pg_dump.exe') -d $WorkingDb -w -Fc -Z 0 -n atlas -n draft -f $dump
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed, exit code $LASTEXITCODE" }
$dumped = Get-Date

Invoke-Sql postgres "create database atlas_seed template template0 encoding 'UTF8' locale_provider icu icu_locale 'ru-RU' locale 'C'" | Out-Null
& (Join-Path $PgBin 'pg_restore.exe') -d atlas_seed -w -j 8 --no-owner $dump
if ($LASTEXITCODE -ne 0) { throw "pg_restore failed, exit code $LASTEXITCODE" }
Remove-Item $dump
Invoke-Sql postgres 'alter database atlas_seed with is_template true allow_connections false' | Out-Null

'atlas_seed made: dump {0:N0} s, restore {1:N0} s' -f ($dumped - $started).TotalSeconds, ((Get-Date) - $dumped).TotalSeconds
