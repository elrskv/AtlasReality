namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>What a request that finds its number held sees: the state of the holder at that moment.</summary>
/// <param name="Phase">Checking or executing.</param>
/// <param name="Fingerprint">The fingerprint the holder executes; null while it is only checking.</param>
/// <param name="Settled">Completes when the holder leaves <see cref="SubmissionPhase.Checking"/>: it executes or has let go.</param>
internal sealed record SubmissionHold(SubmissionPhase Phase, string? Fingerprint, Task Settled);
