<#
Seeds a copy of the working database with the stars and targets of the recorded answers for the proposed links (spec B004, plan
"Recorded answers and data of the set"): runs src\Atlas.Tests\replay\links-stars.sql, which adds what is not there, checks itself
(a name row for each of the eight knowledges; the six stars and J2 among the stars of the sky, the condition of
SkyReader.ReadStarsAsync) and prints the knowledge numbers. Safe to run twice. This file holds no Cyrillic on purpose: Windows
PowerShell 5.1 reads a script without a byte order mark in the ANSI code page.

Only a database made by New-Copy.ps1 (it carries the copy mark) is seeded; the working database is not named here and is refused.
The order on a copy: New-Copy.ps1 -> migrate --database <name> -> Seed-Replay.ps1 -> restart the instance (the counter of
"answers" of a recorded file lives in the process).

Usage: powershell -File src\tools\Seed-Replay.ps1 -Database atlas_test
#>
param(
    [Parameter(Mandatory)][ValidateSet('atlas_test', 'atlas_try', 'atlas_qa')][string]$Database,
    # The seed of another checkout (Deploy-Qa.ps1 passes the one of the deployed commit); the default is this repository's.
    [string]$SqlFile)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pg.ps1')

if (-not (Test-Database $Database)) { throw "no database ${Database}: run New-Copy.ps1 -Name $Database first" }
if (-not (Test-DatabaseMark $Database $CopyMark)) {
    throw "$Database has no copy mark: it was not made by New-Copy.ps1 and is not seeded. Look at it by hand."
}

$sqlFile = if ($SqlFile) { $SqlFile } else { Join-Path $repo 'src\Atlas.Tests\replay\links-stars.sql' }
if (-not (Test-Path $sqlFile)) { throw "no seed file $sqlFile" }
# -A -t: the numbers as "title = id" lines. The file is UTF-8; the client encoding is set so the Russian text is read as it is.
$env:PGCLIENTENCODING = 'UTF8'
& (Join-Path $PgBin 'psql.exe') -d $Database -w -At -q -v ON_ERROR_STOP=1 -f $sqlFile
if ($LASTEXITCODE -ne 0) { throw "the seed of $Database failed or its self-check did not pass" }
"$Database seeded: restart the instance on it (the counter of answers lives in the process)"
