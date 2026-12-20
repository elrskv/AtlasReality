<#
Deploys a pushed commit to the tester's own environment (journal §134): the tester tests exactly a named commit, on ports and
a database of its own, apart from the developers' instances.

  data\qa\checkout   a git worktree of the commit, detached; nobody edits it
  data\qa\service    the service built from it (Debug, like the configuration product)
  checkout\src\sky\dist  the sky built from it; the service hands it out (its default Atlas:Sky:Path)
  atlas_qa           the tester's copy of the working database (New-Copy.ps1), migrated to the commit's migrations
  data\qa\deployed.json  what is deployed: commit, time, migrations applied

Run it in the configurations qa-write (5190, writes to atlas_qa, AI from replay files), qa-replay (5191, cannot write,
AI from replay files) and qa-ai (5192, cannot write, real AI). All listen on 127.0.0.1 only.

Refuses: a commit that is on no branch of origin (unpushed; main or a stream's branch such as card-backend is fine; the
report and deployed.json name the branch), edits in the checkout, a qa-* instance still running (its files
would be locked). Never touches the working database: the only database it names is atlas_qa.
The tester is told before atlas_qa changes: whoever runs this with -ResetDatabase, or with a commit that brings new
migrations, tells the QA session first (§134).

Usage: powershell -ExecutionPolicy Bypass -File src\tools\Deploy-Qa.ps1 -Commit <hash> [-ResetDatabase]
  -ResetDatabase  makes atlas_qa anew from atlas_seed (everything the tester wrote is lost), then migrates it
#>
param(
    [Parameter(Mandatory)][string]$Commit,
    [switch]$ResetDatabase)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pg.ps1')

$QaDb = 'atlas_qa'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$qa = Join-Path $repo 'data\qa'
$checkout = Join-Path $qa 'checkout'
$service = Join-Path $qa 'service'
# Every qa-* configuration of .claude\launch.json runs this service: qa-write, qa-replay, qa-ai and qa-nomark (5193).
$ports = 5190, 5191, 5192, 5193

function Invoke-Git { & git -C $repo @args; if ($LASTEXITCODE -ne 0) { throw "git $($args -join ' ') failed" } }
function Invoke-Step([string]$Name, [scriptblock]$Block) {
    $started = Get-Date
    & $Block
    '{0}: {1:N0} s' -f $Name, ((Get-Date) - $started).TotalSeconds
}

# 1. Nothing of the QA environment may be running: its service holds the files this script replaces.
$running = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ports -contains $_.LocalPort })
if ($running.Count -gt 0) {
    throw "a qa-* instance is running on port(s) $(($running.LocalPort | Sort-Object -Unique) -join ', '): stop it first"
}

# An existing atlas_qa is migrated only when it carries the exact copy mark of New-Copy.ps1: a renamed working database
# or an unrelated database of this name must not receive the migrations. Checked before anything is built or read.
if (-not $ResetDatabase -and (Test-Database $QaDb) -and -not (Test-DatabaseMark $QaDb $CopyMark)) {
    throw "$QaDb has no copy mark: it was not made by New-Copy.ps1 and is not migrated. Look at it by hand."
}

# The migrations of the commit are the files of its checkout; the history of atlas_qa must hold nothing else (EF never
# undoes a migration, so another branch's migration cannot be removed by migrating).
function Assert-KnownHistory {
    $known = @(Get-ChildItem (Join-Path $checkout 'src\Atlas.Infrastructure\Persistence\Migrations') -Filter '2*_*.cs' |
        Where-Object { $_.Name -notlike '*.Designer.cs' } | ForEach-Object { $_.BaseName })
    $history = @(Invoke-Sql $QaDb 'select migration_id from atlas.ef_migrations_history order by 1')
    $foreign = @($history | Where-Object { $known -notcontains $_ })
    if ($foreign.Count -gt 0) {
        throw "$QaDb has migrations this commit does not have (from another branch): $($foreign -join ', '); nothing was migrated; deploy again with -ResetDatabase, after telling the QA session"
    }
}

# 2. Only a pushed commit: what the tester tests must be what everyone can see. Any branch of origin will do (main, or a
#    stream's branch such as card-backend); main is named when the commit is on it.
Invoke-Git fetch -q --prune origin
$sha = (& git -C $repo rev-parse --verify --quiet "$Commit^{commit}")
if ($LASTEXITCODE -ne 0 -or -not $sha) { throw "$Commit is not a commit of this repository" }
$branches = @(& git -C $repo branch -r --contains $sha --format='%(refname)' |
    Where-Object { $_ -and $_ -ne 'refs/remotes/origin/HEAD' } | ForEach-Object { $_ -replace '^refs/remotes/', '' })
if ($LASTEXITCODE -ne 0 -or $branches.Count -eq 0) { throw "$Commit ($sha) is on no branch of origin: push it first" }
$branch = if ($branches -contains 'origin/main') { 'origin/main' } else { $branches -join ', ' }
"commit $sha is on: $branch"

