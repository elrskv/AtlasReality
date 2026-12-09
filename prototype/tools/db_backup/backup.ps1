<#
Backs up the atlas_probe database into data\backup. The database is a PostgreSQL service
on this PC, outside Docker (ADR 0007); the backups are on the same physical disk D.

  -Scope author   schema atlas only: the author's layer. It cannot be recreated. Takes seconds.
  -Scope full     the whole database. The draft and the probe schemas can be recreated,
                  but that costs hours of machine time.

Usage:    powershell -File prototype\tools\db_backup\backup.ps1 -Scope author
Restore:  see docs\data.ru.md, section about backups.
#>
param([ValidateSet('author', 'full')][string]$Scope = 'author', [int]$Port = 5433)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'pg.ps1') -Port $Port
New-Item -ItemType Directory -Force $BackupDir | Out-Null

$name = 'atlas_probe-{0}-{1}.dump' -f $Scope, (Get-Date -Format 'yyyyMMdd-HHmm')
$path = Join-Path $BackupDir $name
$select = if ($Scope -eq 'author') { @('-n', 'atlas') } else { @() }

$started = Get-Date
& (Join-Path $PgBin 'pg_dump.exe') -d atlas_probe -w -Fc -Z zstd:3 @select -f "$path.part"
if ($LASTEXITCODE -ne 0) { throw "backup failed, exit code $LASTEXITCODE" }
Move-Item "$path.part" $path
$tables = (& (Join-Path $PgBin 'pg_restore.exe') -l $path | Select-String 'TABLE DATA').Count

$file = Get-Item $path
'{0}  {1:N1} MB  tables with data: {2}  seconds: {3:N0}' -f $file.FullName, ($file.Length / 1MB), $tables,
    ((Get-Date) - $started).TotalSeconds
