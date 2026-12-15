using Atlas.Domain.Reconciling;

namespace Atlas.Application.Features.Questions;

/// <summary>
/// Reconciliation of the names of one generated text with the base (rule in <see cref="ReconciliationRule"/>). Only reads:
/// a knowledge to be created comes back without an id, and the command that writes makes it in its own transaction.
/// </summary>
public interface INameReconciler
{
    /// <summary>Resolves the names the AI wrote to knowledge by the rule of spec B001; reads only.</summary>
    /// <param name="names">The names in route order; neighbours of a name are the other names of the same list.</param>
    /// <param name="ct">Cancels the reads.</param>
    /// <returns>One resolution per name, in the order given. The same name twice resolves the same way.</returns>
    Task<IReadOnlyList<Resolution>> ResolveAsync(IReadOnlyList<string> names, CancellationToken ct);

    /// <summary>
    /// The same, with neighbours known beforehand: the knowledge a name is judged against from the start, as if the text had named it
    /// (the star of a card). The other names of the list stay neighbours of each other.
    /// </summary>
    /// <param name="names">The names in text order.</param>
    /// <param name="neighbours">Numbers of knowledge that count as neighbours of every name; empty is the same as no neighbours.</param>
    /// <param name="ct">Cancels the reads.</param>
    /// <returns>One resolution per name, in the order given.</returns>
    Task<IReadOnlyList<Resolution>> ResolveAsync(IReadOnlyList<string> names, IReadOnlyList<int> neighbours, CancellationToken ct);
}
