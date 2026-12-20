using System.Collections.Concurrent;
using System.Text.Json;
using Atlas.Application.Common.Ai;
using Atlas.Application.Features.Questions.Submissions;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>What happens to a commit that a test has taken hold of.</summary>
public enum CommitMode
{
    /// <summary>The commit is made as the service makes it.</summary>
    Real,

    /// <summary>The commit is made, and then the confirmation is lost: the service learns only that the outcome is unknown.</summary>
    LoseConfirmation,

    /// <summary>The commit is not made at all, and the service learns that the outcome is unknown.</summary>
    FailBeforeCommit,

    /// <summary>
    /// The service learns that the outcome is unknown while the transaction is still open; it commits later, once
    /// <see cref="GateHooks.LateCommit"/> is opened: a COMMIT still running when the confirmation is lost.
    /// </summary>
    CommitLate,
}

/// <summary>
/// The points of the service that a test may stop at or watch: the AI, the reads of the number of a submission, the opening of the write
/// transaction, the locks it takes, its commit, the letting go of a number. They are wrappers put on the service by the test factory
/// (<c>ConfigureTestServices</c>), the product has no place made for the test (plan B001 1.3, section 9). A test sets what it needs and
/// <see cref="Reset"/> clears everything between two tests.
/// </summary>
public sealed class GateHooks
{
    private readonly ConcurrentDictionary<Guid, int> _looks = new();
    private readonly ConcurrentDictionary<string, int> _byPurpose = new(StringComparer.Ordinal);
    private int _aiCalls;

    /// <summary>How many times the AI was asked.</summary>
    public int AiCalls => Volatile.Read(ref _aiCalls);

    /// <summary>The text of the answer of the AI for a question (by the text of the question); the default route is used
    /// otherwise.</summary>
    public ConcurrentDictionary<string, string> Answers { get; } = new(StringComparer.Ordinal);

    /// <summary>
    /// The text of the answer by what is asked (the purpose, the scenario, the links named in <see cref="AiRequest.ReplayLinkIds"/>):
    /// it is asked first; null leaves the answer to <see cref="Answers"/> and the default route.
    /// </summary>
    public Func<AiRequest, string?>? Answer { get; set; }

    /// <summary>How many times the AI was asked for each purpose (<c>route</c>, <c>card</c>, <c>verify</c>).</summary>
    public int CallsOf(string purpose) => _byPurpose.GetValueOrDefault(purpose);

    /// <summary>The time in milliseconds the AI is said to have taken for a call (it is one millisecond when null).</summary>
    public Func<AiRequest, int>? Duration { get; set; }

    /// <summary>Runs in each call to the AI before it answers: a test makes the AI slow, or stops it, or makes it fail.</summary>
    public Func<AiRequest, CancellationToken, Task>? AiBefore { get; set; }

    /// <summary>Runs after each look of the service for a number of submission: the number and the count of looks for it.</summary>
    public Func<Guid, int, Task>? AfterFind { get; set; }

    /// <summary>Runs after each look into the lock of the numbers that takes nothing (<c>Peek</c>): the number and what was seen.</summary>
    internal Action<Guid, SubmissionHold?>? AfterPeek { get; set; }

    /// <summary>Runs when a write transaction is about to be opened.</summary>
    public Func<Task>? BeforeBegin { get; set; }

    /// <summary>Runs when COMMIT is about to be sent on the connection, with the token it is sent with (the commit has begun).</summary>
    public Func<CancellationToken, Task>? BeforeCommit { get; set; }

    /// <summary>
    /// Runs before the read of the id of the transaction that comes right before COMMIT, with the token of that read: what happens here
    /// happens before the last look at the deadline, and COMMIT is not yet sent.
    /// </summary>
    public Func<CancellationToken, Task>? BeforeIdRead { get; set; }

    /// <summary>Runs after rows were written in a transaction that is not yet committed (inside <c>SaveChanges</c>).</summary>
    public Func<Task>? AfterSave { get; set; }

    /// <summary>Runs before each query of the write context goes to the database, with the token of that query.</summary>
    public Func<CancellationToken, Task>? BeforeRead { get; set; }

