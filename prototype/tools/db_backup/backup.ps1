<#
Backs up the atlas_probe database from its Docker container into data\backup on drive D:,
which is a different physical disk from drive C:, where Docker keeps the database volume.

  -Scope author   schema atlas only: the author's layer. It cannot be recreated. Takes seconds.
  -Scope full     the whole database. The draft and the probe schemas can be recreated,
                  but that costs hours of machine time.

The dump is taken by a throwaway container on the same Docker network. The password is read
inside that container from data\pg\postgres-password.txt and is never printed.

Usage:    powershell -File prototype\tools\db_backup\backup.ps1 -Scope author
Restore:  see docs\data.ru.md, section about backups.
#>
param([ValidateSet('author', 'full')][string]$Scope = 'author')
$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$backup = Join-Path $root 'data\backup'
$secrets = Join-Path $root 'data\pg'
New-Item -ItemType Directory -Force $backup | Out-Null

$docker = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe'
if (-not (Test-Path $docker)) { $docker = (Get-Command docker).Source }

$name = 'atlas_probe-{0}-{1}.dump' -f $Scope, (Get-Date -Format 'yyyyMMdd-HHmm')
$select = if ($Scope -eq 'author') { '-n atlas' } else { '' }
# no double quotes inside: Windows PowerShell 5.1 strips them from arguments of native commands
$script = 'export PGPASSWORD=$(cat /pw/postgres-password.txt); ' +
          "pg_dump -h atlas-pg-probe -U postgres -d atlas_probe -Fc -Z zstd:3 $select -f /backup/$name.part " +
          "&& mv /backup/$name.part /backup/$name && pg_restore -l /backup/$name | grep -c TABLE.DATA"

$started = Get-Date
$tables = & $docker run --rm --network atlas-net -v "${backup}:/backup" -v "${secrets}:/pw:ro" postgres:18 sh -c $script
if ($LASTEXITCODE -ne 0) { throw "backup failed, exit code $LASTEXITCODE" }

$file = Get-Item (Join-Path $backup $name)
'{0}  {1:N1} MB  tables with data: {2}  seconds: {3:N0}' -f $file.FullName, ($file.Length / 1MB), $tables,
    ((Get-Date) - $started).TotalSeconds
