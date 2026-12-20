<#
Makes a copy of the working database from the pattern atlas_seed (New-Seed.ps1):
create database ... template atlas_seed copies the files, no dump and no restore.

  atlas_proto      the probe service's database (spec B001, criterion 4)
  atlas_test       the tests' database, made anew before a test run
  atlas_rehearsal  a rehearsal of a migration, dropped afterwards
  atlas_try        hand checks that write (configuration product-test-write); never the tests' database
  atlas_qa         the tester's own copy (Deploy-Qa.ps1, configurations qa-*); changed only with a warning to the tester

Prints the row counts of schema atlas in the copy next to the working database.

Usage: powershell -File src\tools\New-Copy.ps1 -Name atlas_test [-Force]   (-Force replaces an existing copy)
#>
param(
    [Parameter(Mandatory)][ValidateSet('atlas_proto', 'atlas_test', 'atlas_rehearsal', 'atlas_try', 'atlas_qa')][string]$Name,
    [switch]$Force)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pg.ps1')

if (-not (Test-Database atlas_seed)) { throw 'no atlas_seed: run New-Seed.ps1 first' }
# A seed that is not complete (a failed or foreign restore) is never cloned, and no copy is dropped for it.
if (-not (Test-Seed)) {
    throw 'atlas_seed is not a complete seed (exact seed mark, template, no connections): run New-Seed.ps1 -Force; a legacy seed is dealt with by the author'
}
if (Test-Database $Name) {
    if (-not $Force) { throw "$Name exists; pass -Force to replace it" }
    # Only a copy this script made may be dropped: a working database renamed to this name has no mark.
    # The comment is compared exactly, inside PostgreSQL.
    if (-not (Test-DatabaseMark $Name 'copy of atlas_seed made by New-Copy.ps1')) {
        throw "$Name has no copy mark: it was not made by this script and is not dropped. Look at it by hand."
    }
    Invoke-Sql postgres "drop database $Name with (force)" | Out-Null
}

$started = Get-Date
Invoke-Sql postgres "create database $Name template atlas_seed" | Out-Null
# The tests start only on a database with this mark (TestDatabase): a renamed working database has none.
Invoke-Sql postgres "comment on database $Name is 'copy of atlas_seed made by New-Copy.ps1'" | Out-Null
'{0} made from atlas_seed in {1:N0} s' -f $Name, ((Get-Date) - $started).TotalSeconds

$copy = Get-AtlasRows $Name
$live = Get-AtlasRows $WorkingDb
$diff = Compare-Object $live $copy
foreach ($line in $copy) { "  $line" }
if ($diff) { "rows differ from $WorkingDb (it may have been written since atlas_seed was made):"; $diff | ForEach-Object { "  $($_.SideIndicator) $($_.InputObject)" } }
else { "rows of schema atlas equal to $WorkingDb" }
