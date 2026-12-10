namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// The wait of one request for a number that another request is only checking: five seconds in all, however many times the request
/// has to wait, counted by <c>TimeProvider</c> so a test can move the clock (spec B001, clarification 26).
/// </summary>
/// <param name="time">The clock.</param>
/// <param name="ct">Cancels the wait for another reason than the five seconds running out.</param>
internal sealed class SubmissionWait(TimeProvider time, CancellationToken ct) : IDisposable
{
    private CancellationTokenSource? _budget;

    /// <summary>Waits until the holder has settled or the budget of the request has run out.</summary>
    /// <param name="settled"><see cref="SubmissionHold.Settled"/> of the holder.</param>
    /// <returns>True when the holder settled; false when the time ran out first.</returns>
    public async Task<bool> SettledAsync(Task settled)
    {
        // Created at the first wait: a request that never waits starts no timer.
        _budget ??= new CancellationTokenSource(QuestionDeadline.CheckingWait, time);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, _budget.Token);
        try
        {
            await settled.WaitAsync(linked.Token);
            return true;
        }
        catch (OperationCanceledException) when (_budget.IsCancellationRequested && !ct.IsCancellationRequested)
        {
            return false;
        }
    }

    /// <summary>Releases the timer of the budget.</summary>
    public void Dispose() => _budget?.Dispose();
}
