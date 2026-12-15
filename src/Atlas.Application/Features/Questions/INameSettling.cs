using Atlas.Application.Common.Persistence;
using Atlas.Domain;
using Atlas.Domain.Reconciling;

namespace Atlas.Application.Features.Questions;

/// <summary>
/// What a text with names that the AI wrote does with the names that reconciliation said are new: the locks of the names, the look
/// again under them, and the knowledge made once for each normal form. A question and a card share it (spec B001, clarifications 22
/// and 24; plan B003, "Atlas.Application - the common").
/// </summary>
internal interface INameSettling
{
    /// <summary>
    /// Under the locks of the new names (kind 4, keys ascending, all taken at once), looks again for each name that reconciliation said
    /// is new: another request that wrote at the same moment may have made the knowledge. A name found now becomes a <c>found</c>
    /// outcome with that knowledge. Must be called right after the write transaction is opened, before any other lock.
    /// </summary>
    /// <param name="transaction">The write transaction of this request; the locks last until it ends.</param>
    /// <param name="resolutions">What the reconciliation said.</param>
    /// <param name="ct">Cancels the wait for the locks and the reads.</param>
    /// <returns>
    /// <paramref name="resolutions"/> themselves with no titles when no name is new or none was made meanwhile, otherwise the corrected
    /// list and the titles of the knowledge found now.
    /// </returns>
    Task<NamesSettled> LockNewAsync(IWriteTransaction transaction, IReadOnlyList<Resolution> resolutions, CancellationToken ct);

    /// <summary>
    /// Adds a knowledge with its name for each normal form of the <c>created</c> resolutions, once for a name that stands twice (two
    /// spellings that differ only in case or punctuation are one name).
    /// </summary>
    /// <param name="resolutions">The resolutions after <see cref="LockNewAsync"/>.</param>
    /// <returns>One entry per resolution, in order: the new knowledge for a created name, null for one that exists.</returns>
    IReadOnlyList<Knowledge?> Materialize(IReadOnlyList<Resolution> resolutions);
}

/// <summary>The resolutions after the second look under the locks, and the titles of the knowledge found in it.</summary>
/// <param name="Resolutions">One per name, in the order given.</param>
/// <param name="Titles">Titles by number of the knowledge that another request made meanwhile; empty when none.</param>
internal sealed record NamesSettled(IReadOnlyList<Resolution> Resolutions, IReadOnlyDictionary<int, string> Titles);
