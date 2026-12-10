namespace Atlas.Infrastructure.Network;

/// <summary>Decides what the service listens on and whom it lets in (spec B002, clarification 17). A pure decision, no sockets.</summary>
public interface IListenPlanner
{
    /// <summary>
    /// Builds the plan. Stage 1 knows only the loopback address: <paramref name="urls"/> must name exactly
    /// <c>http://127.0.0.1:&lt;port&gt;</c>.
    /// </summary>
    /// <param name="urls">The value of the <c>Urls</c> setting.</param>
    /// <exception cref="InvalidOperationException">The setting is not what the service accepts; the message names it.</exception>
    ListenPlan Plan(string? urls);
}
