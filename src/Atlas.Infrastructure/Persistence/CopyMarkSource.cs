using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// Reads the comment of the database with a connection of its own (the same query as the guard of the tests): at start there is no
/// scope of a request, so no context can be used.
/// </summary>
/// <param name="options">The settings: which database.</param>
/// <param name="environment">Where a relative path of the password file starts.</param>
internal sealed class CopyMarkSource(IOptions<AtlasOptions> options, IHostEnvironment environment) : ICopyMarkSource
{
    private const string Query = "SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = current_database()";

    // The read comes before the 190 seconds of a question start to count (spec B001, clarification 17): it is bounded, so a slow
    // database adds seconds at most, and only once - the answer is remembered. A read that runs out is a failed read, read again next time.
    private const int Seconds = 3;

    /// <inheritdoc />
    public async Task<string?> ReadAsync(CancellationToken cancellationToken)
    {
        string connectionString = new NpgsqlConnectionStringBuilder(options.Value.Db.ConnectionString(environment.ContentRootPath))
        {
            Timeout = Seconds,
            CommandTimeout = Seconds,
        }.ConnectionString;
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = new NpgsqlCommand(Query, connection);
        return await command.ExecuteScalarAsync(cancellationToken) as string;
    }
}
