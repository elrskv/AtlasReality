namespace Atlas.Application.Common.Ai;

/// <summary>
/// The seam to the AI (backend standard, section 8): the command <c>claude -p</c> on the author's subscription, or answers
/// recorded in files. Failures that are expected - timeout, no command, an error reported by the AI - are thrown as
/// <c>AiTimeoutException</c> and <c>AiUnavailableException</c>.
/// </summary>
public interface IAiGateway
{
    Task<AiReply> AskAsync(AiRequest request, CancellationToken ct);
}
