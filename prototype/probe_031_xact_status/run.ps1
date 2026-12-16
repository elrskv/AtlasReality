<#
Probe 031 (TD-36): what pg_xact_status says about a transaction whose COMMIT was lost in a crash of the server, and what it says
once the same transaction number is taken again by another transaction.

Runs on a throwaway PostgreSQL instance of its own: data directory data\probe031\pgdata, port 5499, 127.0.0.1 only, trust auth,
started with pg_ctl from the same programs as the Windows service. The service postgresql-x64-19 and its databases are not touched:
every pg_ctl call names this data directory, so only this instance is stopped. The instance is stopped and its data directory
removed at the end, also when the probe fails.

Usage: powershell -File prototype\probe_031_xact_status\run.ps1   (the result also goes to data\probe031\result.txt)
#>
$ErrorActionPreference = 'Stop'
$bin = 'D:\Postgres\18\bin'
$root = Join-Path (Resolve-Path "$PSScriptRoot\..\..").Path 'data\probe031'
$pgdata = Join-Path $root 'pgdata'
$port = 5499
$lines = [Collections.Generic.List[string]]::new()

function Say([string]$text) {
    $lines.Add($text)
    Write-Output $text
}

function Invoke-Sql([string]$sql) {
    # ON_ERROR_STOP off and Continue here: an error is a result of the probe, it is returned as text, not thrown (Windows PowerShell
    # turns a native program's standard error into a terminating error under Stop).
    $ErrorActionPreference = 'Continue'
    $out = & "$bin\psql.exe" -h 127.0.0.1 -p $port -U postgres -d postgres -tA -v ON_ERROR_STOP=0 -c $sql 2>&1
    return ($out | ForEach-Object { "$_" }) -join ' / '
}

# psql prints the command tags (BEGIN, INSERT 0 1, COMMIT) next to the selected value: the number is the part made of digits only.
function Get-Number([string]$text) {
    return [long](($text -split ' / ') | Where-Object { $_ -match '^\d+$' } | Select-Object -First 1)
}

# pg_ctl start leaves the server holding its standard output: a pipe would wait for it forever. Run pg_ctl without redirection and
# wait for pg_ctl alone; the server writes to its own log.
function Invoke-PgCtl([string]$arguments) {
    $start = [Diagnostics.ProcessStartInfo]::new("$bin\pg_ctl.exe", "-D `"$pgdata`" $arguments")
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $process = [Diagnostics.Process]::Start($start)
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "pg_ctl $arguments failed: $($process.ExitCode)" }
}

function Start-Instance { Invoke-PgCtl "-l `"$(Join-Path $root 'server.log')`" -w start" }

if (Test-Path $pgdata) { throw "$pgdata exists: a previous run was not cleaned; stop it with pg_ctl -D and remove the folder by hand" }
New-Item -ItemType Directory -Force $root | Out-Null

try {
    & "$bin\initdb.exe" -D $pgdata -U postgres -A trust -E UTF8 --no-locale 2>&1 | Out-Null
    # The commit is acknowledged before its WAL is flushed, and the WAL writer waits up to 10 s: an immediate stop right after the
    # COMMIT loses the transaction although the client saw it commit - from the server's side the same as a crash before the flush.
    Add-Content (Join-Path $pgdata 'postgresql.conf') "port = $port`nlisten_addresses = '127.0.0.1'`nsynchronous_commit = off`nwal_writer_delay = 10000"
    Start-Instance
    Say "server: $(Invoke-Sql 'select version()')"

    Invoke-Sql 'create table t (id int, note text)' | Out-Null
    Invoke-Sql "insert into t values (0, 'durable')" | Out-Null
    Invoke-Sql 'checkpoint' | Out-Null

    $lost = Get-Number (Invoke-Sql "begin; insert into t values (1, 'lost'); select txid_current(); commit;")
    Say "lost transaction: number $lost, the client saw COMMIT succeed"
    Say "before the crash, pg_xact_status($lost): $(Invoke-Sql "select pg_xact_status('$lost'::xid8)")"
    Invoke-PgCtl '-m immediate -w stop'
    Say 'server stopped with -m immediate right after the commit'

    Start-Instance
    Say "after the restart, row of the lost transaction: $(Invoke-Sql 'select count(*) from t where id = 1')"
    Say "after the restart, pg_xact_status($lost): $(Invoke-Sql "select pg_xact_status('$lost'::xid8)")"

    $taken = 0
    for ($i = 0; $i -lt 50 -and $taken -lt $lost; $i++) {
        $taken = Get-Number (Invoke-Sql "begin; insert into t values (2, 'other'); select txid_current(); commit;")
    }
    Say "other transactions took numbers up to $taken"
    Invoke-Sql 'checkpoint' | Out-Null
    Say "now pg_xact_status($lost): $(Invoke-Sql "select pg_xact_status('$lost'::xid8)")"
    Say "now row of the lost transaction: $(Invoke-Sql 'select count(*) from t where id = 1'); rows of the others: $(Invoke-Sql 'select count(*) from t where id = 2')"
}
finally {
    if (Test-Path (Join-Path $pgdata 'postmaster.pid')) { Invoke-PgCtl '-m fast -w stop' }
    if (Test-Path $pgdata) { Remove-Item -Recurse -Force $pgdata }
    Set-Content (Join-Path $root 'result.txt') $lines -Encoding UTF8
}
