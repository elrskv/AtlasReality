namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>The right to a number of submission, held until it is disposed (<see cref="ISubmissionLock.TryEnter"/>).</summary>
internal interface ISubmissionLease : IDisposable
{
    /// <summary>
    /// The number was not written when it was checked again: the holder goes on to ask the AI and write. From now on a repeat gets 409 or
    /// 422 by <paramref name="fingerprint"/>.
    /// </summary>
    /// <param name="fingerprint">The fingerprint of the submission being executed.</param>
    void Execute(string fingerprint);
}
