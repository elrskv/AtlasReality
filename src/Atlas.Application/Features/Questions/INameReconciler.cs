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
}
