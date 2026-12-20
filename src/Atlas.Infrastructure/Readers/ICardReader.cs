using Atlas.Application.Features.Stars;
using Atlas.Infrastructure.Persistence;

namespace Atlas.Infrastructure.Readers;

/// <summary>Reads the card of a knowledge through the context it is given, so that one snapshot serves a whole reading.</summary>
internal interface ICardReader
{
    /// <summary>The card of the knowledge; null when it has no current description.</summary>
    /// <param name="db">The context of the reading (its transaction is the snapshot).</param>
    /// <param name="id">The knowledge number, already followed through the merges.</param>
    /// <param name="ct">Cancels the reads.</param>
    Task<CardSnapshot?> ReadAsync(AtlasReadDbContext db, int id, CancellationToken ct);

    /// <summary>Title and kind of each knowledge, as a way without a link.</summary>
    /// <param name="db">The context of the reading.</param>
    /// <param name="ids">The knowledge numbers.</param>
    /// <param name="ct">Cancels the reads.</param>
    Task<Dictionary<int, Way>> DetailsAsync(AtlasReadDbContext db, IReadOnlyCollection<int> ids, CancellationToken ct);

    /// <summary>
    /// The proposed links of the knowledge: its live links written by a call that proposed links. A trace of a probe is not one.
    /// In the order of the card's links.
    /// </summary>
    /// <param name="db">The context of the reading.</param>
    /// <param name="id">The knowledge number, already followed through the merges.</param>
    /// <param name="ct">Cancels the reads.</param>
    Task<List<Way>> ProposedAsync(AtlasReadDbContext db, int id, CancellationToken ct);
}
