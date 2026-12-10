namespace Atlas.Application.Features.Travel;

/// <summary>Writes the visit row of a star: one per knowledge, the first entry wins.</summary>
public interface IVisitWriter
{
    /// <summary>
    /// Inserts the visit of the knowledge unless there is one already; two entries at once leave one row and exactly one of them
    /// gets <c>true</c>.
    /// </summary>
    /// <param name="knowledgeId">The star entered.</param>
    /// <param name="fromId">The star the flight started from; null when the trail was empty.</param>
    /// <param name="ct">Cancels the write.</param>
    /// <returns>True when this call wrote the row: the first entry into the star.</returns>
    Task<bool> AddFirstAsync(int knowledgeId, int? fromId, CancellationToken ct);
}
