namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>The outcome of an attempt to take a number of submission: the lease, or the state of whoever holds it.</summary>
/// <param name="Lease">The right to the number, in the phase <see cref="SubmissionPhase.Checking"/>; null when it is held by
/// another.</param>
/// <param name="Hold">What the holder is doing; null when the number was taken.</param>
internal sealed record SubmissionAttempt(ISubmissionLease? Lease, SubmissionHold? Hold);
