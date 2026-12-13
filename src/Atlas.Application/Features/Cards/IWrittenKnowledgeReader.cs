using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// Reads a knowledge as the write transaction of this request sees it: the rows it has saved and not committed, and the draft. The
/// answer of a write is built from this, so it is the same projection as the one <c>GET</c> uses (plan B003, decision 4).
/// </summary>
public interface IWrittenKnowledgeReader
{
    /// <summary>The knowledge as the open write transaction sees it, with the marks of the service as they are now.</summary>
    /// <param name="id">The knowledge number, already followed through the merges.</param>
    /// <param name="exceptGeneration">
    /// A call that does not enter the median of the writing time: the call of a trial run must not count itself; null for none.
    /// </param>
    /// <param name="ct">Cancels the reads.</param>
    /// <exception cref="InvalidOperationException">There is no open write transaction, or there is no such knowledge.</exception>
    Task<KnowledgeView> ReadAsync(int id, int? exceptGeneration, CancellationToken ct);
}