    /// <summary>Runs when the answer of a write is read inside its transaction, before it is read; it may throw.</summary>
    public Func<Task>? BeforeWrittenRead { get; set; }

    /// <summary>Runs after the answer of a write was read inside its transaction, before it goes on; it may throw.</summary>
    public Func<Task>? AfterWrittenRead { get; set; }

    /// <summary>Runs when a written card asks the budget of the checks for a place, before it is asked.</summary>
    public Func<Task>? BeforeReserve { get; set; }

    /// <summary>Runs when a request to check a card again asks the budget of the checks for a place, before it is asked.</summary>
    public Func<Task>? BeforeRequest { get; set; }

    /// <summary>Runs when the write of a check asks the budget for the row of its attempt, before it is asked (before the gate).</summary>
    public Func<Task>? BeforeAttempt { get; set; }

    /// <summary>Runs when a lost confirmation of a commit is asked about in the database, before it is asked; it may throw.</summary>
    public Func<Task>? BeforeOutcomeRead { get; set; }

    /// <summary>Runs after the row of a check's attempt was committed and the place of the card handed over to it.</summary>
    public Func<Task>? AfterAttempt { get; set; }

    /// <summary>Runs when a card or a "more" asks for its lock, before it is asked: the number of the knowledge.</summary>
    public Func<int, CancellationToken, Task>? BeforeCardLock { get; set; }

    /// <summary>Runs when the write of a check asks for the lock of the card, before it is asked: the number of the knowledge.</summary>
    public Func<int, CancellationToken, Task>? BeforeApplying { get; set; }

    /// <summary>What happens to the next commits.</summary>
    public CommitMode Commit { get; set; } = CommitMode.Real;

    /// <summary>With <see cref="CommitMode.CommitLate"/>: the commit is made once this gate is opened.</summary>
    public Gate LateCommit { get; set; } = new();

    /// <summary>With <see cref="CommitMode.CommitLate"/>: the late commit, for the test to await (its failure is not lost).</summary>
    public Task? LateCommitted { get; set; }

    private int _generation;

    // The generation a request entered under, set by the middleware at its start and carried along its whole flow (a late commit
    // included).
    private readonly AsyncLocal<int?> _requestGeneration = new();

    /// <summary>
    /// Which test the hooks serve now: <see cref="Retire"/> and <see cref="Reset"/> move it on. A request that entered under an older one
    /// never commits, so a request a finished test left running cannot write after its cleanup (GPT's checks 20261215-185507-diff.json
    /// and 20261216-031158-standard.json).
    /// </summary>
    public int Generation => Volatile.Read(ref _generation);

    /// <summary>Marks the request that runs this flow with the generation it entered under: called first thing for every request.</summary>
    public void EnterRequest() => _requestGeneration.Value = Generation;

    /// <summary>True when the request of this flow entered under a test that has ended.</summary>
    public bool IsStale => _requestGeneration.Value is { } entered && entered != Generation;

    /// <summary>Ends the generation of the test: called before its rows are cleaned, so whatever it left running never commits.</summary>
    public void Retire() => Interlocked.Increment(ref _generation);

    private int _inFlight;

    /// <summary>Counts a request in: the middleware calls it first, and <see cref="RequestEnded"/> when the request is done.</summary>
    public void RequestStarted() => Interlocked.Increment(ref _inFlight);

    /// <summary>Counts a request out, whatever its outcome.</summary>
    public void RequestEnded() => Interlocked.Decrement(ref _inFlight);

    /// <summary>
    /// Waits until no request of the service is running: run in cleanup after <see cref="Retire"/>, before rows are restored, so a commit
    /// already admitted finishes first (its rows are then cleaned) and no request outlives its test into the hooks of the next one (GPT's
    /// check 20261216-032849-diff.json). A request still held after 30 seconds fails the cleanup loudly instead of writing later.
    /// </summary>
    public async Task DrainAsync()
    {
        DateTime until = DateTime.UtcNow.AddSeconds(30);
        while (Volatile.Read(ref _inFlight) > 0)
        {
            if (DateTime.UtcNow > until)
            {
                throw new TimeoutException($"{Volatile.Read(ref _inFlight)} request(s) of the test still run after its end.");
            }

            await Task.Delay(10);
        }
    }

