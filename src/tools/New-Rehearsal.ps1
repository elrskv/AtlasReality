<#
Makes atlas_rehearsal: a database for a rehearsal of a migration, restored from a backup of the author's layer
(spec B001 1.3, criterion 5; plan 1.3, section 8; step 3 of the order on the working database).

The rehearsal is on the content of the real backup, not on the test copy. As in verify.ps1, an empty draft.name of the
same columns is made first (the view atlas.name_lookup reads it), then only schema atlas is restored.

The database carries its own mark in its comment. An existing atlas_rehearsal is dropped only when it has that mark;
without it the script stops: a working database renamed to this name must not be lost. The working database is not
touched and cannot be named.

Usage: powershell -File src\tools\New-Rehearsal.ps1 -Dump atlas_probe-author-YYYYMMDD-HHMM.dump
       (-Dump is a file name in data\backup\ or a full path)
Then: Compare-Content.ps1 -Database atlas_rehearsal -Phase before, migrate --database atlas_rehearsal, -Phase after.
#>
param([Parameter(Mandatory)][string]$Dump)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pg.ps1')

$name = 'atlas_rehearsal'
$mark = $RehearsalMark
if ($name -eq $WorkingDb) { throw 'refusing to touch the working database' }

$path = if (Test-Path -LiteralPath $Dump) { (Resolve-Path -LiteralPath $Dump).Path } else { Join-Path (Join-Path $repo 'data\backup') $Dump }
if (-not (Test-Path -LiteralPath $path)) { throw "no backup file $Dump" }

if (Test-Database $name) {
    # The comment is compared exactly, inside PostgreSQL: no trimming, no case folding, a missing comment is a refusal.
    if (-not (Test-DatabaseMark $name $mark)) {
        throw "$name has no rehearsal mark: it was not made by this script and is not dropped. Look at it by hand."
    }
    Invoke-Sql postgres "drop database $name with (force)" | Out-Null
}

# The same collation as the real database, so the sort order of names is the same as on the working database.
Invoke-Sql postgres "create database $name template template0 locale_provider icu icu_locale 'ru-RU' locale 'C'" | Out-Null
Invoke-Sql postgres "comment on database $name is '$mark'" | Out-Null
Invoke-Sql $name 'create schema atlas' | Out-Null
Invoke-Sql $name 'create schema draft' | Out-Null
Invoke-Sql $name ('create table draft.name (knowledge_id integer not null, name text not null, norm text not null, ' +
    'is_main boolean not null, source smallint not null)') | Out-Null

# Windows PowerShell 5.1 turns stderr of a native command into an error record; with Stop it would abort here
$ErrorActionPreference = 'Continue'
$output = & (Join-Path $PgBin 'pg_restore.exe') -d $name -w --no-owner -n atlas $path 2>&1 | ForEach-Object { "$_" }
$restoreExit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
$errors = @($output | Where-Object { $_ -match 'error:' })
"restore exit code: $restoreExit, errors: $($errors.Count)"
$output | ForEach-Object { $_.Substring(0, [Math]::Min(160, $_.Length)) }
if ($restoreExit -ne 0 -or $errors.Count -gt 0) { throw "the restore into $name failed; the database is left for a look" }

# A valid archive without the author's tables would leave an empty baseline: every table the migrations create would
# look new and the comparison would report no differences.
$restored = @(Invoke-Sql $name "select tablename from pg_tables where schemaname = 'atlas' order by 1")
$missing = @($AuthorTables | Where-Object { $restored -notcontains $_ })
if ($missing.Count -gt 0) { throw "the restore into $name lacks tables of the author's layer: $($missing -join ', '); the database is left for a look" }
if ([long](Invoke-Sql $name 'select count(*) from atlas.knowledge') -eq 0) { throw "the restored $name has no knowledge: an empty baseline; the database is left for a look" }

"$name made from $path; rows of schema atlas:"
Get-AtlasRows $name | ForEach-Object { "  $_" }