# 3. The checkout: a worktree of its own, detached at the commit; edits in it are refused, not overwritten.
if (-not (Test-Path (Join-Path $checkout '.git'))) {
    New-Item -ItemType Directory -Force -Path $qa | Out-Null
    Invoke-Git worktree add -q --detach $checkout $sha
} else {
    $dirty = @(& git -C $checkout status --porcelain --untracked-files=no)
    if ($dirty.Count -gt 0) { throw "the QA checkout has edits, nothing was deployed; look at them: git -C $checkout status" }
    & git -C $checkout checkout -q --detach $sha
    if ($LASTEXITCODE -ne 0) { throw "checkout of $sha in $checkout failed" }
}
"checkout: $checkout at $sha"
# Refuse an incompatible history before the long builds (a database about to be made anew is checked after it is made).
if (-not $ResetDatabase -and (Test-Database $QaDb)) { Assert-KnownHistory }

# 4. The service. The build writes openapi/v1.json (the contract); a difference from the commit is reported and undone,
#    so the checkout stays clean for the next deploy.
Invoke-Step 'service built' {
    if (Test-Path $service) { Remove-Item -Recurse -Force $service }
    & dotnet build (Join-Path $checkout 'src\Atlas.Api\Atlas.Api.csproj') -c Debug -o $service -v q -nologo
    if ($LASTEXITCODE -ne 0) { throw 'the service did not build' }
}
$contract = @(& git -C $checkout status --porcelain --untracked-files=no)
if ($contract.Count -gt 0) {
    "WARNING: the build changed tracked files (the contract at this commit is not what the build makes): $($contract -join '; ')"
    & git -C $checkout checkout -q -- .
}

# 5. The sky, built where the service looks for it by default (src\sky\dist next to src\Atlas.Api).
Invoke-Step 'sky built' {
    Push-Location (Join-Path $checkout 'src\sky')
    try {
        & npm ci --prefer-offline --no-audit --no-fund --loglevel=error
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed in the sky' }
        & npm run build --silent
        if ($LASTEXITCODE -ne 0) { throw 'the sky did not build' }
    } finally { Pop-Location }
}

# 6. The tester's database. Only atlas_qa is ever named here.
if ($ResetDatabase -or -not (Test-Database $QaDb)) {
    Invoke-Step "$QaDb made anew" { & (Join-Path $PSScriptRoot 'New-Copy.ps1') -Name $QaDb -Force:(Test-Database $QaDb) }
}
Assert-KnownHistory
$before = @(Invoke-Sql $QaDb 'select migration_id from atlas.ef_migrations_history order by 1')
Invoke-Step "$QaDb migrated" {
    # The migrate mode reads its settings from the content root and the environment, not from the command line.
    $env:Atlas__Db__PasswordFile = Join-Path $repo 'data\pg\postgres-password.txt'
    Push-Location (Join-Path $checkout 'src\Atlas.Api')
    try {
        & dotnet (Join-Path $service 'Atlas.Api.dll') migrate --database $QaDb
        if ($LASTEXITCODE -ne 0) { throw "migrate of $QaDb failed" }
    } finally { Pop-Location; Remove-Item Env:Atlas__Db__PasswordFile }
}
# The stars and targets of the recorded answers for the proposed links (idempotent; B004 plan, "Recorded answers").
# The seed is the deployed commit's own, so the data matches its recorded answers; a commit from before B004 has none. Asked of the
# commit, not of the disk: an untracked file left in the checkout is never run (edits of a tracked one are refused above).
$seed = Join-Path $checkout 'src\Atlas.Tests\replay\links-stars.sql'
& git -C $repo cat-file -e "${sha}:src/Atlas.Tests/replay/links-stars.sql" 2>$null
if ($LASTEXITCODE -eq 0) {
    Invoke-Step "$QaDb seeded" { & (Join-Path $PSScriptRoot 'Seed-Replay.ps1') -Database $QaDb -SqlFile $seed }
} else {
    "$QaDb not seeded: the commit has no links-stars.sql"
}
$after = @(Invoke-Sql $QaDb 'select migration_id from atlas.ef_migrations_history order by 1')
$applied = @($after | Where-Object { $before -notcontains $_ })
# The history was checked before migrating; the result is checked again before anything is recorded as deployed.
Assert-KnownHistory
$foreign = @()

$record = [ordered]@{
    commit = $sha
    branch = $branch
    subject = (& git -C $repo log -1 --format=%s $sha)
    deployed = (Get-Date -Format 's')
    database = $QaDb
    databaseReset = [bool]$ResetDatabase
    migrationsApplied = $applied
    migrations = $after
    foreignMigrations = $foreign
}
[IO.File]::WriteAllText((Join-Path $qa 'deployed.json'), ($record | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding($false)))

"deployed $sha ($branch) to QA: $($record.subject)"
"migrations applied to ${QaDb}: $(if ($applied.Count) { $applied -join ', ' } else { 'none' })"
'start: qa-write (http://127.0.0.1:5190, writes), qa-replay (5191, cannot write), qa-ai (5192, cannot write, real AI)'
