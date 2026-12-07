<#
Checks a backup of the author's layer by restoring it into a temporary database and comparing
row counts of every table in schema atlas with the live database. Only schema atlas is restored,
also from a full backup: restoring the draft and the vectors would take an hour and 25 GB,
and both can be recreated. The temporary database
atlas_backup_check is dropped at the end; the live database is only read.

Two errors are expected during the restore: the view atlas.name_lookup and its comment need the
draft, which an author-scope backup does not contain.

Usage: powershell -File prototype\tools\db_backup\verify.ps1 -Name atlas_probe-author-YYYYMMDD-HHMM.dump
#>
param([Parameter(Mandatory)][string]$Name)
$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$backup = Join-Path $root 'data\backup'
$secrets = Join-Path $root 'data\pg'
$docker = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe'
if (-not (Test-Path $docker)) { $docker = (Get-Command docker).Source }

# no double quotes inside: Windows PowerShell 5.1 strips them from arguments of native commands
$script = @'
export PGPASSWORD=$(cat /pw/postgres-password.txt) PGHOST=atlas-pg-probe PGUSER=postgres;
psql -d postgres -q -c 'drop database if exists atlas_backup_check' -c 'create database atlas_backup_check';
psql -d atlas_backup_check -q -c 'create schema atlas';
pg_restore -d atlas_backup_check --no-owner -n atlas /backup/NAME 2> /tmp/restore_errors.txt;
echo restore errors: $(grep -c ERROR /tmp/restore_errors.txt);
grep ERROR /tmp/restore_errors.txt | cut -c1-160;
bad=0;
for t in $(psql -d atlas_probe -At -c 'select tablename from pg_tables where schemaname = $$atlas$$ order by 1'); do
  live=$(psql -d atlas_probe -At -c 'select count(*) from atlas.'$t);
  copy=$(psql -d atlas_backup_check -At -c 'select count(*) from atlas.'$t);
  if [ $live = $copy ]; then mark=ok; else mark=DIFFERENT; bad=1; fi;
  echo $t live=$live copy=$copy $mark;
done;
psql -d postgres -q -c 'drop database atlas_backup_check';
exit $bad
'@.Replace('NAME', $Name).Replace("`r", '')

& $docker run --rm --network atlas-net -v "${backup}:/backup:ro" -v "${secrets}:/pw:ro" postgres:18 sh -c $script
if ($LASTEXITCODE -ne 0) { throw 'the copy differs from the live database' }
'backup verified: every table of schema atlas has the same number of rows'
