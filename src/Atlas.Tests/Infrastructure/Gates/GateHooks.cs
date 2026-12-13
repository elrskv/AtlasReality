using System.Collections.Concurrent;
using System.Text.Json;
using Atlas.Application.Common.Ai;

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

    /// <summary>Runs when a write transaction is about to be opened.</summary>
    public Func<Task>? BeforeBegin { get; set; }

    /// <summary>Runs when a commit is asked for, with the token the service gave it, before the commit is made.</summary>
    public Func<CancellationToken, Task>? BeforeCommit { get; set; }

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
        Interlocked.Exchange(ref _aiCalls, 0);
        _byPurpose.Clear();
        _looks.Clear();
        Answers.Clear();
        Answer = null;
        AiBefore = null;
        Duration = null;
        AfterFind = null;
        BeforeBegin = null;
        BeforeCommit = null;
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
        BeforeRelease = null;
        LockAlls.Clear();
        LockKinds.Clear();
    }
}
