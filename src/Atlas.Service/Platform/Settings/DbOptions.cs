using System.ComponentModel.DataAnnotations;
using Npgsql;

namespace Atlas.Service.Platform.Settings;

public sealed class DbOptions
{
    [Required]
    public string Host { get; init; } = "";

    [Range(1, 65535)]
    public int Port { get; init; }

    /// <summary>Named explicitly, no default: a wrong database must not be picked by accident.</summary>
    [Required]
    public string Database { get; init; } = "";

    [Required]
    public string User { get; init; } = "";

    /// <summary>File with the password, outside git (the repository is public).</summary>
    [Required]
    public string PasswordFile { get; init; } = "";

    /// <summary>Builds the connection string. The password file is read here, not at start: building the OpenAPI document needs no database.</summary>
    public string ConnectionString(string contentRoot)
    {
        var file = Path.GetFullPath(PasswordFile, contentRoot);
        return new NpgsqlConnectionStringBuilder
        {
            Host = Host,
            Port = Port,
            Database = Database,
            Username = User,
            Password = File.ReadAllText(file).Trim(),
            ApplicationName = "atlas-service",
        }.ConnectionString;
    }
}
