using System.ComponentModel.DataAnnotations;
using Npgsql;

namespace Atlas.Infrastructure.Settings;

/// <summary>Settings of the PostgreSQL connection, section <c>Atlas:Db</c>.</summary>
public sealed class DbOptions
{
    /// <summary>Server host name or address.</summary>
    [Required]
    public string Host { get; init; } = "";

    /// <summary>Server port.</summary>
    [Range(1, 65535)]
    public int Port { get; init; }

    /// <summary>Named explicitly, no default: a wrong database must not be picked by accident.</summary>
    [Required]
    public string Database { get; init; } = "";

    /// <summary>Database role the service connects as.</summary>
    [Required]
    public string User { get; init; } = "";

    /// <summary>File with the password, outside git (the repository is public).</summary>
    [Required]
    public string PasswordFile { get; init; } = "";

    /// <summary>
    /// Builds the connection string. The password file is read here, not at start: building the OpenAPI document needs no database.
    /// </summary>
    /// <param name="contentRoot">The folder a relative <see cref="PasswordFile"/> is read from.</param>
    public string ConnectionString(string contentRoot)
    {
        string file = Path.GetFullPath(PasswordFile, contentRoot);
        return new NpgsqlConnectionStringBuilder
        {
            Host = Host,
            Port = Port,
            Database = Database,
            Username = User,
            Password = File.ReadAllText(file).Trim(),
            // Shows in pg_stat_activity, so the service's sessions can be told from the author's psql and the probe.
            ApplicationName = "atlas-service",
        }.ConnectionString;
    }
}
