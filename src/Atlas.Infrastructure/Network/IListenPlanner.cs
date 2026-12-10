namespace Atlas.Infrastructure.Network;

/// <summary>
/// Decides what the service listens on and whom it lets in (spec B002, clarification 17). Decides only: it opens no sockets; it asks the
/// adapters of the PC and the file of the router, and only when a home address is set.
/// </summary>
public interface IListenPlanner
{
    /// <summary>
    /// Builds the plan: <c>127.0.0.1</c> always, the home address too when the PC has it and the router behind it is the remembered one.
    /// <paramref name="urls"/> must name exactly <c>http://127.0.0.1:&lt;port&gt;</c>.
    /// </summary>
    /// <param name="urls">The value of the <c>Urls</c> setting.</param>
    /// <exception cref="InvalidOperationException">The setting is not what the service accepts; the message names it.</exception>
    ListenPlan Plan(string? urls);
}
