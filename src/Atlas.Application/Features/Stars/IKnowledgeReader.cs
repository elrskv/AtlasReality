namespace Atlas.Application.Features.Stars;

/// <summary>Reads a knowledge for <see cref="GetKnowledge.Query"/> and for the arrival of a flight.</summary>
public interface IKnowledgeReader
{
    /// <summary>The knowledge, or the one it was merged into; null when there is none.</summary>
    /// <param name="id">The knowledge number; a merged one is followed to the knowledge it went into.</param>
    /// <param name="ct">Cancels the reads.</param>
    Task<KnowledgeView?> ReadAsync(int id, CancellationToken ct);
}
