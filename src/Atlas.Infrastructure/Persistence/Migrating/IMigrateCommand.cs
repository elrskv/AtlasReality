namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary><c>Atlas.Api migrate --database &lt;name&gt;</c>: a mode of the service, composed by the host (TD-13).</summary>
public interface IMigrateCommand
{
    /// <summary>Runs the command.</summary>
    /// <param name="arguments">The parsed command line.</param>
    /// <param name="output">Where the report goes.</param>
    /// <param name="ct">Cancels the command.</param>
    /// <returns>0 on success, 1 when the schema differs from the migrations.</returns>
    Task<int> RunAsync(MigrateArguments arguments, TextWriter output, CancellationToken ct);
}
