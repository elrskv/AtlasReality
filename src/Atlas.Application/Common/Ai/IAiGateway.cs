namespace Atlas.Application.Common.Ai;

/// <summary>
/// The seam to the AI (backend standard, section 8): the command <c>claude -p</c> on the author's subscription, or answers
/// recorded in files. Failures that are expected - timeout, no command, an error reported by the AI - are thrown as
/// <c>AiTimeoutException</c> and <c>AiUnavailableException</c>.
/// </summary>
public interface IAiGateway
{
    /// <summary>
    /// Sends one request to the AI and waits for the answer; throws <c>AiTimeoutException</c> or <c>AiUnavailableException</c> when it
    /// cannot.
    /// </summary>
    /// <param name="request">What to ask.</param>
    /// <param name="ct">
    /// Cancels the call; the sky's question flow passes the application-stopping token, not the request one (section 60).
    /// </param>
    Task<AiReply> AskAsync(AiRequest request, CancellationToken ct);
}
