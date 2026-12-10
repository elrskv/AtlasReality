namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>Where a number of submission that is held by a request stands (spec B001, clarification 17).</summary>
internal enum SubmissionPhase
{
    /// <summary>
    /// The request holds the number and is reading the database once more: it is not known yet whether the number is already written.
    /// Another request waits for the outcome and decides again; it does not answer 409 or 422 on this.
    /// </summary>
    Checking,

    /// <summary>The request is asking the AI and writing: the fingerprint is known and a repeat is answered 409 or 422.</summary>
    Executing,
}