    /// <summary>Set by <see cref="AbandonLateCommitAsync"/>: the late transaction is rolled back instead of committed.</summary>
    public bool LateCommitAbandoned { get; private set; }

    /// <summary>
    /// Rolls back a late transaction the test never let go (it failed first), and waits until it is closed: run before the rows of the
    /// test are cleaned, so no open transaction keeps its locks and no row of a failed test is committed later.
    /// </summary>
    public async Task AbandonLateCommitAsync()
    {
        // Set before anything else: a request that reaches its late commit only after this rolls it back too (GPT's check
        // 20261215-184603-diff.json).
        LateCommitAbandoned = true;
        LateCommit.Open();
        if (LateCommitted is not { IsCompleted: false } late)
        {
            return;
        }

        await late.WaitAsync(TimeSpan.FromSeconds(30));
    }

    /// <summary>Runs after each look of the service at the status of a transaction: what it found and the count of looks (from
    /// 1).</summary>
    public Func<CommitState, int, Task>? AfterStatus { get; set; }

    private int _statusLooks;

    /// <summary>Counts a look at the status of a transaction and says which one it is (counted from 1).</summary>
    public int CountStatusLook() => Interlocked.Increment(ref _statusLooks);

    /// <summary>Runs when a request lets go of its number of submission, after its commit and before the number is free.</summary>
    public Func<Task>? BeforeRelease { get; set; }

    /// <summary>The batches of advisory locks taken by <c>LockAllAsync</c>: the kind and the keys in the order taken.</summary>
    public ConcurrentQueue<(int Kind, int[] Keys)> LockAlls { get; } = new();

    /// <summary>The kinds of the advisory locks in the order the service took them (one entry for a single lock, one for a
    /// batch).</summary>
    public ConcurrentQueue<int> LockKinds { get; } = new();

    /// <summary>Counts a call to the AI.</summary>
    public void CountAi(AiRequest request)
    {
        Interlocked.Increment(ref _aiCalls);
        _byPurpose.AddOrUpdate(request.Purpose, 1, (_, n) => n + 1);
    }

    /// <summary>Counts a look for a number of submission and says which one it is (counted from 1).</summary>
    public int CountLook(Guid id) => _looks.AddOrUpdate(id, 1, (_, n) => n + 1);

    /// <summary>The default answer of the AI: the recorded route of the tides, with its three next questions.</summary>
    public static string DefaultAnswer()
    {
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(TestSettings.ReplayDir, "route-any.json")));
        return document.RootElement.GetProperty("text").GetRawText();
    }

    /// <summary>Takes everything back to the start.</summary>
    public void Reset()
    {
        // A request left running by a finished test belongs to an older generation: its transaction never commits.
        Interlocked.Increment(ref _generation);
        Interlocked.Exchange(ref _aiCalls, 0);
        _byPurpose.Clear();
        _looks.Clear();
        Answers.Clear();
        Answer = null;
        AiBefore = null;
        Duration = null;
        AfterFind = null;
        AfterPeek = null;
        BeforeBegin = null;
        BeforeCommit = null;
        BeforeIdRead = null;
        AfterSave = null;
        BeforeRead = null;
        BeforeReserve = null;
        BeforeRequest = null;
        BeforeAttempt = null;
        BeforeOutcomeRead = null;
        AfterAttempt = null;
        BeforeWrittenRead = null;
        AfterWrittenRead = null;
        BeforeCardLock = null;
        BeforeApplying = null;
        Commit = CommitMode.Real;
        // A late transaction a failed test left open was rolled back in its cleanup (AbandonLateCommitAsync).
        LateCommit = new Gate();
        LateCommitted = null;
        LateCommitAbandoned = false;
        AfterStatus = null;
        Interlocked.Exchange(ref _statusLooks, 0);
        BeforeRelease = null;
        LockAlls.Clear();
        LockKinds.Clear();
    }
}
